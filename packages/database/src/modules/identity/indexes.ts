import type { IndexSpec } from '../../indexes';
import { STAFF_USERS } from './documents';

export const identityIndexes: readonly IndexSpec[] = [
  {
    collection: STAFF_USERS,
    keys: { email: 1 },
    options: { name: 'email_unique', unique: true },
  },
];
