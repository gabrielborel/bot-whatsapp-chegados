import { isJidGroup, isJidStatusBroadcast, jidNormalizedUser, toNumber, type WAMessage, type WASocket } from 'baileys';
import { findCommand } from './commands/index.js';
import { config } from './config.js';
import { createContext, getText, isRealMessage } from './context.js';
import { store, today } from './db.js';
import { isPlaying, playMessage } from './games/engine.js';
import { checkAfk } from './group/afk.js';
import { moderate } from './group/moderation.js';
import { getMembers, ownerIsBot } from './members.js';
import { simplify } from './text.js';

const MAX_AGE_MS = 30_000;
const DEFAULT_COOLDOWN_MS = 3_000;

/** senderId → quando a pessoa pode usar outro comando, e se ela já recebeu o ⏳. */
const cooldowns = new Map<string, { until: number; warned: boolean }>();

/** Conversas bloqueadas que já foram mostradas no terminal. */
const loggedChats = new Set<string>();

export async function handleMessage(sock: WASocket, msg: WAMessage): Promise<void> {
  const chatId = msg.key.remoteJid;
  if (!chatId || isJidStatusBroadcast(chatId)) return;

  if (msg.key.fromMe && !ownerIsBot(sock)) return;

  const text = getText(msg).trim();
  const isGroup = Boolean(isJidGroup(chatId));
  const allowed = config.allowedChats.has('*') || config.allowedChats.has(chatId);

  const hasPrefix = config.prefixes.has(text.charAt(0));
  const [typedName = '', ...args] = text.slice(hasPrefix ? 1 : 0).trim().toLowerCase().split(/\s+/);
  const commandName = simplify(typedName);
  const command = hasPrefix ? findCommand(commandName) : undefined;

  // Conversa normal só interessa nos grupos liberados: conta para o /rank e responde aos jogos.
  if (!command && !(isGroup && allowed && isRealMessage(msg))) return;
  const sentAt = toNumber(msg.messageTimestamp) * 1000;
  const isOld = Date.now() - sentAt > MAX_AGE_MS;

  if (!allowed && (isGroup || !command?.allowInPrivate)) {
    if (!isOld) await logBlockedChat(sock, chatId);
    return;
  }

  const ctx = createContext(sock, msg, { text, commandName, args });
  if (!ctx) return;
  ctx.senderId = await (isGroup ? toLid(sock, chatId, ctx.senderId) : privateToLid(sock, ctx.senderId));
  if (!allowed && !command?.allowInPrivate?.(ctx.senderId)) return;

  // Apagada pela moderação: não conta nem é respondida.
  if (isGroup && !isOld && (await moderate(ctx))) return;
  if (!command && !store.isHidden(chatId, ctx.senderId)) store.countMessage(chatId, ctx.senderId, ctx.senderName, today(new Date(sentAt)));
  // Ao reconectar, o WhatsApp entrega o que ficou pendente. Conta, mas não responde.
  if (isOld) return;
  if (!command) {
    await checkAfk(ctx);
    if (isPlaying(chatId) && text && !hasPrefix) await playMessage(ctx);
    return;
  }

  if (isGroup && command.name !== 'afk') store.clearAfk(chatId, ctx.senderId);

  const turn = takeTurn(ctx.senderId, command.cooldownMs ?? DEFAULT_COOLDOWN_MS);
  if (turn === 'warn') await ctx.react('⏳');
  if (turn !== 'go') return;

  if (ctx.isGroup && store.blockedCommands(chatId).includes(command.name)) return ctx.react('🚫');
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

/** No privado não há lista do grupo, mas o Baileys guarda os pares que já viu. */
async function privateToLid(sock: WASocket, senderId: string): Promise<string> {
  if (senderId.endsWith('@lid')) return senderId;
  const lid = await sock.signalRepository?.lidMapping.getLIDForPN(senderId).catch(() => null);
  return lid ? jidNormalizedUser(lid) : senderId;
}

/** `warn` sai uma vez por espera, para quem insiste não fazer o bot mandar mais mensagens. */
function takeTurn(senderId: string, cooldownMs: number): 'go' | 'warn' | 'ignore' {
  const now = Date.now();
  const current = cooldowns.get(senderId);
  if (current && current.until > now) {
    if (current.warned) return 'ignore';
    current.warned = true;
    return 'warn';
  }

  if (cooldowns.size > 1_000) {
    for (const [id, { until }] of cooldowns) if (until <= now) cooldowns.delete(id);
  }
  cooldowns.set(senderId, { until: now + cooldownMs, warned: false });
  return 'go';
}
