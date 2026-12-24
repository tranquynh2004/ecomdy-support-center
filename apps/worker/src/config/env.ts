import { commonEnvShape, infraEnvShape, parseEnv } from '@ecomdy/config';
import { z } from 'zod';

const schema = z.object({
  ...commonEnvShape,
  ...infraEnvShape,
  WORKER_HEARTBEAT_FILE: z.string().min(1).default('/tmp/ecomdy-worker-alive'),
});

export type WorkerEnv = z.infer<typeof schema>;
export const loadEnv = (): WorkerEnv => parseEnv(schema);
