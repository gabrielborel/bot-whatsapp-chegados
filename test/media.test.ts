import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test, type TestContext } from 'node:test';
import { generateWAMessageContent, type AnyMessageContent, type proto } from 'baileys';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { setup } from './helpers.js';

const { findEmojis } = await import('../src/media/draw.js');
const { store } = await import('../src/db.js');

let photo: Buffer;
let video: Buffer;
before(async () => {
  photo = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#c03' } }).jpeg().toBuffer();
  const folder = mkdtempSync(join(tmpdir(), 'bot-test-'));
  const file = join(folder, 'v.mp4');
  execFileSync(ffmpeg as unknown as string, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=15:duration=1', '-pix_fmt', 'yuv420p', file]);
  video = readFileSync(file);
  rmSync(folder, { recursive: true });
});

/** Criptografa como o WhatsApp e serve o arquivo por um `fetch` falso, para o bot baixar de verdade. */
async function uploaded(t: TestContext, content: AnyMessageContent): Promise<proto.IMessage> {
  let file: Buffer = Buffer.alloc(0);
  const message = await generateWAMessageContent(content, {
    upload: async (path) => {
      file = readFileSync(path);
      return { mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' };
    },
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(file)));
  return JSON.parse(JSON.stringify(message), (_, value) => (value?.type === 'Buffer' ? Buffer.from(value.data) : value)) as proto.IMessage;
}
const info = async (file: Buffer | undefined) => sharp(file!, { pages: -1 }).metadata();

test('/s na legenda de uma foto', async (t) => {
  const { say } = setup(t);
  const message = await uploaded(t, { image: photo, caption: '/s' });
  const { content } = await say('/s', { message });
  const { format, width, height, hasAlpha } = await info(content.sticker);
  assert.deepEqual({ format, width, height, hasAlpha }, { format: 'webp', width: 512, height: 512, hasAlpha: true });
});

test('/s respondendo um vídeo, e /toimg na figurinha', async (t) => {
  const { say } = setup(t);
  const quotedMessage = await uploaded(t, { video });
  const { content } = await say('/s', { contextInfo: { quotedMessage, stanzaId: 'a', participant: '2@lid' } });
  const { format, pages, width } = await info(content.sticker);
  assert.equal(format, 'webp');
  assert.equal(width, 512);
  assert.ok(pages! >= 10 && content.sticker!.length <= 500_000);

  const sticker = await uploaded(t, { sticker: content.sticker! });
  const image = (await say('/toimg', { contextInfo: { quotedMessage: sticker, participant: '2@lid' } })).content.image;
  assert.equal((await info(image)).format, 'png');
});

test('/s: sem mídia, visualização única, arquivo quebrado e grande demais', async (t) => {
  const { say } = setup(t);
  t.mock.method(console, 'error', () => {});
  assert.match((await say('/s')).text, /Manda uma foto/);
  assert.match((await say('/toimg')).text, /Responde uma figurinha/);

  const message = await uploaded(t, { image: photo });
  const quote = (quotedMessage: object) => ({ contextInfo: { quotedMessage, participant: '2@lid' } });
  assert.match((await say('/s', quote({ viewOnceMessageV2: { message } }))).text, /visualização única/);
  assert.match((await say('/s', quote({ imageMessage: { ...message.imageMessage, viewOnce: true } }))).text, /visualização única/);
  assert.match((await say('/craque', quote({ viewOnceMessageV2: { message } }))).text, /visualização única/);
  assert.match((await say('/s', quote({ imageMessage: { ...message.imageMessage, fileLength: 30_000_000 } }))).text, /grande demais/);
  const broken = await uploaded(t, { image: Buffer.from('isto não é uma foto'), jpegThumbnail: '' } as AnyMessageContent);
  assert.match((await say('/s', quote(broken))).text, /Não consegui/);
});

test('/ttp e /emojimix', async (t) => {
  const { say } = setup(t);
  assert.equal((await info((await say('/ttp Olá, João!')).content.sticker)).width, 512);
  assert.match((await say('/ttp')).text, /Usa assim/);
  assert.match((await say('/ttp 😎')).text, /emojimix/);
  assert.match((await say(`/ttp ${'a'.repeat(121)}`)).text, /Muito texto/);
  // Sinais de XML no texto não podem quebrar o desenho.
  assert.ok((await say('/ttp <b>&"\'</b>')).content.sticker);

  assert.deepEqual(findEmojis('/mix 👨‍👩‍👧 🇧🇷❤️ 1'), ['👨‍👩‍👧', '🇧🇷', '❤️']);
  for (const pair of ['😎🍕', '🍕😎', '😎 😭', '🐸❤️', '🇧🇷👨‍👩‍👧', '👍🏽🔥']) assert.ok((await say(`/emojimix ${pair}`)).content.sticker, pair);
  assert.match((await say('/emojimix 😎')).text, /dois emojis/);
});

test('/craque e /capa: foto de perfil, foto enviada e quem não quer participar', async (t) => {
  const { say, tagging, sock, chatter } = setup(t);
  Object.assign(sock, { profilePictureUrl: async () => assert.fail('item-not-found') });
  assert.match((await say('/craque')).text, /Não consegui ver a foto de perfil/);
  await chatter('oi', 2);
  Object.assign(sock, { profilePictureUrl: async () => 'https://pps.whatsapp.net/x' });
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(photo)));
  const card = await tagging('/craque @2', '2@lid');
  assert.deepEqual(card.mentions, ['2@lid']);
  assert.equal((await info(card.content.image)).format, 'png');
  assert.equal((await say('/craque')).text, (await say('/craque')).text, 'a nota é fixa no dia');
  assert.equal((await info((await say('/capa')).content.image)).format, 'jpeg');

  const message = await uploaded(t, { image: photo, caption: '/capa' });
  assert.match((await say('/capa', { message })).text, /@1 saiu na capa/);
  await say('/mefora', { from: { participant: '2@lid' } });
  assert.match((await tagging('/craque @2', '2@lid')).text, /pediu pra ficar fora/);
});

