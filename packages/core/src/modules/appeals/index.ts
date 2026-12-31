import {
  type CustomerAppealInput,
  type CustomerAppealSummary,
  type StaffAppealDecision,
  type StaffAppeal,
  type StaffAccountBlock,
  type StaffAppealsQuery,
  type StaffConversationSummary,
} from '@ecomdy/contracts';
import type { AccountBlockDoc, AppealDoc } from '@ecomdy/database';
import { ObjectId } from 'mongodb';
import { can } from '../identity';
import { DomainError } from '../../shared/errors';
import { encodeUpdatedCursor } from '../../shared/cursor';
import { scopeOf, type Principal } from '../../shared/scope';
import type { AppealConversationPort, AppealRepository } from './domain';
import { createMongoAppealRepository } from './infrastructure';

function toBlockDto(block: AccountBlockDoc): StaffAccountBlock {
  return {
    id: block._id.toHexString(),
    productId: block.productId.toHexString(),
    partnerId: block.partnerId?.toHexString() ?? null,
    customerEmail: block.customerEmail,
    accountId: block.accountId,
    reason: block.reason,
    blockedBy: block.blockedBy,
    blockedByAgentId: block.blockedByAgentId?.toHexString() ?? null,
    blockedAt: block.blockedAt.toISOString(),
    appealDeadline: block.appealDeadline?.toISOString() ?? null,
  };
}

function toAppealDto(appeal: AppealDoc): StaffAppeal {
  return {
    id: appeal._id.toHexString(),
    blockId: appeal.blockId.toHexString(),
    conversationId: appeal.conversationId.toHexString(),
    partnerId: appeal.partnerId?.toHexString() ?? null,
    explanation: appeal.explanation,
    proof: appeal.proof.map((file) => ({
      id: file._id.toHexString(),
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      contentBase64: file.contentBase64,
    })),
    ...(appeal.contactEmail ? { contactEmail: appeal.contactEmail } : {}),
    status: appeal.status,
    decisionReason: appeal.decisionReason,
    decidedBy: appeal.decidedBy?.toHexString() ?? null,
    sentAt: appeal.sentAt.toISOString(),
    decidedAt: appeal.decidedAt?.toISOString() ?? null,
  };
}

function toCustomerSummary(appeal: AppealDoc, accountId: string): CustomerAppealSummary {
  return {
    id: appeal._id.toHexString(),
    accountId,
    status: appeal.status,
    sentAt: appeal.sentAt.toISOString(),
    decisionReason: appeal.decisionReason,
  };
}

function assertStaff(
  principal: Principal,
): asserts principal is Extract<Principal, { type: 'STAFF' }> {
  if (principal.type !== 'STAFF') throw new DomainError('FORBIDDEN', 'Staff access is required.');
}

function canAccess(principal: Principal, block: AccountBlockDoc, action: 'READ' | 'DECIDE'): void {
  if (
    !can(principal, action, {
      kind: 'appeal',
      partnerId: block.partnerId?.toHexString() ?? null,
      blockedBy: block.blockedBy,
    })
  )
    throw new DomainError('FORBIDDEN', 'This appeal is outside your permissions or scope.');
}

export function createAppealsService(
  repository: AppealRepository,
  conversations: AppealConversationPort,
) {
  return {
    async lookupCustomerAppeal(accountId: string) {
      const result = await repository.lookup(accountId);
      return { result };
    },
    async submitCustomerAppeal(
      tokenHash: string,
      conversationId: string,
      input: CustomerAppealInput,
      requestId?: string,
    ) {
      await conversations.getCustomer(tokenHash, conversationId);
      const current = await repository.findForConversation(new ObjectId(conversationId));
      if (current) {
        if (current.block.accountId !== input.accountId.trim().toUpperCase())
          throw new DomainError(
            'CONFLICT',
            'A different appeal is already attached to this conversation.',
          );
        await conversations.attachCustomerAppeal(
          tokenHash,
          conversationId,
          current.appeal._id.toHexString(),
          requestId,
        );
        return toCustomerSummary(current.appeal, current.block.accountId);
      }
      const block = await repository.findBlockByAccountId(input.accountId);
      if (!block) throw new DomainError('NOT_FOUND', 'No appealable account block was found.');
      if ((await repository.lookup(input.accountId)) !== 'ok')
        throw new DomainError('CONFLICT', 'This block has already been appealed.');
      const appeal = await repository.create(block, new ObjectId(conversationId), input, requestId);
      await conversations.attachCustomerAppeal(
        tokenHash,
        conversationId,
        appeal._id.toHexString(),
        requestId,
      );
      return toCustomerSummary(appeal, block.accountId);
    },
    async getCustomerAppeal(tokenHash: string, conversationId: string) {
      await conversations.getCustomer(tokenHash, conversationId);
      const current = await repository.findForConversation(new ObjectId(conversationId));
      return current ? toCustomerSummary(current.appeal, current.block.accountId) : null;
    },
    async list(principal: Principal, query: StaffAppealsQuery) {
      assertStaff(principal);
      const records = await repository.list(scopeOf(principal), query);
      const hasMore = records.length > query.limit;
      const selected = records.slice(0, query.limit);
      const data: Array<{
        appeal: StaffAppeal;
        block: StaffAccountBlock;
        conversation: StaffConversationSummary;
      }> = [];
      for (const item of selected) {
        canAccess(principal, item.block, 'READ');
        const conversation = await conversations.getStaff(
          principal,
          item.appeal.conversationId.toHexString(),
        );
        data.push({
          appeal: toAppealDto(item.appeal),
          block: toBlockDto(item.block),
          conversation,
        });
      }
      const last = selected[selected.length - 1];
      return {
        data,
        meta: {
          hasMore,
          nextCursor:
            hasMore && last
              ? encodeUpdatedCursor({ id: last.appeal._id, updatedAt: last.appeal.sentAt })
              : null,
        },
      };
    },
    async get(principal: Principal, id: string) {
      assertStaff(principal);
      if (!ObjectId.isValid(id)) throw new DomainError('NOT_FOUND', 'Appeal not found.');
      const item = await repository.get(scopeOf(principal), new ObjectId(id));
      if (!item) throw new DomainError('NOT_FOUND', 'Appeal not found.');
      canAccess(principal, item.block, 'READ');
      await conversations.getStaff(principal, item.appeal.conversationId.toHexString());
      return { appeal: toAppealDto(item.appeal), block: toBlockDto(item.block) };
    },
    async decide(
      principal: Principal,
      id: string,
      decision: StaffAppealDecision,
      requestId?: string,
    ) {
      assertStaff(principal);
      if (!ObjectId.isValid(id)) throw new DomainError('NOT_FOUND', 'Appeal not found.');
      const objectId = new ObjectId(id);
      const item = await repository.get(scopeOf(principal), objectId);
      if (!item) throw new DomainError('NOT_FOUND', 'Appeal not found.');
      canAccess(principal, item.block, 'DECIDE');
      await conversations.getStaff(principal, item.appeal.conversationId.toHexString());
      const appeal = await repository.decide(
        scopeOf(principal),
        objectId,
        principal.agentId,
        decision,
        requestId,
      );
      await conversations.applyAppealDecision(
        principal,
        appeal.conversationId.toHexString(),
        appeal._id.toHexString(),
        decision.unblock ? (decision.note ?? 'Your appeal has been approved.') : decision.reason,
        requestId,
      );
      return toAppealDto(appeal);
    },
  };
}

export type AppealsService = ReturnType<typeof createAppealsService>;
export { createMongoAppealRepository };
