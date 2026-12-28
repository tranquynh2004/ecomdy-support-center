import { commonEnvShape, infraEnvShape, parseEnv } from '@ecomdy/config';
import { z } from 'zod';

const schema = z.object({
  ...commonEnvShape,
  ...infraEnvShape,
  WORKER_HEARTBEAT_FILE: z.string().min(1).default('/tmp/ecomdy-worker-alive'),
  OUTBOX_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1_000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),
  OUTBOX_LEASE_MS: z.coerce.number().int().min(15_000).max(600_000).default(30_000),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(10),
});

export type WorkerEnv = z.infer<typeof schema>;
export const loadEnv = (): WorkerEnv => parseEnv(schema);
