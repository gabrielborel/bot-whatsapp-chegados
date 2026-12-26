import type { WASocket } from 'baileys';
import { config } from '../config.js';
import { store } from '../db.js';
import { isPlaying } from '../games/engine.js';
import { getMembers, tag, type Member } from '../members.js';
import type { Context } from '../types.js';
import { MINUTE } from './time.js';

export const MAX_WARNINGS = 3;
/** Mais que isso no intervalo é flood. */
export const FLOOD_MESSAGES = 8;
const FLOOD_WINDOW_MS = 10_000;
export const FLOOD_MUTE_MS = 2 * MINUTE;

const INVITE = /chat\.whatsapp\.com\/\S|whatsapp\.com\/channel\/\S/i;
/** Sem `https`, só o que é claramente endereço: "falei.com ele" e "ok.me liga" são erro de digitação. */
const LINK =
  /https?:\/\/\S|\bwww\.\S|[\w-]\.(?:com|net|org|gov|edu)\.br\b|[\w-]\.(?:com|net|org|xyz|gg)(?:\/|\s*$)|[\w-]\.(?:io|me|app|tv|link|site|online|shop|info|ly|to)\/\S/i;

export type LinkMode = 'todos' | 'convites';
export const hasLink = (text: string, mode: LinkMode): boolean => INVITE.test(text) || (mode === 'todos' && LINK.test(text));

/** Horário das últimas mensagens de cada pessoa. */
const recent = new Map<string, number[]>();

function countRecent(ctx: Context): number {
  const now = Date.now();
  if (recent.size > 1_000) for (const [key, times] of recent) if (times.at(-1)! < now - FLOOD_WINDOW_MS) recent.delete(key);
  const key = `${ctx.chatId}|${ctx.senderId}`;
  const times = [...(recent.get(key) ?? []).filter((time) => time > now - FLOOD_WINDOW_MS), now];
  recent.set(key, times);
  return times.length;
}

/** Olha cada mensagem do grupo. `true` se ela foi apagada. */
export async function moderate(ctx: Context): Promise<boolean> {
  const { chatId, senderId } = ctx;
  const muted = store.isMuted(chatId, senderId);
  const linkMode = store.setting(chatId, 'antilink') as LinkMode | undefined;
  const link = linkMode !== undefined && hasLink(ctx.text, linkMode);
  // Na forca, mandar várias letras seguidas é jogar.
  const flood = store.setting(chatId, 'antiflood') !== undefined && !isPlaying(chatId) && countRecent(ctx) > FLOOD_MESSAGES;
  if (!muted && !link && !flood) return false;

  const { find, bot } = await getMembers(ctx.sock, chatId);
  const member = find(senderId);
  // Sem ser admin, o bot não consegue apagar.
  if (!member || member.isAdmin || !bot?.isAdmin) return false;

  await ctx.sock.sendMessage(chatId, { delete: ctx.msg.key });
  if (muted) return true;
  if (link) {
    await warn(ctx, member, 'mandou link');
  } else if (!store.isMuted(chatId, senderId)) {
    store.mute(chatId, senderId, Date.now() + FLOOD_MUTE_MS);
    await say(ctx, `🌊 Calma, ${tag(member)}! Você ficou 2 minutos sem falar por flood.`, [member.jid]);
  }
  return true;
}

/** Sem citar a mensagem, que acabou de ser apagada. */
const say = (ctx: Context, text: string, mentions: string[]) => ctx.sock.sendMessage(ctx.chatId, { text, mentions });

/** Dá uma advertência. Na terceira, remove a pessoa. */
export async function warn(ctx: Context, member: Member, reason: string): Promise<void> {
  const count = store.addWarning(ctx.chatId, member.id);
  const text = `⚠️ ${tag(member)}: ${reason ? `${reason}. ` : ''}Advertência *${count} de ${MAX_WARNINGS}*.`;
  if (count < MAX_WARNINGS) return void (await say(ctx, text, [member.jid]));

  const removed = await removeMember(ctx.sock, ctx.chatId, member);
  if (removed) store.clearWarnings(ctx.chatId, member.id);
  await say(ctx, `${text}\n${removed ? '🚪 Foi removido do grupo.' : 'Não consegui remover. Eu sou admin?'}`, [member.jid]);
}

export async function removeMember(sock: WASocket, chatId: string, member: Member): Promise<boolean> {
  const results = await sock.groupParticipantsUpdate(chatId, [member.jid], 'remove').catch(() => []);
  return results.some(({ status }) => status === '200');
}

export const DEFAULT_WELCOME = '👋 Fala, {nome}! Chegou no *{grupo}*. Manda *{prefixo}menu* pra ver o que eu faço.';

/** Mensagem para quem acabou de entrar. */
export async function welcome(sock: WASocket, chatId: string, ids: string[]): Promise<void> {
  const template = store.setting(chatId, 'welcome');
  if (!template || !(config.allowedChats.has('*') || config.allowedChats.has(chatId))) return;

  const { find, subject } = await getMembers(sock, chatId);
  const people = ids.map(find).filter((member) => member !== undefined && !member.isBot) as Member[];
  if (people.length === 0) return;
  const values: Record<string, string> = { nome: people.map(tag).join(', '), grupo: subject, prefixo: config.prefix };
  const text = template.replace(/\{(nome|grupo|prefixo)\}/g, (_, key: string) => values[key]!);
  await sock.sendMessage(chatId, { text, mentions: people.map(({ jid }) => jid) });
}
