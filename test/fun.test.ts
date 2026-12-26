import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { GroupParticipant, WAMessage, WASocket } from 'baileys';

process.env.PREFIX = '/!';
process.env.ALLOWED_CHATS = '*';
process.env.DATABASE_PATH = ':memory:';
const { rng } = await import('../src/casino.js');
const { openStore } = await import('../src/db.js');
const { handleMessage } = await import('../src/router.js');
const { forgetGroup } = await import('../src/members.js');
const { meters } = await import('../src/meters.js');

const PEOPLE: GroupParticipant[] = [
  { id: '1@lid', phoneNumber: '5511@s.whatsapp.net', admin: 'admin' },
  { id: '2@lid', phoneNumber: '5522@s.whatsapp.net' },
  { id: '3@lid', phoneNumber: '5533@s.whatsapp.net' },
  { id: '4@lid', phoneNumber: '5544@s.whatsapp.net' },
  { id: '9@lid', phoneNumber: '5599@s.whatsapp.net' },
];
const BOT = '9@lid';

let nextGroup = 0;

function setup(t: TestContext, participants = PEOPLE) {
  // Um ano por teste: o cooldown é compartilhado, então o relógio não pode voltar.
  const year = 2030 + ++nextGroup;
  t.mock.timers.enable({ apis: ['Date'], now: new Date(`${year}-12-26T15:00:00Z`) });
  const chat = `${nextGroup}@g.us`;
  const sent: { text: string; mentions: string[] }[] = [];
  let fetches = 0;
  const sock = {
    user: { id: '5599:3@s.whatsapp.net', lid: '9:3@lid' },
    groupMetadata: async () => {
      fetches++;
      return { id: chat, subject: 'Teste', participants };
    },
    sendMessage: async (_: string, content: { text: string; mentions?: string[] }) => {
      sent.push({ text: content.text, mentions: content.mentions ?? [] });
    },
  } as unknown as WASocket;

  async function say(text: string, options: { from?: object; contextInfo?: object } = {}) {
    t.mock.timers.setTime(Date.now() + 5_000);
    const before = sent.length;
    await handleMessage(sock, {
      key: { remoteJid: chat, participant: '1@lid', id: 'x', ...options.from },
      message: { extendedTextMessage: { text, contextInfo: options.contextInfo } },
      pushName: 'Ana',
      messageTimestamp: Math.floor(Date.now() / 1000),
    } as WAMessage);
    assert.equal(sent.length, before + 1, `${text} deveria ter uma resposta`);
    const reply = sent[before]!;
    for (const jid of reply.mentions) assert.ok(reply.text.includes(`@${jid.split('@')[0]}`), 'toda menção aparece no texto');
    return reply;
  }
  const tagging = (text: string, ...jids: string[]) => say(text, { contextInfo: { mentionedJid: jids } });
  return { say, tagging, chat, sock, fetches: () => fetches, setTime: (value: string) => t.mock.timers.setTime(new Date(`${year}-${value}Z`).getTime()) };
}

test('medidor: fixo no dia, e /gay é o primeiro do /rankgay', async (t) => {
  const { say, setTime, fetches } = setup(t);
  for (const meter of meters) {
    const winner = await say(`/${meter.name}`);
    assert.equal(winner.mentions.length, 1);
    assert.deepEqual(await say(`/${meter.name}`), winner);

    const rank = await say(`!rank${meter.name}`);
    assert.equal(rank.mentions[0], winner.mentions[0]);
    assert.deepEqual([...rank.mentions].sort(), ['1@lid', '2@lid', '3@lid', '4@lid'], 'o bot não entra');
    const percents = [...rank.text.matchAll(/: (\d+)%/g)].map((m) => Number(m[1]));
    assert.deepEqual(percents, [...percents].sort((a, b) => b - a));
    assert.ok(winner.text.includes(`${percents[0]}%`));
  }
  assert.ok(fetches() < 5, 'usa o cache do grupo');

  const today = await say('/rankgay');
  setTime('12-27T15:00:00');
  assert.notDeepEqual(await say('/rankgay'), today);
});

