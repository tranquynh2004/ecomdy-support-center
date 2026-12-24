import type { Db } from 'mongodb';

export interface Migration {
  /** Sortable, unique, never reused: yyyymmddhhmm_snake_case_name. */
  id: string;
  description: string;
  /** Must be idempotent: running it twice must be safe. */
  up(db: Db): Promise<void>;
}
