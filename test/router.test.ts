import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WAMessage, WASocket } from 'baileys';

process.env.PREFIX = '!';
process.env.DATABASE_PATH = ':memory:';
process.env.OWNER_NUMBER = '5511999998888';
process.env.ALLOWED_CHATS = '123@g.us, 5511@s.whatsapp.net';
const { handleMessage } = await import('../src/router.js');
const { config } = await import('../src/config.js');

const GROUP = '123@g.us';
let nextUser = 0;

function setup(botId = '5511777776666:3@s.whatsapp.net') {
  const sent: { to: string; text: string; quoted: unknown }[] = [];
  const sock = {
    user: { id: botId },
    sendMessage: async (to: string, content: { text?: string; react?: { text: string } }, options?: { quoted: unknown }) => {
      sent.push({ to, text: content.text ?? content.react!.text, quoted: options?.quoted });
    },
  } as unknown as WASocket;
  return { sock, sent };
}

function message(text: string, extra: { key?: object; message?: object; ageSeconds?: number } = {}): WAMessage {
  return {
    key: { remoteJid: GROUP, participant: `${++nextUser}@lid`, id: 'x', ...extra.key },
    message: extra.message ?? { conversation: text },
    messageTimestamp: Math.floor(Date.now() / 1000) - (extra.ageSeconds ?? 0),
  } as WAMessage;
}

test('!ping responde no grupo citando a mensagem', async () => {
  const { sock, sent } = setup();
  const msg = message('!ping');
  await handleMessage(sock, msg);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.to, GROUP);
  assert.match(sent[0]!.text, /^pong 🏓 \(\d+ms\)$/);
  assert.equal(sent[0]!.quoted, msg);
});

test('responde no privado', async () => {
  const { sock, sent } = setup();
  await handleMessage(sock, message('!ping', { key: { remoteJid: '5511@s.whatsapp.net', participant: undefined } }));
  assert.equal(sent[0]?.to, '5511@s.whatsapp.net');
});

test('menu, aliases e maiúsculas', async () => {
  const { sock, sent } = setup();
  for (const text of ['!menu', '!help', '! AJUDA']) await handleMessage(sock, message(text));
  assert.equal(sent.length, 3);
  assert.match(sent[0]!.text, /Zoeira[^]*!perfil[^]*Cassino[^]*!slot[^]*Geral[^]*!ping/);
});

test('lê mensagem temporária e legenda de foto', async () => {
  const { sock, sent } = setup();
  await handleMessage(sock, message('', { message: { ephemeralMessage: { message: { extendedTextMessage: { text: '!ping' } } } } }));
  await handleMessage(sock, message('', { message: { imageMessage: { caption: '!ping' } } }));
  assert.equal(sent.length, 2);
});

test('fica em silêncio quando não é com ele', async () => {
  const { sock, sent } = setup();
  await handleMessage(sock, message('oi'));
  await handleMessage(sock, message('!'));
  await handleMessage(sock, message('!xyz'));
  await handleMessage(sock, message('!ping', { ageSeconds: 60 }));
  await handleMessage(sock, message('!ping', { key: { remoteJid: 'status@broadcast' } }));
  await handleMessage(sock, message('!ping', { key: { fromMe: true } }));
  await handleMessage(sock, message('', { message: { reactionMessage: { text: '!ping' } } }));
  assert.equal(sent.length, 0);
});

test('trava: conversa fora da lista não recebe resposta e o ID aparece uma vez', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const { sock, sent } = setup();
  Object.assign(sock, { groupMetadata: async () => ({ subject: 'Família' }) });
  await handleMessage(sock, message('!ping', { key: { remoteJid: '999@g.us' } }));
  await handleMessage(sock, message('!ping', { key: { remoteJid: '999@g.us' } }));
  await handleMessage(sock, message('!ping', { key: { remoteJid: '5522@s.whatsapp.net', participant: undefined } }));
  assert.equal(sent.length, 0);
  const output = log.mock.calls.map((call) => String(call.arguments[0])).join('\n');
  assert.equal(output.match(/Família/g)?.length, 1);
  assert.match(output, /ALLOWED_CHATS=123@g\.us,5511@s\.whatsapp\.net,999@g\.us/);
});

test('trava: lista vazia bloqueia tudo e * libera tudo', async (t) => {
  t.mock.method(console, 'log', () => {});
  const saved = [...config.allowedChats];
  t.after(() => {
    config.allowedChats.clear();
    for (const id of saved) config.allowedChats.add(id);
  });
  const { sock, sent } = setup();
  Object.assign(sock, { groupMetadata: async () => { throw new Error('offline'); } });
  config.allowedChats.clear();
  await handleMessage(sock, message('!ping'));
  assert.equal(sent.length, 0);
  config.allowedChats.add('*');
  await handleMessage(sock, message('!ping', { key: { remoteJid: '777@g.us' } }));
  assert.equal(sent.length, 1);
});

test('cooldown vale por usuário e avisa com ⏳ uma vez só', async () => {
  const { sock, sent } = setup();
  const ana = { participant: 'ana@lid' };
  for (let i = 0; i < 4; i++) await handleMessage(sock, message('!ping', { key: ana }));
  assert.deepEqual(sent.map(({ text }) => text.slice(0, 4)), ['pong', '⏳']);
  await handleMessage(sock, message('!ping', { key: { participant: 'bia@lid' } }));
  assert.equal(sent.length, 3);
});

test('aceita o próprio número se ele for o do dono, com ou sem o nono dígito', async () => {
  const { sock, sent } = setup('551199998888:3@s.whatsapp.net');
  await handleMessage(sock, message('!ping', { key: { fromMe: true } }));
  assert.equal(sent.length, 1);
});
