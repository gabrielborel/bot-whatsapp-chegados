import { extractMessageContent, isJidGroup, jidNormalizedUser, type WAMessage, type WASocket } from 'baileys';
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
  const sender = isGroup ? msg.key.participant : msg.key.fromMe ? sock.user?.id : chatId;
  if (!sender) return;

  return {
    ...parsed,
    sock,
    msg,
    chatId,
    senderId: jidNormalizedUser(sender),
    isGroup,
    reply: async (text) => {
      await sock.sendMessage(chatId, { text }, { quoted: msg });
    },
  };
}