test('medidor de uma pessoa: marcada por LID, por número, respondida ou "eu"', async (t) => {
  const { say, tagging } = setup(t);
  const byLid = await tagging('/gay @2', '2@lid');
  assert.deepEqual(byLid.mentions, ['2@lid']);
  assert.match(byLid.text, /@2 é \*\d+% gay\*/);
  assert.deepEqual(await tagging('/gay @5522', '5522@s.whatsapp.net'), byLid);
  assert.deepEqual(await say('/gay', { contextInfo: { participant: '2@lid', quotedMessage: { conversation: 'oi' } } }), byLid);
  assert.deepEqual((await say('/gay eu')).mentions, ['1@lid']);
  assert.ok((await say('/rankgay')).text.includes(`@2: ${/(\d+)%/.exec(byLid.text)![1]}%`));
});

test('medidor: bot, desconhecido, nome sem @ e resposta ao bot', async (t) => {
  const { say, tagging } = setup(t);
  assert.match((await tagging('/corno @9', BOT)).text, /sou só o bot/);
  assert.match((await tagging('/corno @77', '77@lid')).text, /Não achei/);
  assert.match((await say('/corno fulano')).text, /Marca a pessoa com @/);
  assert.match((await say('/corno', { contextInfo: { participant: BOT, quotedMessage: {} } })).text, /Mais corno do grupo hoje/);
});

test('acentos e os dois prefixos funcionam', async (t) => {
  const { say } = setup(t);
  assert.deepEqual(await say('!HÉTERO'), await say('/hetero'));
  assert.deepEqual(await say('/rankpinguço'), await say('/rankpinguco'));
  assert.match((await say('/medidores')).text, /17|Medidores/);
});

test('/mefora tira de tudo e /mevolta devolve', async (t) => {
  const { say, tagging } = setup(t);
  // Entra pelo número, sem LID na mensagem: tem que valer para a mesma pessoa.
  const bia = { from: { participant: '5522@s.whatsapp.net' } };
  await say('/mefora', bia);
  assert.deepEqual([...(await say('/rankgay')).mentions].sort(), ['1@lid', '3@lid', '4@lid']);
  assert.match((await tagging('/gay @2', '2@lid')).text, /pediu pra ficar fora/);
  assert.match((await tagging('/ship @1 @2', '1@lid', '2@lid')).text, /pediu pra ficar fora/);
  assert.doesNotMatch((await tagging('/perfil @2', '2@lid')).text, /Hoje/);
  await say('/mevolta', bia);
  assert.equal((await say('/rankgay')).mentions.length, 4);
});

test('/zoeira: só admin muda, e desligada bloqueia os comandos', async (t) => {
  const { say } = setup(t);
  assert.match((await say('/zoeira off', { from: { participant: '2@lid' } })).text, /Só admin/);
  assert.match((await say('/zoeira')).text, /ligada/);
  await say('/zoeira off');
  for (const command of ['/gay', '/ship', '/perfil', '/medidores']) assert.match((await say(command)).text, /desligada/);
  assert.match((await say('/saldo')).text, /1\.000/);
  await say('/zoeira on');
  assert.match((await say('/gay')).text, /Mais gay/);
});

test('/ship é igual em qualquer ordem; /casal são duas pessoas', async (t) => {
  const { say, tagging } = setup(t);
  const percent = (text: string) => /\*(\d+)%\*/.exec(text)![1];
  const ab = await tagging('/ship @2 @3', '2@lid', '3@lid');
  const ba = await tagging('/ship @3 @2', '5533@s.whatsapp.net', '2@lid');
  assert.equal(percent(ab.text), percent(ba.text));
  assert.deepEqual((await tagging('/ship @2', '2@lid')).mentions, ['1@lid', '2@lid']);
  assert.match((await tagging('/ship @1', '1@lid')).text, /Amor próprio/);
  assert.match((await say('/ship')).text, /Marca duas pessoas/);

  const couple = await say('/casal');
  assert.equal(new Set(couple.mentions).size, 2);
  assert.deepEqual(await say('/casal'), couple);
});

