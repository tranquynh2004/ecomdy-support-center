import { describe, expect, it } from 'vitest';
import {
  loginChallengeStatusSchema,
  paginationQuerySchema,
  customerChatRatingInputSchema,
  staffConversationQuerySchema,
} from './index';

describe('contracts', () => {
  it('caps pagination limit at 100', () => {
    expect(paginationQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(paginationQuerySchema.parse({}).limit).toBe(25);
  });
  it('has exactly the INV-1 challenge states', () => {
    expect(loginChallengeStatusSchema.options).toEqual([
      'PENDING',
      'APPROVED',
      'REJECTED',
      'EXPIRED',
      'CONSUMED',
    ]);
  });
  it('parses repeated status filters and false boolean filters without coercing false to true', () => {
    const parsed = staffConversationQuerySchema.parse({
      status: ['WAITING_FOR_TEAM', 'TEAM_REPLIED'],
      escalated: 'false',
      unassigned: 'true',
    });
    expect(parsed.status).toEqual(['WAITING_FOR_TEAM', 'TEAM_REPLIED']);
    expect(parsed.escalated).toBe(false);
    expect(parsed.unassigned).toBe(true);
  });
  it('rejects invalid customer star ratings and unfinished high ratings', () => {
    expect(
      customerChatRatingInputSchema.safeParse({ stars: 0, comment: null, done: true }).success,
    ).toBe(false);
    expect(
      customerChatRatingInputSchema.safeParse({ stars: 5, comment: null, done: false }).success,
    ).toBe(false);
    expect(
      customerChatRatingInputSchema.safeParse({ stars: 3, comment: null, done: false }).success,
    ).toBe(true);
  });
});
