import { ensureIndexes } from '../indexes';
import { notificationIndexes } from '../modules/notifications/indexes';
import type { Migration } from '../migrate/types';

export const staffNotifications: Migration = {
  id: '202612310004_staff_notifications',
  description: 'Persist staff notification read state.',
  async up(db) {
    await ensureIndexes(db, notificationIndexes);
  },
};
