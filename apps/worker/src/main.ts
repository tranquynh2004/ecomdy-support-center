import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import pino from 'pino';
import { createInfrastructure } from './bootstrap/infrastructure';
import { loadEnv } from './config/env';
import { startOutboxRelay } from './jobs/outbox-relay';

const HEARTBEAT_MS = 10_000;

async function main() {
  const env = loadEnv();
  const log = pino({ level: env.LOG_LEVEL, base: { app: 'worker' } });
  const infrastructure = await createInfrastructure(env);

  // The container healthcheck reads this file's modification time (the worker exposes no HTTP port).
  const beat = () => writeFileSync(env.WORKER_HEARTBEAT_FILE, String(Date.now()));
  beat();
  const timer = setInterval(beat, HEARTBEAT_MS);

  // Queues and jobs are registered here as they are approved (outbox-relay first). See ARCHITECTURE.md section 10.
  const relay = startOutboxRelay({
    outbox: infrastructure.core.outbox,
    publisher: infrastructure.publisher,
    options: {
      owner: randomUUID(),
      batchSize: env.OUTBOX_BATCH_SIZE,
      leaseMs: env.OUTBOX_LEASE_MS,
      maxAttempts: env.OUTBOX_MAX_ATTEMPTS,
      publishTimeoutMs: 10_000,
    },
    pollMs: env.OUTBOX_POLL_MS,
    log,
  });
  log.info({ appEnv: env.APP_ENV }, 'worker started');

  let isStopping = false;
  const stop = async (signal: string) => {
    if (isStopping) return;
    isStopping = true;
    log.info({ signal }, 'worker stopping');
    clearInterval(timer);
    await relay.stop();
    await infrastructure.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
