import { ensureIndexes } from '../indexes';
import { botAnswerIndexes } from '../modules/chatbot/indexes';
import { BOT_ANSWERS } from '../modules/chatbot/documents';
import { urgencyRuleIndexes } from '../modules/chatbot/urgency-rule-indexes';
import { SAVED_REPLIES } from '../modules/saved-replies/documents';
import { savedReplyIndexes } from '../modules/saved-replies/indexes';
import { teamSettingsIndexes } from '../modules/team-settings/indexes';
import type { Migration } from '../migrate/types';

export const adminLibrarySettings: Migration = {
  id: '202612310002_admin_library_settings',
  description: 'Support admin library mutations and team settings.',
  async up(db) {
    for (const name of [BOT_ANSWERS, SAVED_REPLIES]) {
      const collection = db.collection(name);
      const indexes = await collection.listIndexes().toArray();
      if (indexes.some((index) => index.name === 'seed_key_unique'))
        await collection.dropIndex('seed_key_unique');
    }
    await ensureIndexes(db, [
      ...botAnswerIndexes,
      ...urgencyRuleIndexes,
      ...savedReplyIndexes,
      ...teamSettingsIndexes,
    ]);
  },
};
