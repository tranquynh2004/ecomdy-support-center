import { appEnvSchema, infraEnvShape, parseEnv } from '@ecomdy/config';
import { z } from 'zod';
import { createMongo } from '../client';
import { isLocalhostMongoUri, seedAdmin } from './admin-seed';

async function main() {
  const env = parseEnv(z.object({ APP_ENV: appEnvSchema.default('local'), ...infraEnvShape }));
  if (env.APP_ENV !== 'local') throw new Error('Admin seed is only allowed when APP_ENV=local.');
  if (!isLocalhostMongoUri(env.MONGODB_URI))
    throw new Error('Admin seed is only allowed for a MongoDB URI on localhost.');

  const connection = await createMongo({
    uri: env.MONGODB_URI,
    dbName: env.MONGODB_DB,
    appName: 'ecomdy-admin-seed',
  });
  try {
    const counts = await seedAdmin(connection.db);
    console.warn(
      `[seed:admin] inserted ${counts.conversations} conversations, ${counts.messages} messages, ${counts.savedReplies} saved replies, ${counts.botAnswers} bot answers, ${counts.urgencyRules} urgency rules, ${counts.teamSettings} team settings, ${counts.staffUsers} staff users`,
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
  console.error(`[seed:admin] failed: ${message}`);
  process.exit(1);
});
