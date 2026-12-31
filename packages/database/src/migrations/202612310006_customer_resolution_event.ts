import { CONVERSATIONS } from '../modules/conversations/documents';
import type { Migration } from '../migrate/types';

export const customerResolutionEvent: Migration = {
  id: '202612310006_customer_resolution_event',
  description: 'Add the customer resolution event timestamp to conversations.',
  async up(db) {
    await db
      .collection(CONVERSATIONS)
      .updateMany(
        { customerResolvedAt: { $exists: false } },
        { $set: { customerResolvedAt: null } },
      );
  },
};
