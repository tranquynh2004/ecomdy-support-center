import { ensureIndexes } from '../indexes';
import { helpCenterIndexes } from '../modules/help-center/indexes';
import type { Migration } from '../migrate/types';

export const helpCenterCollections: Migration = {
  id: '202612261200_help_center_indexes',
  description: 'Collections and indexes for Help Center categories and articles.',
  async up(db) {
    await ensureIndexes(db, helpCenterIndexes);
  },
};
