import { ensureIndexes } from '../indexes';
import { customerHistoryIndexes } from '../modules/conversations/indexes';
import type { Migration } from '../migrate/types';

export const customerHiddenConversations: Migration = {
  id: '202612310005_customer_hidden_conversations',
  description: 'Index guest-visible conversations by owner and hidden state.',
  async up(db) {
    await ensureIndexes(db, customerHistoryIndexes);
  },
};
