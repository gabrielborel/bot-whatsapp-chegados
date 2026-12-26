import { extractMessageContent, isJidGroup, isLidUser, jidNormalizedUser, type WAMessage, type WASocket } from 'baileys';
import type { Context } from './types.js';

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

  return {
    ...parsed,
    sock,
    msg,
    chatId,
    senderId: jidNormalizedUser(sender),
    senderName: [...(msg.pushName ?? '').replace(/\s+/g, ' ').trim()].slice(0, 25).join(''),
    isGroup,
    reply: async (text) => {
      await sock.sendMessage(chatId, { text }, { quoted: msg });
    },
  };
}
