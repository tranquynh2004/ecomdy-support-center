import { MongoClient, type Db } from 'mongodb';

export interface MongoConnection {
  client: MongoClient;
  db: Db;
  close(): Promise<void>;
}

/**
 * Only apps' composition roots (src/bootstrap) and @ecomdy/core may call this.
 * Majority write concern + majority read concern keep transactions and the outbox safe.
 */
export async function createMongo(options: {
  uri: string;
  dbName: string;
  appName: string;
}): Promise<MongoConnection> {
  const client = new MongoClient(options.uri, {
    appName: options.appName,
    retryWrites: true,
    writeConcern: { w: 'majority' },
    readConcern: { level: 'majority' },
    serverSelectionTimeoutMS: 5_000,
  });
  await client.connect();
  return { client, db: client.db(options.dbName), close: () => client.close() };
}

export async function pingMongo(db: Db): Promise<boolean> {
  try {
    await db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}
