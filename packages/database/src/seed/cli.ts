import { appEnvSchema, parseEnv } from '@ecomdy/config';
import { z } from 'zod';

const env = parseEnv(z.object({ APP_ENV: appEnvSchema.default('local') }));
if (env.APP_ENV === 'production') {
  console.error('Refusing to seed production.');
  process.exit(1);
}
console.warn('[seed] no seed data defined yet. Add module seeders under src/seed/.');
