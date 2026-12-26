import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { WAMessage, WASocket } from 'baileys';

process.env.PREFIX = '!';
process.env.ALLOWED_CHATS = '*';
process.env.DATABASE_PATH = ':memory:';
const { flyAviator, parseAmount, parseTarget, rng, spinSlot } = await import('../src/casino.js');
const { openStore } = await import('../src/db.js');
const { handleMessage } = await import('../src/router.js');

let nextGroup = 0;

/** Um grupo novo com o relógio parado. `say` avança o tempo, para não cair no cooldown. */
function setup(t: TestContext) {
  // Um ano por teste: o cooldown é compartilhado, então o relógio não pode voltar.
  const year = 2030 + ++nextGroup;
  t.mock.timers.enable({ apis: ['Date'], now: new Date(`${year}-12-26T15:00:00Z`) });
  const chat = `${nextGroup}@g.us`;
  const sent: string[] = [];
  const sock = { sendMessage: async (_: string, content: { text: string }) => void sent.push(content.text) } as unknown as WASocket;

  async function say(text: string, key: object = {}, pushName = 'Ana'): Promise<string | undefined> {
    t.mock.timers.setTime(Date.now() + 5_000);
    const before = sent.length;
    await handleMessage(sock, {
      key: { remoteJid: chat, participant: 'ana@lid', id: 'x', ...key },
      message: { conversation: text },
      pushName,
      messageTimestamp: Math.floor(Date.now() / 1000),
    } as WAMessage);
    assert.ok(sent.length - before <= 1, 'no máximo uma resposta por comando');
    return sent[before];
  }
  /** Os próximos sorteios devolvem estes valores, na ordem. */
  const draw = (...values: number[]) => {
    t.mock.method(rng, 'int', () => values.shift() ?? assert.fail('sorteio a mais'));
  };
  return { say, draw, setTime: (monthDayTime: string) => t.mock.timers.setTime(new Date(`${year}-${monthDayTime}Z`).getTime()) };
}

test('parseAmount', () => {
  for (const [input, bet] of [['10', 10], ['500', 500], ['1.000', 1000], ['tudo', 1500], ['all', 1500], ['metade', 750], ['1k', 1000], ['1,5k', 1500], ['1.2k', 1200]] as const) {
    assert.deepEqual(parseAmount(input, 1500), { amount: bet });
  }
  for (const input of ['0', '9', '-5', '1.5', 'abc', '1e3', '1501', '99999999999999999999', '2k', 'k', '1kk', '-1k', '']) {
    assert.ok('error' in parseAmount(input, 1500), input);
  }
  assert.ok('error' in parseAmount('tudo', 0));
  assert.ok('error' in parseAmount('tudo', 9));
  assert.ok('error' in parseAmount('metade', 1, 1));
  assert.deepEqual(parseAmount('1', 5, 1), { amount: 1 });
});

test('parseTarget', () => {
  for (const [input, target] of [['2', 200], ['2x', 200], ['2,5', 250], ['2.5x', 250], ['1.01', 101], ['1.15', 115], ['100', 10000]] as const) {
    assert.equal(parseTarget(input), target);
  }
  for (const input of ['1', '1.00', '0.5', '100.01', '-2', '2.555', 'abc', 'x', '1e2']) assert.equal(parseTarget(input), undefined, input);
});

test('slot: as 216 combinações pagam 94,9% em média', (t) => {
  let total = 0;
  for (let i = 0; i < 216; i++) {
    const values = [Math.floor(i / 36), Math.floor(i / 6) % 6, i % 6];
    t.mock.method(rng, 'int', () => values.shift()!);
    total += spinSlot().multiplier;
  }
  assert.equal(total, 90 + 115);
});

test('aviator: a chance de passar do alvo é 0,97 / alvo', (t) => {
  let n = 0;
  t.mock.method(rng, 'int', () => n);
  for (const target of [101, 200, 250, 10_000]) {
    const last = Math.floor((97 * 2 ** 32) / target);
    n = last - 1;
    assert.ok(flyAviator() >= target);
    n = last;
    assert.ok(flyAviator() < target);
    assert.ok(Math.abs(last / 2 ** 32 - 97 / target) < 1e-9);
  }
  n = 2 ** 32 - 1;
  assert.equal(flyAviator(), 100);
  n = 0;
  assert.equal(flyAviator(), 100_000);
});

