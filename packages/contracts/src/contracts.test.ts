import { describe, expect, it } from 'vitest';
import { loginChallengeStatusSchema, paginationQuerySchema } from './index';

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
});
