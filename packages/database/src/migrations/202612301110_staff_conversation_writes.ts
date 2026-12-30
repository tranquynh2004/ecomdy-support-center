import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { ensureIndexes } from '../indexes';
import { CONVERSATIONS } from '../modules/conversations/documents';
import { conversationWriteIndexes } from '../modules/conversations/indexes';
import { identityTeamIndexes } from '../modules/identity/indexes';
import { STAFF_USERS } from '../modules/identity/documents';
import type { Migration } from '../migrate/types';

export const staffConversationWrites: Migration = {
  id: '202612301110_staff_conversation_writes',
  description: 'Add staff conversation mutation indexes and urgency to Kelly-seeded conversations.',
  async up(db) {
    await db.collection(CONVERSATIONS).updateMany(
      { seedKey: /^kelly:/, $or: [{ urgency: { $exists: false } }, { replyTimeHours: { $exists: false } }] },
      [
        {
          $set: {
            urgency: {
              $switch: {
                branches: [
                  {
                    case: { $in: ['$issueType', ['PAYMENT', 'ACCOUNT_BLOCKED']] },
                    then: 'URGENT',
                  },
                  {
                    case: { $in: ['$issueType', ['GENERAL', 'PRE_SALES']] },
                    then: 'LOW',
                  },
                ],
                default: 'NORMAL',
              },
            },
            replyTimeHours: {
              $switch: {
                branches: [
                  { case: { $eq: ['$issueType', 'PAYMENT'] }, then: 1 },
                  { case: { $eq: ['$issueType', 'ACCOUNT_BLOCKED'] }, then: 1 },
                  { case: { $eq: ['$issueType', 'GENERAL'] }, then: 24 },
                  { case: { $eq: ['$issueType', 'PRE_SALES'] }, then: 24 },
                ],
                default: 4,
              },
            },
          },
        },
      ],
    );
    await db.collection(STAFF_USERS).updateOne(
      {
        _id: new ObjectId(
          createHash('sha256')
            .update('staff-user:admin@ecomdy.local')
            .digest('hex')
            .slice(0, 24),
        ),
      },
      { $set: { displayName: 'Linh' } },
    );
    await db.collection(STAFF_USERS).updateOne(
      {
        _id: new ObjectId(
          createHash('sha256')
            .update('staff-user:agent@ecomdy.local')
            .digest('hex')
            .slice(0, 24),
        ),
      },
      { $set: { displayName: 'Minh' } },
    );
    const legacyAssignees = ['a-linh', 'a-minh', 'a-mai', 'a-tuan', 'a-vy', 'a-hoa'];
    const legacyIds = legacyAssignees.map((legacyId) => ({
      legacyId,
      id: new ObjectId(
        createHash('sha256').update(`agent:${legacyId}`).digest('hex').slice(0, 24),
      ),
    }));
    const adminId = new ObjectId(
      createHash('sha256').update('staff-user:admin@ecomdy.local').digest('hex').slice(0, 24),
    );
    const agentId = new ObjectId(
      createHash('sha256').update('staff-user:agent@ecomdy.local').digest('hex').slice(0, 24),
    );
    const branches = legacyIds.map(({ legacyId, id }) => ({
      case: { $eq: ['$assigneeId', id] },
      then: legacyId === 'a-linh' ? adminId : agentId,
    }));
    await db.collection(CONVERSATIONS).updateMany(
      { seedKey: /^kelly:/, handledBy: 'ECOMDY', assigneeId: { $in: legacyIds.map(({ id }) => id) } },
      [{ $set: { assigneeId: { $switch: { branches, default: '$assigneeId' } } } }],
    );
    await db.collection(CONVERSATIONS).updateMany(
      { seedKey: /^kelly:/, handledBy: 'ECOMDY', assigneeId: null },
      [{ $set: { assigneeId: agentId } }],
    );
    const productNames = [
      ['p-wl', 'White Label'],
      ['p-tta', 'Ads account'],
      ['p-topup', 'Top-up'],
      ['p-ads', 'Ads account'],
      ['p-billing', 'Billing'],
      ['p-ads-manager', 'Ads Manager'],
      ['p-media', 'Ecomdy Media'],
      ['p-ecomdy-billing', 'Billing'],
      ['p-nova-billing', 'Billing'],
      ['p-nova-topup', 'Top-up'],
      ['p-nova-ads', 'Ads account'],
    ] as const;
    const partnerNames = [
      ['pt-bright', 'Brightway Ads'],
      ['pt-nova', 'Nova Growth'],
    ] as const;
    const productBranches = productNames.map(([sourceId, name]) => ({
      case: {
        $eq: [
          '$productId',
          new ObjectId(
            createHash('sha256').update(`product:${sourceId}`).digest('hex').slice(0, 24),
          ),
        ],
      },
      then: name,
    }));
    const partnerBranches = partnerNames.map(([sourceId, name]) => ({
      case: {
        $eq: [
          '$partnerId',
          new ObjectId(
            createHash('sha256').update(`partner:${sourceId}`).digest('hex').slice(0, 24),
          ),
        ],
      },
      then: name,
    }));
    await db.collection(CONVERSATIONS).updateMany(
      {
        seedKey: /^kelly:/,
        $or: [{ productName: { $exists: false } }, { partnerName: { $exists: false } }],
      },
      [
        {
          $set: {
            productName: { $switch: { branches: productBranches, default: null } },
            partnerName: { $switch: { branches: partnerBranches, default: null } },
          },
        },
      ],
    );
    await ensureIndexes(db, [...conversationWriteIndexes, ...identityTeamIndexes]);
  },
};
