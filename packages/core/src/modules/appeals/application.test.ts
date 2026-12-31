import { ObjectId } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';
import type { AccountBlockDoc, AppealDoc } from '@ecomdy/database';
import type { AppealConversationPort, AppealRepository } from './domain';
import { createAppealsService } from './index';
import type { Principal } from '../../shared/scope';

const partnerA: Principal = {
  type: 'STAFF',
  agentId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  side: 'PARTNER',
  role: 'ADMIN',
  partnerId: '111111111111111111111111',
};

const block: AccountBlockDoc = {
  _id: new ObjectId('222222222222222222222222'),
  seedKey: null,
  productId: new ObjectId('333333333333333333333333'),
  partnerId: new ObjectId('444444444444444444444444'),
  customerEmail: 'customer@example.com',
  accountId: 'ACCOUNT-123',
  reason: 'Policy review',
  blockedBy: 'PARTNER',
  blockedByAgentId: new ObjectId('555555555555555555555555'),
  blockedAt: new Date('2026-12-30T00:00:00.000Z'),
  appealDeadline: null,
};

const appeal: AppealDoc = {
  _id: new ObjectId('666666666666666666666666'),
  seedKey: null,
  blockId: block._id,
  conversationId: new ObjectId('777777777777777777777777'),
  partnerId: block.partnerId,
  blockedBy: block.blockedBy,
  explanation: 'Please review this decision.',
  proof: [],
  status: 'SENT',
  decisionReason: null,
  decidedBy: null,
  sentAt: new Date('2026-12-30T00:00:00.000Z'),
  decidedAt: null,
};

function repository(): AppealRepository {
  return {
    lookup: async () => 'ok',
    findBlockByAccountId: async () => block,
    findForConversation: async () => ({ appeal, block }),
    list: async () => [],
    get: async () => ({ appeal, block }),
    create: async () => appeal,
    decide: async () => appeal,
  };
}

function conversationPort(): AppealConversationPort {
  return {
    getCustomer: async () => {
      throw new Error('Customer operation was not expected.');
    },
    getStaff: vi.fn(async () => {
      throw new Error('Out-of-scope conversations must not be loaded.');
    }),
    attachCustomerAppeal: async () => {},
    applyAppealDecision: async () => {},
  };
}

describe('appeal access control', () => {
  it('rejects a partner reading another partner appeal before loading its conversation', async () => {
    const conversations = conversationPort();
    const service = createAppealsService(repository(), conversations);

    await expect(service.get(partnerA, appeal._id.toHexString())).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(conversations.getStaff).not.toHaveBeenCalled();
  });
});