test('grupo com uma pessoa só não quebra', async (t) => {
  const { say } = setup(t, [PEOPLE[0]!, PEOPLE[4]!]);
  assert.match((await say('/casal')).text, /Não tem gente suficiente/);
  assert.deepEqual((await say('/gay')).mentions, ['1@lid']);
  await say('/mefora');
  assert.match((await say('/gay')).text, /Não tem gente suficiente/);
  assert.match((await say('/quem é o mais lindo?')).text, /Não tem gente suficiente/);
});

test('/quem e /chance', async (t) => {
  const { say } = setup(t);
  t.mock.method(rng, 'int', (max: number) => max - 1);
  assert.deepEqual((await say('/quem é o mais atrasado?')).mentions, ['4@lid']);
  assert.match((await say('/chance de chover')).text, /100%/);
  assert.match((await say('/chance')).text, /Usa assim/);
});

test('/perfil mostra moedas, jogos e seis medidores que batem com o /gay', async (t) => {
  const { say, tagging } = setup(t);
  assert.match((await say('/perfil')).text, /1\.000 moedas \(1º mais rico\)[^]*Ainda não apostou/);
  t.mock.method(rng, 'int', () => 0);
  await say('/moeda 100 cara');
  await say('/moeda 100 coroa');
  await say('/moeda 400 cara');
  const mine = (await say('/perfil')).text;
  assert.match(mine, /1\.400 moedas[^]*3 jogadas, ganhou 67%[^]*Maior lucro: 400 moedas/);
  const shown = [...mine.matchAll(/(\d+)% (\S+)$/gm)].filter((m) => meters.some((meter) => meter.label.toLowerCase() === m[2]));
  assert.equal(shown.length, 6);
  for (const [, percent, label] of shown) {
    assert.ok((await say(`/${label} eu`)).text.includes(`*${percent}% ${label}*`));
  }
  assert.match((await tagging('/perfil @3', '3@lid')).text, /Ainda não usou o bot/);
});

test('/menu e as categorias', async (t) => {
  const { say } = setup(t);
  const { text } = await say('/menu');
  assert.match(text, /\/gay  \/rankgay[^]*\/perfil[^]*\/slot[^]*\/menu zoeira/);
  assert.doesNotMatch(text, /corno/);
  assert.match((await say('/menu cassino')).text, /\*\/aviator <valor> <multiplicador>\*/);
});

test('quem entra no grupo aparece depois que o cache é limpo', async (t) => {
  const people = [...PEOPLE];
  const { say, chat } = setup(t, people);
  assert.equal((await say('/rankgay')).mentions.length, 4);
  people.push({ id: '5@lid' });
  forgetGroup(chat);
  assert.equal((await say('/rankgay')).mentions.length, 5);
});

test('banco da versão anterior migra sem perder saldo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE users (group_id TEXT NOT NULL, user_id TEXT NOT NULL, name TEXT NOT NULL,
      balance INTEGER NOT NULL CHECK (balance >= 0), last_daily TEXT, PRIMARY KEY (group_id, user_id));
      INSERT INTO users VALUES ('g', 'u', 'Ana', 4321, '2026-12-26')`);
    old.close();
    for (let i = 0; i < 2; i++) {
      const store = openStore(path);
      assert.deepEqual({ ...store.getStats('g', 'u') }, { balance: 4321, games: 0, wins: 0, best_win: 0, position: 1 });
      assert.equal(store.claimDaily('g', 'u', new Date('2026-12-26T15:00:00Z')), undefined);
      store.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
