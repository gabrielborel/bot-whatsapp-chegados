import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setAsideSession } from '../src/session.js';

test('sessão encerrada sai do caminho, e só a última fica guardada', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'bot-session-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const auth = join(folder, 'auth');
  setAsideSession(auth);
  for (const content of ['primeira', 'segunda']) {
    mkdirSync(auth);
    writeFileSync(join(auth, 'creds.json'), content);
    setAsideSession(auth);
    assert.ok(!existsSync(auth));
    assert.equal(readFileSync(join(folder, 'auth-encerrada/creds.json'), 'utf8'), content);
  }
});
