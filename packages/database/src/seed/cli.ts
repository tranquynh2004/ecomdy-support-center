import { appEnvSchema, infraEnvShape, parseEnv } from '@ecomdy/config';
import { z } from 'zod';
import { createMongo } from '../client';
import { extractHelpCenterSeed, seedHelpCenter } from './seed';
import { seedStaffUsers } from './staff-users';

async function main() {
  const flag = process.argv.indexOf('--extract');
  if (flag !== -1) {
    const source = process.argv[flag + 1];
    if (!source) throw new Error('Usage: seed --extract <path to Kelly src/shared/mock/data.ts>');
    await extractHelpCenterSeed(source);
    console.warn('[seed] src/seed/help-center.data.ts regenerated.');
    return;
  }
  const env = parseEnv(z.object({ APP_ENV: appEnvSchema.default('local'), ...infraEnvShape }));
  if (env.APP_ENV === 'production') throw new Error('Refusing to seed production.');
  const connection = await createMongo({
    uri: env.MONGODB_URI,
    dbName: env.MONGODB_DB,
    appName: 'ecomdy-seed',
  });
  try {
    const counts = await seedHelpCenter(connection.db);
    console.warn(
      `[seed] help center: ${counts.categories} categories, ${counts.articles} articles`,
    );
    if (env.APP_ENV === 'local') {
      const staffUsers = await seedStaffUsers(connection.db);
      console.warn(`[seed] local staff users: ${staffUsers} inserted`);
    }
  } finally {
    await connection.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
