import { ensureIndexes } from '../indexes';
import { botAnswerIndexes } from '../modules/chatbot/indexes';
import { conversationIndexes } from '../modules/conversations/indexes';
import { savedReplyIndexes } from '../modules/saved-replies/indexes';
import type { Migration } from '../migrate/types';

export const staffReadCollections: Migration = {
  id: '202612291500_staff_read_indexes',
  description: 'Collections and indexes for staff reads and idempotent local seed data.',
  async up(db) {
    await ensureIndexes(db, [...conversationIndexes, ...savedReplyIndexes, ...botAnswerIndexes]);
  },
};
