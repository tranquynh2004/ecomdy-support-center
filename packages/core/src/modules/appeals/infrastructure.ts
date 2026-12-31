import { ACCOUNT_BLOCKS, APPEALS, type AccountBlockDoc, type AppealDoc } from '@ecomdy/database';
import type {
  CustomerAppealInput,
  StaffAppealsQuery,
  StaffAppealDecision,
} from '@ecomdy/contracts';
import { MongoServerError, ObjectId, type Db, type Filter, type MongoClient } from 'mongodb';
import { decodeUpdatedCursor } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import type { Scope } from '../../shared/scope';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';
import type { AppealRecord, AppealRepository } from './domain';

function scopeFilter(scope: Scope): Filter<AppealDoc> {
  if (scope.side === 'ECOMDY') return { blockedBy: 'ECOMDY' };
  if (scope.partnerId === null || !/^[a-f0-9]{24}$/.test(scope.partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return { partnerId: new ObjectId(scope.partnerId), blockedBy: 'PARTNER' };
}

function blockScopeFilter(scope: Scope): Filter<AccountBlockDoc> {
  if (scope.side === 'ECOMDY') return { blockedBy: 'ECOMDY' };
  if (scope.partnerId === null || !/^[a-f0-9]{24}$/.test(scope.partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return { partnerId: new ObjectId(scope.partnerId), blockedBy: 'PARTNER' };
}

function record(appeal: AppealDoc, block: AccountBlockDoc): AppealRecord {
  return { appeal, block };
}

function cleanProof(input: CustomerAppealInput['proof']): AppealDoc['proof'] {
  return input.map((file) => {
    const bytes = Buffer.from(file.contentBase64, 'base64');
    const isPdf =
      file.mimeType === 'application/pdf' && bytes.subarray(0, 5).toString() === '%PDF-';
    const isPng =
      file.mimeType === 'image/png' &&
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg =
      file.mimeType === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    if (
      bytes.length !== file.sizeBytes ||
      bytes.toString('base64') !== file.contentBase64 ||
      (!isPdf && !isPng && !isJpeg)
    )
      throw new DomainError('UNSUPPORTED_MEDIA_TYPE', 'The proof file type or content is invalid.');
    return {
      _id: new ObjectId(),
      fileName: Array.from(file.fileName, (character) => {
        const codePoint = character.codePointAt(0) ?? 0;
        return character === '/' || character === '\\' || codePoint <= 31 ? '_' : character;
      })
        .join('')
        .slice(0, 160),
      mimeType: file.mimeType,
      sizeBytes: bytes.length,
      contentBase64: bytes.toString('base64'),
    };
  });
}

export function createMongoAppealRepository(deps: {
  db: Db;
  mongo: MongoClient;
  audit: AuditService;
  outbox: OutboxService;
  now: () => Date;
}): AppealRepository {
  const blocks = deps.db.collection<AccountBlockDoc>(ACCOUNT_BLOCKS);
  const appeals = deps.db.collection<AppealDoc>(APPEALS);

  async function loadRecord(appeal: AppealDoc): Promise<AppealRecord> {
    const block = await blocks.findOne({ _id: appeal.blockId });
    if (!block) throw new DomainError('INTERNAL_ERROR', 'Appeal block record is missing.');
    return record(appeal, block);
  }

  return {
    async lookup(accountId) {
      const normalized = accountId.trim().toUpperCase();
      const block = await blocks.findOne(
        { accountId: normalized },
        { sort: { blockedAt: -1, _id: -1 } },
      );
      if (!block) return 'not_found';
      if (await appeals.findOne({ blockId: block._id }, { projection: { _id: 1 } }))
        return 'already_appealed';
      return 'ok';
    },
    async findBlockByAccountId(accountId) {
      return blocks.findOne(
        { accountId: accountId.trim().toUpperCase() },
        { sort: { blockedAt: -1, _id: -1 } },
      );
    },
    async findForConversation(conversationId) {
      const appeal = await appeals.findOne({ conversationId });
      return appeal ? loadRecord(appeal) : null;
    },
    async list(scope, query: StaffAppealsQuery) {
      const filters: Filter<AppealDoc>[] = [scopeFilter(scope)];
      if (query.status) filters.push({ status: query.status });
      const cursor = decodeUpdatedCursor(query.cursor);
      if (cursor) {
        filters.push({
          $or: [
            { sentAt: { $lt: cursor.updatedAt } },
            { sentAt: cursor.updatedAt, _id: { $lt: cursor.id } },
          ],
        });
      }
      const docs = await appeals
        .find({ $and: filters })
        .sort({ sentAt: -1, _id: -1 })
        .limit(query.limit + 1)
        .toArray();
      const result: AppealRecord[] = [];
      for (const appeal of docs) {
        const block = await blocks.findOne({
          $and: [blockScopeFilter(scope), { _id: appeal.blockId }],
        });
        if (block) result.push(record(appeal, block));
      }
      return result;
    },
    async get(scope, id) {
      const appeal = await appeals.findOne({ $and: [scopeFilter(scope), { _id: id }] });
      return appeal ? loadRecord(appeal) : null;
    },
    async create(block, conversationId, input, requestId) {
      const _id = new ObjectId();
      const doc: AppealDoc = {
        _id,
        seedKey: null,
        blockId: block._id,
        conversationId,
        partnerId: block.partnerId,
        blockedBy: block.blockedBy,
        explanation: input.explanation,
        proof: cleanProof(input.proof),
        ...(input.contactEmail ? { contactEmail: input.contactEmail } : {}),
        status: 'SENT',
        decisionReason: null,
        decidedBy: null,
        sentAt: deps.now(),
        decidedAt: null,
      };
      try {
        await deps.mongo.withSession(async (session) => {
          await session.withTransaction(async () => {
            await appeals.insertOne(doc, { session });
            await deps.audit.record(
              {
                actor: { type: 'SYSTEM', id: 'PUBLIC_CUSTOMER' },
                action: 'appeal.submitted',
                entity: { type: 'appeal', id: _id.toHexString() },
                ...(requestId ? { requestId } : {}),
                metadata: { partnerId: block.partnerId?.toHexString() ?? null },
              },
              session,
            );
            await deps.outbox.enqueue(session, {
              type: 'appeal.submitted',
              payload: {
                appealId: _id.toHexString(),
                conversationId: conversationId.toHexString(),
                partnerId: block.partnerId?.toHexString() ?? null,
              },
            });
          });
        });
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000)
          throw new DomainError('CONFLICT', 'This block has already been appealed.');
        throw error;
      }
      return doc;
    },
    async decide(scope, id, actorId, decision: StaffAppealDecision, requestId) {
      return deps.mongo.withSession(async (session) => {
        let updated: AppealDoc | null = null;
        await session.withTransaction(async () => {
          const current = await appeals.findOne(
            { $and: [scopeFilter(scope), { _id: id }] },
            { session },
          );
          if (!current) throw new DomainError('NOT_FOUND', 'Appeal not found.');
          const status = decision.unblock ? 'UNBLOCKED' : 'KEPT_BLOCKED';
          if (current.status === status) {
            if (!decision.unblock && current.decisionReason !== decision.reason.trim())
              throw new DomainError(
                'INVALID_STATE_TRANSITION',
                'This appeal has already been decided.',
              );
            updated = current;
            return;
          }
          if (current.status !== 'SENT' && current.status !== 'IN_REVIEW')
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'This appeal has already been decided.',
            );
          const decisionReason = decision.unblock ? null : decision.reason.trim();
          const now = deps.now();
          const result = await appeals.updateOne(
            {
              $and: [scopeFilter(scope), { _id: id, status: { $in: ['SENT', 'IN_REVIEW'] } }],
            },
            { $set: { status, decisionReason, decidedBy: new ObjectId(actorId), decidedAt: now } },
            { session },
          );
          if (result.modifiedCount !== 1)
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'This appeal changed before the decision was saved.',
            );
          updated = {
            ...current,
            status,
            decisionReason,
            decidedBy: new ObjectId(actorId),
            decidedAt: now,
          };
          await deps.audit.record(
            {
              actor: { type: 'STAFF', id: actorId },
              action: 'appeal.decided',
              entity: { type: 'appeal', id: id.toHexString() },
              ...(requestId ? { requestId } : {}),
              metadata: { decision: status, partnerId: scope.partnerId },
            },
            session,
          );
          await deps.outbox.enqueue(session, {
            type: 'appeal.decided',
            payload: { appealId: id.toHexString(), decision: status, partnerId: scope.partnerId },
          });
        });
        if (!updated) throw new DomainError('INTERNAL_ERROR', 'Appeal decision was not saved.');
        return updated;
      });
    },
  };
}
