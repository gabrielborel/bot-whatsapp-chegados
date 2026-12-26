import { isJidGroup, isJidStatusBroadcast, toNumber, type WAMessage, type WASocket } from 'baileys';
import { findCommand } from './commands/index.js';
import { config } from './config.js';
import { createContext, getText } from './context.js';
import { store } from './db.js';
import { getMembers, ownerIsBot } from './members.js';

const MAX_AGE_MS = 30_000;
const DEFAULT_COOLDOWN_MS = 3_000;

/** senderId → momento em que a pessoa pode usar outro comando. */
const blockedUntil = new Map<string, number>();

/** Conversas bloqueadas que já foram mostradas no terminal. */
const loggedChats = new Set<string>();

export async function handleMessage(sock: WASocket, msg: WAMessage): Promise<void> {
  const text = getText(msg).trim();
  if (!config.prefixes.has(text.charAt(0))) return;

  const chatId = msg.key.remoteJid;
  if (!chatId || isJidStatusBroadcast(chatId)) return;
  if (msg.key.fromMe && !ownerIsBot(sock)) return;
  // Ao reconectar, o WhatsApp entrega o que ficou pendente. Não responde a isso.
  if (Date.now() - toNumber(msg.messageTimestamp) * 1000 > MAX_AGE_MS) return;

  const [typedName = '', ...args] = text.slice(1).trim().toLowerCase().split(/\s+/);
  const commandName = withoutAccents(typedName);
  const command = findCommand(commandName);
  if (!command) return;

  if (!config.allowedChats.has('*') && !config.allowedChats.has(chatId)) {
    await logBlockedChat(sock, chatId);
    return;
  }

  const ctx = createContext(sock, msg, { text, commandName, args });
  if (!ctx) return;
  if (ctx.isGroup) ctx.senderId = await toLid(sock, chatId, ctx.senderId);
  if (!takeTurn(ctx.senderId, command.cooldownMs ?? DEFAULT_COOLDOWN_MS)) return;

  if (command.groupOnly && !ctx.isGroup) {
    await ctx.reply('Esse comando só funciona em grupo.');
    return;
  }
  if (command.category === 'zoeira' && ctx.isGroup && !store.jokesEnabled(chatId)) {
    await ctx.reply('😇 A zoeira está desligada neste grupo.');
    return;
  }
  await command.run(ctx);
}

/** Mostra o ID uma vez, para dar para copiar para o .env. Não responde na conversa. */
async function logBlockedChat(sock: WASocket, chatId: string): Promise<void> {
  if (loggedChats.has(chatId)) return;
  loggedChats.add(chatId);

  let label = 'uma conversa privada';
  if (isJidGroup(chatId)) {
    const name = await sock.groupMetadata(chatId).then((group) => group.subject, () => 'sem nome');
    label = `o grupo "${name}"`;
  }
  console.log(`🔒 Ignorei um comando: ${label} não está liberado. Para liberar, ponha no .env e reinicie:`);
  console.log(`   ALLOWED_CHATS=${[...config.allowedChats, chatId].join(',')}`);
}

/** Quando a mensagem só traz o número, procura o LID da pessoa no grupo, para ela não ter dois saldos. */
async function toLid(sock: WASocket, chatId: string, senderId: string): Promise<string> {
  if (senderId.endsWith('@lid')) return senderId;
  const members = await getMembers(sock, chatId).catch(() => undefined);
  return members?.find(senderId)?.id ?? senderId;
}

const withoutAccents = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '');

function takeTurn(senderId: string, cooldownMs: number): boolean {
  const now = Date.now();
  if ((blockedUntil.get(senderId) ?? 0) > now) return false;

  if (blockedUntil.size > 1_000) {
    for (const [id, until] of blockedUntil) if (until <= now) blockedUntil.delete(id);
  }
  blockedUntil.set(senderId, now + cooldownMs);
  return true;
}
