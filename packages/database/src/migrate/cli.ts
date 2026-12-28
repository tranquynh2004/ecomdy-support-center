import { appEnvSchema, infraEnvShape, isDeployedEnv, parseEnv } from '@ecomdy/config';
import { z } from 'zod';
import { createMongo } from '../client';
import { migrations } from '../migrations';
import { verifyMongoReplicaSet } from '../preflight';
import { runMigrations } from './runner';

async function main() {
  const env = parseEnv(z.object({ APP_ENV: appEnvSchema.default('local'), ...infraEnvShape }));
  const connection = await createMongo({
    uri: env.MONGODB_URI,
    dbName: env.MONGODB_DB,
    appName: 'ecomdy-migrate',
  });
  try {
    await verifyMongoReplicaSet(connection, {
      required: isDeployedEnv(env.APP_ENV),
      log: (message) => console.warn(`[preflight] ${message}`),
    });
    const applied = await runMigrations(connection.db, migrations, {
      log: (message) => console.warn(`[migrate] ${message}`),
    });
    console.warn(
      `[migrate] done (${applied.length} applied, ${migrations.length - applied.length} already up to date)`,
    );
  } finally {
    await connection.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
