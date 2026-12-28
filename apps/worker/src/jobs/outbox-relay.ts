import type { OutboxPublisher, OutboxService, RelayOptions } from '@ecomdy/core';
import type { Logger } from 'pino';

export function startOutboxRelay(deps: {
  outbox: OutboxService;
  publisher: OutboxPublisher;
  options: RelayOptions;
  pollMs: number;
  log: Logger;
}): { stop(): Promise<void> } {
  let isStopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  async function tick(): Promise<void> {
    let delay = deps.pollMs;
    try {
      const result = await deps.outbox.relayOnce(deps.publisher, deps.options);
      if (result.dead > 0) deps.log.error(result, 'outbox events moved to DEAD');
      else if (result.retried > 0) deps.log.warn(result, 'outbox publish will be retried');
      if (result.published === deps.options.batchSize) delay = 0;
    } catch (error) {
      deps.log.error({ err: error }, 'outbox relay failed');
    }
    if (!isStopped) schedule(delay);
  }

  function schedule(delay: number): void {
    timer = setTimeout(() => {
      running = tick();
    }, delay);
  }

  schedule(0);
  return {
    async stop() {
      isStopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
