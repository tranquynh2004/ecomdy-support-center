import type { HandledBy } from '@ecomdy/contracts';
import type { Principal } from '../../shared/scope';

export { createIdentityAuthService } from './auth';

export type ReadResource =
  | { kind: 'conversation'; partnerId: string | null; handledBy: HandledBy }
  | { kind: 'saved-reply'; partnerId: string | null }
  | { kind: 'bot-answer'; partnerId: string | null; technical: boolean; active: boolean };

export type Action = 'READ';

export function can(principal: Principal, action: Action, resource: ReadResource): boolean {
  if (action !== 'READ' || principal.type !== 'STAFF') return false;
  if (principal.side === 'PARTNER') {
    if (!/^[a-f0-9]{24}$/.test(principal.partnerId ?? '')) return false;
    return (
      resource.partnerId === principal.partnerId ||
      (resource.kind === 'bot-answer' &&
        resource.partnerId === null &&
        resource.technical &&
        resource.active)
    );
  }
  if (resource.kind === 'conversation')
    return resource.partnerId === null || resource.handledBy === 'ECOMDY';
  return resource.partnerId === null;
}
