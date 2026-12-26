import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.DATABASE_PATH = ':memory:';
const { dailyBackup } = await import('../src/backup.js');
const { openStore } = await import('../src/db.js');

test('backup: um por dia, sete no total, e a cópia abre com os dados', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'bot-backup-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2030-01-01T15:00:00Z') });
  const path = join(folder, 'bot.db');
  const store = openStore(path);
  store.getUser('g', 'u', 'Ana');
  const backups = join(folder, 'backups');

  dailyBackup(path, store.copyTo);
  writeFileSync(join(backups, 'minha-copia.db'), 'não apague');
  let copies = 0;
  dailyBackup(path, () => copies++);
  assert.equal(copies, 0, 'já tem o de hoje');

  // Se a cópia falhar no meio, ela não vale como backup do dia.
  t.mock.timers.setTime(new Date('2030-01-02T15:00:00Z').getTime());
  assert.throws(() => dailyBackup(path, () => assert.fail('disco cheio')));
  assert.ok(!existsSync(join(backups, 'bot-2030-01-02.db')));

  for (let day = 2; day <= 10; day++) {
    t.mock.timers.setTime(new Date(Date.UTC(2030, 0, day, 15)).getTime());
    dailyBackup(path, store.copyTo);
  }
  store.close();
  const files = readdirSync(backups).sort();
  assert.deepEqual([files.length, files[0], files.at(-1)], [8, 'bot-2030-01-04.db', 'minha-copia.db']);

  const copy = openStore(join(backups, 'bot-2030-01-10.db'));
  assert.equal(copy.nameOf('g', 'u'), 'Ana');
  copy.close();
});
