import { describe, expect, it, vi } from 'vitest';
import { verifyMongoReplicaSet, type PreflightConnection } from './preflight';

function fake(hello: Record<string, unknown>, transactionError?: Error) {
  const calls = { inserted: 0, deleted: 0, ended: 0 };
  const collection = {
    insertOne: vi.fn(async () => {
      calls.inserted += 1;
    }),
    deleteMany: vi.fn(async () => {
      calls.deleted += 1;
    }),
  };
  const session = {
    withTransaction: vi.fn(async (fn: () => Promise<void>) => {
      await fn();
      if (transactionError) throw transactionError;
    }),
    endSession: vi.fn(async () => {
      calls.ended += 1;
    }),
  };
  const connection = {
    client: { startSession: () => session },
    db: { command: vi.fn(async () => hello), collection: () => collection },
  } as unknown as PreflightConnection;
  return { connection, calls };
}

describe('verifyMongoReplicaSet', () => {
  it('rejects a standalone server when a replica set is required', async () => {
    const { connection } = fake({});
    await expect(verifyMongoReplicaSet(connection, { required: true })).rejects.toThrow(
      /not running as a replica set/,
    );
  });

  it('allows a standalone server locally, without touching data', async () => {
    const { connection, calls } = fake({});
    const log = vi.fn();
    await verifyMongoReplicaSet(connection, { required: false, log });
    expect(calls).toEqual({ inserted: 0, deleted: 0, ended: 0 });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('standalone'));
  });

  it('rejects a replica set member that is not the primary', async () => {
    const { connection } = fake({ setName: 'rs0', isWritablePrimary: false });
    await expect(verifyMongoReplicaSet(connection, { required: true })).rejects.toThrow(
      /not the primary/,
    );
  });

  it('commits a transaction on a primary, cleans up and ends the session', async () => {
    const { connection, calls } = fake({ setName: 'rs0', isWritablePrimary: true });
    await verifyMongoReplicaSet(connection, { required: true });
    expect(calls).toEqual({ inserted: 1, deleted: 1, ended: 1 });
  });

  it('ends the session and surfaces the error when the transaction fails', async () => {
    const { connection, calls } = fake(
      { setName: 'rs0', isWritablePrimary: true },
      new Error('boom'),
    );
    await expect(verifyMongoReplicaSet(connection, { required: true })).rejects.toThrow('boom');
    expect(calls.ended).toBe(1);
    expect(calls.deleted).toBe(0);
  });
});