test('daily: uma vez por dia, virando à meia-noite de Brasília', async (t) => {
  const { say, setTime } = setup(t);
  assert.match((await say('!saldo'))!, /1\.000 moedas/);
  assert.match((await say('!daily'))!, /1\.500 moedas/);
  assert.match((await say('!daily'))!, /já pegou/);
  setTime('12-27T02:59:00');
  assert.match((await say('!daily'))!, /já pegou/);
  setTime('12-27T03:00:00');
  assert.match((await say('!daily'))!, /600 moedas[^]*2 dias seguidos[^]*2\.100 moedas/);
});

test('moeda, slot e aviator acertam o saldo', async (t) => {
  const { say, draw } = setup(t);
  draw(0);
  assert.match((await say('!moeda 100 cara'))!, /Ganhou 100 moedas[^]*1\.100 moedas/);
  draw(0);
  assert.match((await say('!moeda 100 coroa'))!, /Perdeu 100 moedas[^]*1\.000 moedas/);
  draw(5, 5, 5);
  assert.match((await say('!slot 100'))!, /40x[^]*Ganhou 3\.900 moedas[^]*4\.900 moedas/);
  draw(1, 2, 1);
  assert.match((await say('!slot 100'))!, /Recuperou[^]*4\.900 moedas/);
  draw(0);
  assert.match((await say('!aviator 100 2,5'))!, /Sacou em \*2\.50x\*[^]*Ganhou 150 moedas[^]*5\.050 moedas/);
  draw(2 ** 32 - 1);
  assert.match((await say('!aviator tudo 1.01'))!, /caiu em \*1\.00x\*[^]*Saldo: \*0 moedas/);
  assert.match((await say('!slot 10'))!, /quebrado/);
});

test('comando errado não mexe no saldo', async (t) => {
  const { say, draw } = setup(t);
  draw();
  assert.match((await say('!moeda 100'))!, /!cara 100/);
  assert.match((await say('!dnv'))!, /ainda não jogou/);
  assert.match((await say('!aviator 100 1'))!, /1\.01 a 100/);
  assert.match((await say('!slot 5000'))!, /só tem 1\.000/);
  assert.match((await say('!slot -50'))!, /número inteiro/);
  assert.match((await say('!saldo'))!, /1\.000 moedas/);
});

test('saldo é por grupo, e a mesma pessoa por número ou LID tem um saldo só', async (t) => {
  const { say } = setup(t);
  await say('!daily');
  assert.match((await say('!saldo', { remoteJid: 'outro@g.us' }))!, /1\.000 moedas/);
  assert.match((await say('!saldo', { participant: '5511@s.whatsapp.net', participantAlt: 'ana@lid' }))!, /1\.500 moedas/);
  assert.match((await say('!saldo', { remoteJid: '5511@s.whatsapp.net', participant: undefined }))!, /só funciona em grupo/);
});

test('ricos ordena por saldo e usa o nome mais recente', async (t) => {
  const { say } = setup(t);
  await say('!saldo', { participant: 'bia@lid' }, 'Bia');
  await say('!daily', {}, 'Ana');
  assert.match((await say('!ricos', {}, 'Ana\nSilva'))!, /🥇 Ana Silva: 1\.500 moedas\n🥈 Bia: 1\.000 moedas$/);
});

test('saldo continua depois de reabrir o banco', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'data', 'bot.db');
    const first = openStore(path);
    first.getUser('g', 'u', 'Ana');
    assert.equal(first.settleBet('g', 'u', 100, 0), 900);
    assert.throws(() => first.settleBet('g', 'u', 901, 5000));
    first.close();
    const second = openStore(path);
    assert.deepEqual({ ...second.getUser('g', 'u', '') }, { name: 'Ana', balance: 900 });
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
