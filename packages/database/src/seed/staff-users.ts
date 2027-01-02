import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { STAFF_USERS, type StaffUserDoc } from '../modules/identity/documents';

const localStaffUsers = [
  {
    email: 'admin@ecomdy.local',
    displayName: 'Linh',
    role: 'ADMIN',
  },
  {
    email: 'agent@ecomdy.local',
    displayName: 'Minh',
    role: 'AGENT',
  },
] as const;

function stableUserId(email: string): ObjectId {
  return new ObjectId(
    createHash('sha256').update(`staff-user:${email}`).digest('hex').slice(0, 24),
  );
}

export async function seedStaffUsers(db: Db): Promise<number> {
  const now = new Date();
  const documents: StaffUserDoc[] = localStaffUsers.map((user) => ({
    _id: stableUserId(user.email),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    side: 'ECOMDY',
    partnerId: null,
    isActive: true,
    isTeamLeader: user.role === 'ADMIN',
    createdAt: now,
    updatedAt: now,
  }));
  const result = await db.collection<StaffUserDoc>(STAFF_USERS).bulkWrite(
    documents.map((document) => ({
      updateOne: {
        filter: { email: document.email },
        update: { $setOnInsert: document },
        upsert: true,
      },
    })),
    { ordered: true },
  );
  return result.upsertedCount;
}
