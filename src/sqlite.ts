import type { DatabaseSync } from 'node:sqlite';

/** Ou tudo acontece, ou nada. */
export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
