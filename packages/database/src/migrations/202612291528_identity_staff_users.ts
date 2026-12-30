import { ensureIndexes } from '../indexes';
import { identityIndexes } from '../modules/identity/indexes';
import type { Migration } from '../migrate/types';

export const identityStaffUsers: Migration = {
  id: '202612291528_identity_staff_users',
  description: 'Create the staff user collection and unique email index.',
  async up(db) {
    await ensureIndexes(db, identityIndexes);
  },
};
