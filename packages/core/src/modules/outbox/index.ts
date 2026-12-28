import { randomUUID } from 'node:crypto';
import type { OutboxStatus } from '@ecomdy/contracts';
import type { ClientSession, Db } from 'mongodb';

export interface NewOutboxEvent {
  type: string;
  payload: Record<string, unknown>;
  dedupeKey?: string;
  availableAt?: Date;
}

export interface OutboxEvent {
  _id: string;
  type: string;
  payload: Record<string, unknown>;
  dedupeKey?: string;
  status: OutboxStatus;
  attempts: number;
  createdAt: Date;
  availableAt: Date;
  leaseOwner?: string;
  leaseExpiresAt?: Date;
  publishedAt?: Date;
  lastError?: string;
}

export interface OutboxPublisher {
  publish(event: OutboxEvent): Promise<void>;
}

export interface RelayOptions {
  owner: string;
  batchSize: number;
  leaseMs: number;
  maxAttempts: number;
  publishTimeoutMs: number;
}

export interface RelayResult {
  published: number;
  retried: number;
  dead: number;
}

const MAX_BACKOFF_MS = 5 * 60 * 1000;

export const backoffMs = (attempts: number) =>
  Math.min(1_000 * 2 ** Math.max(attempts - 1, 0), MAX_BACKOFF_MS);

async function withTimeout(work: Promise<void>, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Publish timed out.')), timeoutMs);
  });
  try {
    await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createOutboxService(deps: { db: Db; now: () => Date }) {
  const events = deps.db.collection<OutboxEvent>('outbox_events');

  async function enqueue(session: ClientSession, event: NewOutboxEvent): Promise<string> {
    if (!session.inTransaction()) throw new Error('Outbox events require an active transaction.');
    const now = deps.now();
    const _id = randomUUID();
    await events.insertOne(
      {
        ...event,
        _id,
        status: 'PENDING',
        attempts: 0,
        createdAt: now,
        availableAt: event.availableAt ?? now,
      },
      { session, ignoreUndefined: true },
    );
    return _id;
  }

  async function claim(options: RelayOptions): Promise<OutboxEvent | null> {
    const now = deps.now();
    return events.findOneAndUpdate(
      {
        $or: [
          { status: 'PENDING', availableAt: { $lte: now } },
          {
            status: 'CLAIMED',
            leaseExpiresAt: { $lte: now },
            attempts: { $lt: options.maxAttempts },
          },
        ],
      },
      {
        $set: {
          status: 'CLAIMED',
          leaseOwner: options.owner,
          leaseExpiresAt: new Date(now.getTime() + options.leaseMs),
        },
        $inc: { attempts: 1 },
      },
      { sort: { availableAt: 1 }, returnDocument: 'after' },
    );
  }

  async function reapExhausted(maxAttempts: number): Promise<number> {
    const result = await events.updateMany(
      { status: 'CLAIMED', leaseExpiresAt: { $lte: deps.now() }, attempts: { $gte: maxAttempts } },
      {
        $set: { status: 'DEAD', lastError: 'Lease expired on the last attempt.' },
        $unset: { leaseOwner: '', leaseExpiresAt: '' },
      },
    );
    return result.modifiedCount;
  }

  async function markPublished(event: OutboxEvent, owner: string): Promise<boolean> {
    const result = await events.updateOne(
      { _id: event._id, status: 'CLAIMED', leaseOwner: owner },
      {
        $set: { status: 'PUBLISHED', publishedAt: deps.now() },
        $unset: { leaseOwner: '', leaseExpiresAt: '', lastError: '' },
      },
    );
    return result.modifiedCount === 1;
  }

  async function markFailed(
    event: OutboxEvent,
    options: RelayOptions,
    error: unknown,
  ): Promise<OutboxStatus> {
    const status: OutboxStatus = event.attempts >= options.maxAttempts ? 'DEAD' : 'PENDING';
    await events.updateOne(
      { _id: event._id, status: 'CLAIMED', leaseOwner: options.owner },
      {
        $set: {
          status,
          availableAt: new Date(deps.now().getTime() + backoffMs(event.attempts)),
          lastError: (error instanceof Error ? error.message : String(error)).slice(0, 500),
        },
        $unset: { leaseOwner: '', leaseExpiresAt: '' },
      },
    );
    return status;
  }

  async function relayOnce(
    publisher: OutboxPublisher,
    options: RelayOptions,
  ): Promise<RelayResult> {
    if (options.publishTimeoutMs >= options.leaseMs)
      throw new Error('publishTimeoutMs must be shorter than leaseMs.');
    const result: RelayResult = {
      published: 0,
      retried: 0,
      dead: await reapExhausted(options.maxAttempts),
    };
    for (let index = 0; index < options.batchSize; index += 1) {
      const event = await claim(options);
      if (!event) break;
      try {
        await withTimeout(publisher.publish(event), options.publishTimeoutMs);
        if (await markPublished(event, options.owner)) result.published += 1;
      } catch (error) {
        if ((await markFailed(event, options, error)) === 'DEAD') result.dead += 1;
        else result.retried += 1;
      }
    }
    return result;
  }

  return { enqueue, claim, relayOnce };
}
export type OutboxService = ReturnType<typeof createOutboxService>;
