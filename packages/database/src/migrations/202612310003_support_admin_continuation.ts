import { ensureIndexes } from '../indexes';
import { appealIndexes } from '../modules/appeals/indexes';
import type { Migration } from '../migrate/types';

export const supportAdminContinuation: Migration = {
  id: '202612310003_support_admin_continuation',
  description: 'Persist account blocks and customer appeals.',
  async up(db) {
    await ensureIndexes(db, appealIndexes);
  },
};