test('/rank, /level e a contagem', async (t) => {
  const { say, chatter, wait, chat, tagging } = setup(t);
  assert.match((await say('/rank')).text, /Ainda não contei/);
  for (let i = 0; i < 12; i++) assert.deepEqual(await chatter('oi', 2), []);
  await chatter('oi', 3);
  await chatter('/naoexiste', 3);
  assert.match((await say('/rank')).text, /🥇 Pessoa 2: 12 mensagens\n🥈 Pessoa 3: 2 mensagens/);
  assert.equal(store.activityOf(chat, '1@lid'), undefined, 'comando não conta');
  assert.match((await tagging('/level @2', '2@lid')).text, /nível 1\* \(Leitor de tela\)\n🟩⬜+\n12 mensagens. Faltam 18 para o nível 2/);
  assert.match((await say('/level')).text, /nível 0/);

  wait(8 * 24 * 60 * 60_000);
  await chatter('voltei', 3);
  assert.match((await say('/rank')).text, /🥇 Pessoa 3: 1 mensagem\n\n/);
  assert.match((await say('/rank geral')).text, /🥇 Pessoa 2: 12[^]*🥈 Pessoa 3: 3[^]*Desde 26\/12/);
  const quiet = await say('/inativos');
  assert.match(quiet.text, /Pessoa 2: última em 26\/12/);
  assert.doesNotMatch(quiet.text, /Pessoa 3/);
  assert.deepEqual(quiet.mentions, ['1@lid', '4@lid'], 'só marca quem o bot nunca viu falar');
  assert.match((await say('/inativos 30')).text, /Só conto as mensagens desde 26\/12/);

  await say('/mefora', { from: { participant: '3@lid' } });
  await chatter('oi', 3);
  assert.equal(store.activityOf(chat, '3@lid')!.total, 3, 'quem saiu não é contado');
  assert.doesNotMatch((await say('/rank geral')).text, /Pessoa 3/);
});

test('contagem: só mensagem de verdade', async (t) => {
  const { sock, chat } = setup(t);
  const { handleMessage } = await import('../src/router.js');
  const send = (message: object) =>
    handleMessage(sock, { key: { remoteJid: chat, participant: '2@lid', id: 'x' }, message, messageTimestamp: Date.now() / 1000 } as never);
  for (const message of [{ reactionMessage: {} }, { protocolMessage: {} }, { pollUpdateMessage: {} }, { senderKeyDistributionMessage: {} }]) await send(message);
  assert.equal(store.activityOf(chat, '2@lid'), undefined);
  for (const message of [{ stickerMessage: {} }, { audioMessage: {} }, { ephemeralMessage: { message: { conversation: 'oi' } } }]) await send(message);
  assert.equal(store.activityOf(chat, '2@lid')!.total, 3);
});
