import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { GroupParticipant, WAMessage, WASocket } from 'baileys';

process.env.PREFIX = '/!';
process.env.ALLOWED_CHATS = '*';
process.env.DATABASE_PATH = ':memory:';
const { rng } = await import('../src/casino.js');
const { handleMessage } = await import('../src/router.js');

export const PEOPLE: GroupParticipant[] = [
  { id: '1@lid', phoneNumber: '5511@s.whatsapp.net', admin: 'admin' },
  { id: '2@lid', phoneNumber: '5522@s.whatsapp.net' },
  { id: '3@lid', phoneNumber: '5533@s.whatsapp.net' },
  { id: '4@lid', phoneNumber: '5544@s.whatsapp.net' },
  { id: '9@lid', phoneNumber: '5599@s.whatsapp.net' },
];
export const BOT = '9@lid';

interface Content {
  text?: string;
  caption?: string;
  react?: { text: string };
  poll?: { name: string; values: string[] };
  sticker?: Buffer;
  image?: Buffer;
  delete?: object;
  mentions?: string[];
}

let nextGroup = 0;

export function setup(t: TestContext, participants = PEOPLE) {
  // Um ano por teste: o cooldown é compartilhado, então o relógio não pode voltar.
  const year = 2030 + ++nextGroup;
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(`${year}-12-26T15:00:00Z`) });
  const chat = `${nextGroup}@g.us`;
  const sent: { text: string; mentions: string[]; content: Content }[] = [];
  let fetches = 0;
  const sock = {
    user: { id: '5599:3@s.whatsapp.net', lid: '9:3@lid' },
    groupMetadata: async () => {
      fetches++;
      return { id: chat, subject: 'Teste', participants };
    },
    sendMessage: async (_: string, content: Content) => {
      sent.push({ text: content.text ?? content.react?.text ?? (content.poll ? [content.poll.name, ...content.poll.values].join('\n') : (content.caption ?? '')), mentions: content.mentions ?? [], content });
    },
  } as unknown as WASocket;

  async function say(text: string, options: { from?: object; contextInfo?: object; message?: object } = {}) {
    t.mock.timers.setTime(Date.now() + 5_000);
    const before = sent.length;
    await handleMessage(sock, {
      key: { remoteJid: chat, participant: '1@lid', id: 'x', ...options.from },
      message: options.message ?? { extendedTextMessage: { text, contextInfo: options.contextInfo } },
      pushName: 'Ana',
      messageTimestamp: Math.floor(Date.now() / 1000),
    } as WAMessage);
    assert.equal(sent.length, before + 1, `${text} deveria ter uma resposta`);
    const reply = sent[before]!;
    for (const jid of reply.mentions) assert.ok(reply.text.includes(`@${jid.split('@')[0]}`), 'toda menção aparece no texto');
    return reply;
  }
  const tagging = (text: string, ...jids: string[]) => say(text, { contextInfo: { mentionedJid: jids } });
  /** Os próximos sorteios devolvem estes valores, na ordem. */
  let queue: number[] | undefined;
  const draw = (...values: number[]) => {
    // Um mock só por teste: empilhar vários faria o último vazar para o teste seguinte.
    if (!queue) t.mock.method(rng, 'int', () => queue!.shift() ?? assert.fail('sorteio a mais'));
    queue = values;
  };
  const wait = (ms: number) => t.mock.timers.tick(ms);
  /** Mensagem solta, como numa conversa. Devolve tudo que o bot mandou em resposta. */
  async function chatter(text: string, person = 1): Promise<string[]> {
    const before = sent.length;
    await handleMessage(sock, {
      key: { remoteJid: chat, participant: `${person}@lid`, id: 'x' },
      message: { conversation: text },
      pushName: `Pessoa ${person}`,
      messageTimestamp: Math.floor(Date.now() / 1000),
    } as WAMessage);
    return sent.slice(before).map((message) => message.text);
  }
  return { say, tagging, chatter, sent, draw, wait, chat, sock, fetches: () => fetches, setTime: (value: string) => t.mock.timers.setTime(new Date(`${year}-${value}Z`).getTime()) };
}
