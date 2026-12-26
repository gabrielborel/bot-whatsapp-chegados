import { store } from '../db.js';
import { getMembers } from '../members.js';
import type { Context } from '../types.js';
import { formatDuration, MINUTE } from './time.js';

/** Para uma conversa sobre a pessoa não fazer o bot repetir o aviso. */
const NOTICE_INTERVAL_MS = 10 * MINUTE;
const lastNotice = new Map<string, number>();

/** Tira a ausência de quem voltou a falar e avisa quem chamou alguém ausente. */
export async function checkAfk(ctx: Context): Promise<void> {
  const { chatId } = ctx;
  if (store.clearAfk(chatId, ctx.senderId)) await ctx.react('👋');

  const called = [...ctx.mentioned, ...(ctx.quotedSender ? [ctx.quotedSender] : [])];
  if (called.length === 0) return;
  const away = store.afkPeople(chatId);
  if (away.size === 0) return;

  const { find } = await getMembers(ctx.sock, chatId);
  const now = Date.now();
  const lines: string[] = [];
  for (const id of new Set(called.map((jid) => find(jid)?.id ?? jid))) {
    const afk = away.get(id);
    const key = `${chatId}|${id}|${afk?.since}`;
    if (!afk || (lastNotice.get(key) ?? 0) > now - NOTICE_INTERVAL_MS) continue;
    lastNotice.set(key, now);
    lines.push(`😴 ${store.nameOf(chatId, id) ?? 'Essa pessoa'} está ausente há ${formatDuration(now - afk.since)}${afk.reason && `: ${afk.reason}`}`);
  }
  if (lines.length > 0) await ctx.reply(lines.join('\n'));
}
