import { describe, expect, it } from 'vitest';
import { can } from './index';
import type { Principal } from '../../shared/scope';

const partnerA: Principal = {
  type: 'STAFF',
  agentId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  side: 'PARTNER',
  role: 'ADMIN',
  partnerId: '111111111111111111111111',
};

describe('conversation authorization', () => {
  it('denies a partner access to another partner, even when they know its conversation id', () => {
    const otherPartner = {
      kind: 'conversation' as const,
      partnerId: '222222222222222222222222',
      handledBy: 'PARTNER' as const,
    };
    expect(can(partnerA, 'READ', otherPartner)).toBe(false);
    expect(can(partnerA, 'REPLY', otherPartner)).toBe(false);
  });

  it('allows partner mutations only while that partner handles the conversation', () => {
    const ownPartner = {
      kind: 'conversation' as const,
      partnerId: partnerA.partnerId,
      handledBy: 'PARTNER' as const,
    };
    const escalated = { ...ownPartner, handledBy: 'ECOMDY' as const };
    expect(can(partnerA, 'REPLY', ownPartner)).toBe(true);
    expect(can(partnerA, 'REPLY', escalated)).toBe(false);
    expect(can(partnerA, 'ADD_NOTE', escalated)).toBe(true);
  });

  it('allows Ecomdy to read/send back escalated partner requests but not to escalate them', () => {
    const ecomdy: Principal = {
      type: 'STAFF',
      agentId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      side: 'ECOMDY',
      role: 'ADMIN',
      partnerId: null,
    };
    const escalated = {
      kind: 'conversation' as const,
      partnerId: partnerA.partnerId,
      handledBy: 'ECOMDY' as const,
    };
    expect(can(ecomdy, 'READ', escalated)).toBe(true);
    expect(can(ecomdy, 'SEND_BACK', escalated)).toBe(true);
    expect(can(ecomdy, 'ESCALATE', escalated)).toBe(false);
  });

  it('scopes partner appeals to their partner and Ecomdy appeals to the blocking side', () => {
    const ecomdy: Principal = {
      type: 'STAFF',
      agentId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      side: 'ECOMDY',
      role: 'ADMIN',
      partnerId: null,
    };
    const partnerAppeal = {
      kind: 'appeal' as const,
      partnerId: partnerA.partnerId,
      blockedBy: 'PARTNER' as const,
    };
    const ecomdyAppealForPartner = {
      kind: 'appeal' as const,
      partnerId: partnerA.partnerId,
      blockedBy: 'ECOMDY' as const,
    };

    expect(can(partnerA, 'READ', partnerAppeal)).toBe(true);
    expect(can(partnerA, 'DECIDE', partnerAppeal)).toBe(true);
    expect(can(partnerA, 'READ', ecomdyAppealForPartner)).toBe(false);
    expect(can(ecomdy, 'READ', ecomdyAppealForPartner)).toBe(true);
    expect(can(ecomdy, 'DECIDE', ecomdyAppealForPartner)).toBe(true);
    expect(can(ecomdy, 'READ', partnerAppeal)).toBe(false);
  });

  it('limits library and settings writes to an admin in the owning scope', () => {
    const ownRule = { kind: 'urgency-rule' as const, partnerId: partnerA.partnerId };
    const otherSettings = { kind: 'team-settings' as const, partnerId: '222222222222222222222222' };
    expect(can(partnerA, 'UPDATE', ownRule)).toBe(true);
    expect(can(partnerA, 'DELETE', otherSettings)).toBe(false);
    expect(
      can(partnerA, 'UPDATE', {
        kind: 'bot-answer',
        partnerId: null,
        technical: true,
        active: true,
      }),
    ).toBe(false);
    const agent: Principal = { ...partnerA, role: 'AGENT' };
    expect(can(agent, 'READ', ownRule)).toBe(true);
    expect(can(agent, 'CREATE', ownRule)).toBe(false);
  });
});
