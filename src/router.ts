import { isJidStatusBroadcast, jidDecode, toNumber, type WAMessage, type WASocket } from 'baileys';
import { findCommand } from './commands/index.js';
import { config } from './config.js';
import { createContext, getText } from './context.js';

const MAX_AGE_MS = 30_000;
const DEFAULT_COOLDOWN_MS = 3_000;

/** senderId → momento em que a pessoa pode usar outro comando. */
const blockedUntil = new Map<string, number>();

export async function handleMessage(sock: WASocket, msg: WAMessage): Promise<void> {
  const text = getText(msg).trim();
  if (!text.startsWith(config.prefix)) return;

  const chatId = msg.key.remoteJid;
  if (!chatId || isJidStatusBroadcast(chatId)) return;
  if (msg.key.fromMe && !ownerIsBot(sock)) return;
  // Ao reconectar, o WhatsApp entrega o que ficou pendente. Não responde a isso.
  if (Date.now() - toNumber(msg.messageTimestamp) * 1000 > MAX_AGE_MS) return;

  const [commandName, ...args] = text.slice(config.prefix.length).trim().toLowerCase().split(/\s+/);
  const command = commandName ? findCommand(commandName) : undefined;
  if (!commandName || !command) return;

  const ctx = createContext(sock, msg, { text, commandName, args });
  if (!ctx || !takeTurn(ctx.senderId, command.cooldownMs ?? DEFAULT_COOLDOWN_MS)) return;

  if (command.groupOnly && !ctx.isGroup) {
    await ctx.reply('Esse comando só funciona em grupo.');
    return;
  }
  await command.run(ctx);
}

function takeTurn(senderId: string, cooldownMs: number): boolean {
  const now = Date.now();
  if ((blockedUntil.get(senderId) ?? 0) > now) return false;

  if (blockedUntil.size > 1_000) {
    for (const [id, until] of blockedUntil) if (until <= now) blockedUntil.delete(id);
  }
  blockedUntil.set(senderId, now + cooldownMs);
  return true;
}

function ownerIsBot(sock: WASocket): boolean {
  const botNumber = jidDecode(sock.user?.id)?.user;
  return Boolean(botNumber && config.ownerNumber) && withoutNinthDigit(botNumber!) === withoutNinthDigit(config.ownerNumber);
}

/** Muitos celulares brasileiros aparecem no WhatsApp sem o 9 na frente. */
function withoutNinthDigit(phone: string): string {
  return phone.replace(/^(55\d{2})9(\d{8})$/, '$1$2');
}
