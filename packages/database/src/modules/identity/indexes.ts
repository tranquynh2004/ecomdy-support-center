import type { IndexSpec } from '../../indexes';
import { STAFF_USERS } from './documents';

export const identityIndexes: readonly IndexSpec[] = [
  {
    collection: STAFF_USERS,
    keys: { email: 1 },
    options: { name: 'email_unique', unique: true },
  },
];

export const identityTeamIndexes: readonly IndexSpec[] = [
  {
    collection: STAFF_USERS,
    keys: { side: 1, partnerId: 1, isActive: 1, displayName: 1 },
    options: { name: 'team_active_name' },
  },
];
