import { describe, expect, it } from 'vitest';
import { ObjectId } from 'mongodb';
import { conversationScopeFilter } from './infrastructure';

describe('conversation scope query', () => {
  it('always filters partner-owned conversation reads by the authenticated partner id', () => {
    const partnerId = new ObjectId('111111111111111111111111');
    expect(conversationScopeFilter({ side: 'PARTNER', partnerId: partnerId.toHexString() })).toEqual({
      partnerId,
    });
  });

  it('limits Ecomdy reads of partner data to requests currently escalated to Ecomdy', () => {
    expect(conversationScopeFilter({ side: 'ECOMDY', partnerId: null })).toEqual({
      $or: [
        { partnerId: null },
        { partnerId: { $ne: null }, handledBy: 'ECOMDY' },
      ],
    });
  });
});
