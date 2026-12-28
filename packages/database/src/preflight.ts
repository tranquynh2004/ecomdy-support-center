import type { ClientSession, Db } from 'mongodb';

/** The slice of MongoConnection the preflight needs (kept narrow so it can be unit-tested without a server). */
export interface PreflightConnection {
  client: { startSession(): ClientSession };
  db: Db;
}

export interface PreflightOptions {
  /** Staging and production: refuse to start unless transactions work. */
  required: boolean;
  log?: (message: string) => void;
}

/**
 * The outbox needs multi-document transactions (INV-7), and MongoDB only offers them on a replica set.
 * A standalone mongod (for example a one-click database template) would pass a plain ping and then fail
 * at the first business write, so this check runs at boot and in the pre-deploy migration step.
 */
export async function verifyMongoReplicaSet(
  connection: PreflightConnection,
  options: PreflightOptions,
): Promise<void> {
  const log = options.log ?? (() => undefined);
  const hello = (await connection.db.command({ hello: 1 })) as {
    setName?: unknown;
    isWritablePrimary?: unknown;
  };
  const setName = typeof hello.setName === 'string' ? hello.setName : undefined;

  if (!setName) {
    if (options.required) {
      throw new Error(
        'MongoDB is not running as a replica set. Transactions (outbox, INV-7) need one. ' +
          'Use a replica set (for example MongoDB Atlas, or a mongod started with --replSet and initiated).',
      );
    }
    log(
      'standalone MongoDB: transactions are unavailable (allowed only for APP_ENV=local or test)',
    );
    return;
  }
  if (hello.isWritablePrimary !== true) {
    throw new Error(
      `The MongoDB node we are connected to is not the primary of replica set "${setName}". ` +
        'Point MONGODB_URI at the replica set (or use directConnection=true on the primary).',
    );
  }

  const session = connection.client.startSession();
  try {
    await session.withTransaction(async () => {
      await connection.db.collection('_preflight').insertOne({ at: new Date() }, { session });
    });
    await connection.db.collection('_preflight').deleteMany({});
  } finally {
    await session.endSession();
  }
  log(`replica set "${setName}" is primary and a transaction committed`);
}
