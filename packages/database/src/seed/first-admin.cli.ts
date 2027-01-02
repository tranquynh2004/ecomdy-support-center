import { appEnvSchema, infraEnvShape, parseEnv } from '@ecomdy/config';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { createMongo } from '../client';
import { STAFF_USERS, type StaffUserDoc } from '../modules/identity/documents';

async function main() {
  const env = parseEnv(
    z.object({
      APP_ENV: appEnvSchema.default('local'),
      ...infraEnvShape,
      SEED_ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
      SEED_ADMIN_NAME: z.string().trim().min(1).default('Admin'),
    }),
  );
  const connection = await createMongo({
    uri: env.MONGODB_URI,
    dbName: env.MONGODB_DB,
    appName: 'ecomdy-first-admin',
  });
  try {
    const now = new Date();
    const hasLeader = await connection.db
      .collection<StaffUserDoc>(STAFF_USERS)
      .findOne({ side: 'ECOMDY', isTeamLeader: true });
    const result = await connection.db.collection<StaffUserDoc>(STAFF_USERS).updateOne(
      { email: env.SEED_ADMIN_EMAIL },
      {
        $setOnInsert: {
          _id: new ObjectId(),
          email: env.SEED_ADMIN_EMAIL,
          displayName: env.SEED_ADMIN_NAME,
          role: 'ADMIN',
          side: 'ECOMDY',
          partnerId: null,
          isActive: true,
          isTeamLeader: !hasLeader,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    console.warn(
      result.upsertedCount
        ? '[seed:first-admin] admin created'
        : '[seed:first-admin] account already exists, nothing changed',
    );
  } finally {
    await connection.close();
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error
      ? error.message.replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[redacted MongoDB URI]')
      : 'Unknown seed failure.';
  console.error(`[seed:first-admin] failed: ${message}`);
  process.exit(1);
});
