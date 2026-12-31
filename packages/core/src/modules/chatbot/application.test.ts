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

const blockedAccountRecord: BotAnswerRecord = {
  ...record,
  question: 'Why was my ad account blocked?',
  alsoMatches: [
    'My account was blocked',
    'Ad account suspended with no reason',
    "I'd like to appeal a block",
  ],
  answer:
    'Usually because of an ad policy break, reports from users, brand piracy, unusual activity or a payment problem. Your block notice shows the reason.',
  articleIds: ['art-10'],
  issueType: 'ACCOUNT_BLOCKED',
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
    const service = createBotAnswersService(
      repository([record], recordUse),
      () => new Date('2026-12-31T00:00:00Z'),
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
    const service = createBotAnswersService(repository([blockedAccountRecord], recordUse));

    await expect(service.matchPublic('Please update my billing address')).resolves.toBeNull();
    expect(recordUse).not.toHaveBeenCalled();
  });

  it.each(['AD ACCOUNT BLOCKED?', 'My ad account was blocked'])(
    'matches blocked-account wording: %s',
    async (question) => {
      const service = createBotAnswersService(repository([blockedAccountRecord]));

      await expect(service.matchPublic(question)).resolves.toMatchObject({
        answer: blockedAccountRecord.answer,
        articleIds: ['art-10'],
        issueType: 'ACCOUNT_BLOCKED',
      });
    },
  );

  it('matches suspended as a source-backed blocked-account synonym', async () => {
    const service = createBotAnswersService(repository([blockedAccountRecord]));

    await expect(service.matchPublic('Ad account suspended with no reason')).resolves.toMatchObject(
      { answer: blockedAccountRecord.answer },
    );
  });

  it('does not answer an under-specified phrase below the match threshold', async () => {
    const service = createBotAnswersService(repository([blockedAccountRecord]));

    await expect(service.matchPublic('ad account')).resolves.toBeNull();
  });

  it('keeps an exact single-word also-match usable', async () => {
    const invoiceRecord: BotAnswerRecord = {
      ...record,
      question: 'How do I download an invoice?',
      alsoMatches: ['receipt'],
    };
    const service = createBotAnswersService(repository([invoiceRecord]));

    await expect(service.matchPublic('receipt')).resolves.toMatchObject({
      answer: invoiceRecord.answer,
    });
  });
});
