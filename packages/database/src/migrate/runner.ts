import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import type { Migration } from './types';

const LOCK_ID = 'migration-lock';
const LOCK_TTL_MS = 5 * 60 * 1000;

export interface MigrateOptions {
  lockWaitMs?: number;
  log?: (message: string) => void;
}

interface LockDoc {
  _id: string;
  owner: string | null;
  lockedUntil: Date | null;
}

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

async function acquireLock(db: Db, owner: string, waitMs: number): Promise<void> {
  const locks = db.collection<LockDoc>('_migration_lock');
  const deadline = Date.now() + waitMs;
  for (;;) {
    const now = new Date();
    try {
      const claimed = await locks.findOneAndUpdate(
        { _id: LOCK_ID, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
        { $set: { owner, lockedUntil: new Date(now.getTime() + LOCK_TTL_MS) } },
        { upsert: true, returnDocument: 'after' },
      );
      if (claimed?.owner === owner) return;
    } catch (error) {
      // Another runner holds a live lock: the upsert tried to insert the same _id.
      if (!isDuplicateKey(error)) throw error;
    }
    if (Date.now() > deadline)
      throw new Error('Could not acquire the migration lock: another runner is active.');
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

async function releaseLock(db: Db, owner: string): Promise<void> {
  await db
    .collection<LockDoc>('_migration_lock')
    .updateOne({ _id: LOCK_ID, owner }, { $set: { owner: null, lockedUntil: null } });
}

/** Applies pending migrations in id order. Forward-only. Safe to run concurrently (one runner wins the lock). */
export async function runMigrations(
  db: Db,
  migrations: readonly Migration[],
  options: MigrateOptions = {},
): Promise<string[]> {
  const log = options.log ?? (() => undefined);
  const ids = migrations.map((migration) => migration.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate migration ids.');
  if ([...ids].sort().join() !== ids.join())
    throw new Error('Migrations must be registered in ascending id order.');

  const owner = randomUUID();
  await acquireLock(db, owner, options.lockWaitMs ?? 60_000);
  const applied: string[] = [];
  try {
    const history = db.collection<{ _id: string; description: string; appliedAt: Date }>(
      '_migrations',
    );
    const done = new Set(
      (await history.find({}, { projection: { _id: 1 } }).toArray()).map((doc) => doc._id),
    );
    for (const migration of migrations) {
      if (done.has(migration.id)) continue;
      log(`applying ${migration.id}: ${migration.description}`);
      await migration.up(db);
      await history.insertOne({
        _id: migration.id,
        description: migration.description,
        appliedAt: new Date(),
      });
      applied.push(migration.id);
    }
  } finally {
    await releaseLock(db, owner);
  }
  return applied;
}
