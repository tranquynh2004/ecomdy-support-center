import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import type { ConversationDoc, MessageDoc } from '@ecomdy/database';
import type { ConversationRepository } from './domain';
import { createConversationsService } from './application';

const conversationId = new ObjectId('111111111111111111111111');
const conversation: ConversationDoc = {
  _id: conversationId,
  seedKey: 'runtime:test',
  title: 'Help',
  summary: 'Help',
  customer: { email: '', knownAccount: false, productIds: [] },
  productId: null,
  partnerId: null,
  handledBy: 'ECOMDY',
  escalation: null,
  entry: 'WEBSITE',
  issueType: null,
  status: 'WAITING_FOR_TEAM',
  assigneeId: null,
  appealId: null,
  customerTokenHash: 'a'.repeat(64),
  createdAt: new Date('2026-12-30T00:00:00Z'),
  updatedAt: new Date('2026-12-30T00:00:00Z'),
};

const message = (id: string, text: string, visibility: 'PUBLIC' | 'INTERNAL'): MessageDoc => ({
  _id: new ObjectId(id),
  seedKey: `runtime:${id}`,
  conversationId,
  from: 'TEAM',
  text,
  sentAt: new Date('2026-12-30T00:00:00Z'),
  visibility,
});

function repository(): ConversationRepository {
  return {
    list: async () => [],
    findVisible: async () => conversation,
    listMessages: async () => ({
      messages: [
        message('222222222222222222222222', 'Visible reply', 'PUBLIC'),
        message('333333333333333333333333', 'Private staff note', 'INTERNAL'),
      ],
      hasMore: false,
    }),
    listNotes: async () => [],
    mutate: async () => ({ conversation, note: null }),
    listCustomer: async () => [conversation],
    findCustomer: async () => conversation,
    mutateCustomer: async () => conversation,
  };
}

describe('customer conversation projection', () => {
  it('never includes internal messages in public chat details', async () => {
    const service = createConversationsService(repository());
    const result = await service.getCustomer('a'.repeat(64), conversationId.toHexString());
    expect(result.messages.map((item) => item.text)).toEqual(['Visible reply']);
    expect(JSON.stringify(result)).not.toContain('Private staff note');
  });
});
