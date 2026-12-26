import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { today } from './db.js';

const KEPT = 7;
const BACKUP = /^bot-\d{4}-\d{2}-\d{2}\.db$/;

/** Uma cópia do banco por dia em `backups/`, ao lado dele. Guarda as 7 últimas. */
export function dailyBackup(databasePath: string, copyTo: (path: string) => void): void {
  if (databasePath === ':memory:') return;
  const folder = join(dirname(databasePath), 'backups');
  const file = join(folder, `bot-${today()}.db`);
  if (existsSync(file)) return;

  mkdirSync(folder, { recursive: true });
  // Só ganha o nome final quando está completo.
  const partial = `${file}.parcial`;
  rmSync(partial, { force: true });
  copyTo(partial);
  renameSync(partial, file);

  const old = readdirSync(folder).filter((name) => BACKUP.test(name)).sort().slice(0, -KEPT);
  for (const name of old) rmSync(join(folder, name));
}
