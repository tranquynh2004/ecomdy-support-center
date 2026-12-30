import { ObjectId } from 'mongodb';
import { DomainError } from './errors';

export interface UpdatedCursor {
  id: ObjectId;
  updatedAt: Date;
}

export interface CursorPage<T> {
  data: T[];
  meta: { nextCursor: string | null; hasMore: boolean };
}

export function encodeUpdatedCursor(position: UpdatedCursor): string {
  return Buffer.from(`${position.updatedAt.toISOString()}|${position.id.toHexString()}`).toString(
    'base64url',
  );
}

export function decodeUpdatedCursor(cursor: string | undefined): UpdatedCursor | null {
  if (cursor === undefined) return null;
  const [timestamp, id, ...extra] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (
    extra.length > 0 ||
    !timestamp ||
    !id ||
    !/^[a-f0-9]{24}$/.test(id) ||
    Number.isNaN(Date.parse(timestamp)) ||
    new Date(timestamp).toISOString() !== timestamp
  )
    throw new DomainError('VALIDATION_FAILED', 'Invalid cursor.');
  return { updatedAt: new Date(timestamp), id: new ObjectId(id) };
}

export function cursorPage<TDocument extends { _id: ObjectId; updatedAt: Date }, TItem>(
  docs: TDocument[],
  limit: number,
  map: (doc: TDocument) => TItem,
): CursorPage<TItem> {
  const hasMore = docs.length > limit;
  const selected = docs.slice(0, limit);
  const last = selected[selected.length - 1];
  return {
    data: selected.map(map),
    meta: {
      hasMore,
      nextCursor:
        hasMore && last ? encodeUpdatedCursor({ id: last._id, updatedAt: last.updatedAt }) : null,
    },
  };
}
