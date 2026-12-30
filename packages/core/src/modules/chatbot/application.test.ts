import { ObjectId } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';
import type { BotAnswerRecord, BotAnswerRepository } from './domain';
import { createBotAnswersService } from './application';

const record: BotAnswerRecord = {
  _id: new ObjectId('111111111111111111111111'),
  partnerId: null,
  question: 'Can I change my ad account time zone?',
  alsoMatches: ['wrong time zone'],
  answer: 'Ask support to update the account time zone.',
  articleIds: ['art-1'],
  issueType: null,
  active: true,
  timesUsed: 0,
  updatedAt: new Date('2026-12-30T00:00:00Z'),
  productId: null,
  fromConversationId: null,
  lastUsedAt: null,
  technical: true,
};

function repository(records: BotAnswerRecord[], recordPublicUse = vi.fn()): BotAnswerRepository {
  return {
    list: async () => [],
    listPublicActive: async () => records,
    recordPublicUse,
  };
}

describe('public chatbot matching', () => {
  it('matches normalized public keywords and counts the answer use', async () => {
    const recordUse = vi.fn(async () => {});
    const service = createBotAnswersService(repository([record], recordUse), () =>
      new Date('2026-12-31T00:00:00Z'),
    );

    await expect(service.matchPublic('I have the wrong time-zone')).resolves.toEqual({
      answer: record.answer,
      articleIds: record.articleIds,
      issueType: record.issueType,
    });
    expect(recordUse).toHaveBeenCalledWith(record._id, new Date('2026-12-31T00:00:00Z'));
  });

  it('does not answer when no public keyword matches', async () => {
    const recordUse = vi.fn(async () => {});
    const service = createBotAnswersService(repository([record], recordUse));

    await expect(service.matchPublic('Please update my billing address')).resolves.toBeNull();
    expect(recordUse).not.toHaveBeenCalled();
  });
});
