import { ensureIndexes } from '../indexes';
import { conversationWriteIndexes } from '../modules/conversations/indexes';
import { helpCenterIndexes } from '../modules/help-center/indexes';
import type { Migration } from '../migrate/types';

export const customerPublicChat: Migration = {
  id: '202612310001_customer_public_chat',
  description: 'Index guest-owned conversations and article feedback.',
  async up(db) {
    await ensureIndexes(db, [...conversationWriteIndexes, ...helpCenterIndexes]);
  },
};
