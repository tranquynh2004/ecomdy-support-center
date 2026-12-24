import type { CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';

/** One index declaration. Declarations live in src/modules/<module>/indexes.ts and are applied by migrations. */
export interface IndexSpec {
  collection: string;
  keys: IndexSpecification;
  options: CreateIndexesOptions & { name: string };
}

export async function ensureIndexes(db: Db, specs: readonly IndexSpec[]): Promise<void> {
  for (const spec of specs) {
    await db.collection(spec.collection).createIndex(spec.keys, spec.options);
  }
}
