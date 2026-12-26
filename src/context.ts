import { extractMessageContent, isJidGroup, isLidUser, jidNormalizedUser, type WAMessage, type WASocket } from 'baileys';
import { isBot } from './members.js';
import type { Context } from './types.js';

/** Dados de quem foi marcado e da mensagem respondida. */
function getContextInfo(msg: WAMessage) {
  const content = extractMessageContent(msg.message);
  return (content?.extendedTextMessage ?? content?.imageMessage ?? content?.videoMessage)?.contextInfo;
}

/** Texto da mensagem ou legenda da mídia. Também lê mensagens temporárias. */
export function getText(msg: WAMessage): string {
  const content = extractMessageContent(msg.message);
  return (
    content?.conversation ||
    content?.extendedTextMessage?.text ||
    content?.imageMessage?.caption ||
    content?.videoMessage?.caption ||
    ''
  );
}

export function createContext(
  sock: WASocket,
  msg: WAMessage,
  parsed: Pick<Context, 'text' | 'commandName' | 'args'>,
): Context | undefined {
  const chatId = msg.key.remoteJid;
  if (!chatId) return;

  const isGroup = Boolean(isJidGroup(chatId));
  const ids = isGroup
    ? [msg.key.participant, msg.key.participantAlt]
    : msg.key.fromMe
      ? [sock.user?.id, sock.user?.lid]
      : [chatId, msg.key.remoteJidAlt];
  // A mesma pessoa pode chegar pelo número ou pelo LID. Sem preferir um, ela teria dois saldos.
  const sender = ids.find((id) => isLidUser(id ?? undefined)) ?? ids.find(Boolean);
  if (!sender) return;

  const info = getContextInfo(msg);
  const quoted = info?.quotedMessage ? info.participant : undefined;

  return {
    ...parsed,
    sock,
    msg,
    chatId,
    senderId: jidNormalizedUser(sender),
    senderName: [...(msg.pushName ?? '').replace(/\s+/g, ' ').trim()].slice(0, 25).join(''),
    isGroup,
    mentioned: [...new Set(info?.mentionedJid ?? [])],
    quotedSender: quoted && !isBot(sock, quoted) ? quoted : undefined,
    reply: async (text, mentions) => {
      await sock.sendMessage(chatId, { text, mentions }, { quoted: msg });
    },
    react: async (emoji) => {
      await sock.sendMessage(chatId, { react: { text: emoji, key: msg.key } });
    },
    poll: async (question, options) => {
      await sock.sendMessage(chatId, { poll: { name: question, values: options, selectableCount: 1 } });
    },
  };
}
