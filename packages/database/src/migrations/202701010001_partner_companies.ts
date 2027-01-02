import { ensureIndexes } from '../indexes';
import type { Migration } from '../migrate/types';
import { CONVERSATIONS } from '../modules/conversations/documents';
import { PARTNERS, type PartnerDoc } from '../modules/identity/documents';
import { partnerIndexes } from '../modules/identity/indexes';

export const partnerCompanies: Migration = {
  id: '202701010001_partner_companies',
  description: 'Create partner companies from the names already stored on conversations.',
  async up(db) {
    await ensureIndexes(db, partnerIndexes);
    const known = await db
      .collection(CONVERSATIONS)
      .aggregate<{ _id: PartnerDoc['_id']; name: string }>([
        { $match: { partnerId: { $ne: null }, partnerName: { $type: 'string' } } },
        { $group: { _id: '$partnerId', name: { $first: '$partnerName' } } },
      ])
      .toArray();
    for (const partner of known) {
      await db.collection<PartnerDoc>(PARTNERS).updateOne(
        { nameKey: partner.name.toLowerCase() },
        {
          $setOnInsert: {
            _id: partner._id,
            name: partner.name,
            nameKey: partner.name.toLowerCase(),
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
    }
  },
};
