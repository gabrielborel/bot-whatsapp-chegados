import { levelOf, messagesFor, titleOf } from '../activity/level.js';
import { config } from '../config.js';
import { daysAgo, store, today } from '../db.js';
import { getMembers, tag } from '../members.js';
import type { Command } from '../types.js';
import { refusal, targetOf } from './fun.js';

const RANK_SIZE = 10;
const RANK_DAYS = 7;
const MAX_INACTIVE_SHOWN = 20;

const messages = (count: number) => (count === 1 ? '1 mensagem' : `${count.toLocaleString('pt-BR')} mensagens`);
const formatDay = (day: string) => day.split('-').reverse().slice(0, 2).join('/');

export const rank: Command = {
  name: 'rank',
  aliases: ['ranking', 'top', 'ativos'],
  usage: '[geral]',
  description: 'quem mais fala na semana, ou desde sempre',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    const always = ctx.args[0] === 'geral';
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const mentions: string[] = [];
    const lines = store
      .topTalkers(ctx.chatId, always ? undefined : daysAgo(RANK_DAYS - 1))
      // Quem saiu do grupo ou usou /mefora não aparece.
      .filter(({ user_id }) => find(user_id)?.hidden === false)
      .slice(0, RANK_SIZE)
      .map(({ user_id, name, messages: count }, i) => {
        const member = find(user_id)!;
        if (!name) mentions.push(member.jid);
        return `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${name || tag(member)}: ${messages(count)}`;
      });
    if (lines.length === 0) return ctx.reply('Ainda não contei nenhuma mensagem. Falem mais!');
    const footer = always ? `Desde ${formatDay(store.countingSince(ctx.chatId)!)}` : `Desde sempre: *${config.prefix}rank geral*`;
    await ctx.reply([`🗣️ *Quem mais fala${always ? '' : ` (${RANK_DAYS} dias)`}*`, '', ...lines, '', footer].join('\n'), mentions);
  },
};

export const level: Command = {
  name: 'level',
  aliases: ['nivel', 'lvl'],
  usage: '[@fulano]',
  description: 'seu nível, pelas mensagens que mandou',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const member = find(targetOf(ctx) ?? ctx.senderId);
    const problem = refusal(member);
    if (problem || !member) return ctx.reply(problem ?? 'Não achei essa pessoa no grupo.');

    const total = store.activityOf(ctx.chatId, member.id)?.total ?? 0;
    const current = levelOf(total);
    const [from, to] = [messagesFor(current), messagesFor(current + 1)];
    const filled = Math.floor(((total - from) / (to - from)) * 10);
    await ctx.reply(
      [
        `⭐ ${tag(member)} está no *nível ${current}* (${titleOf(current)})`,
        `${'🟩'.repeat(filled)}${'⬜'.repeat(10 - filled)}`,
        `${messages(total)}. Faltam ${to - total} para o nível ${current + 1}.`,
      ].join('\n'),
      [member.jid],
    );
  },
};

export const inativos: Command = {
  name: 'inativos',
  aliases: ['fantasmas'],
  usage: '[dias]',
  description: 'quem sumiu do grupo',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    const days = Number(ctx.args[0] ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 365) return ctx.reply(`Usa assim: *${config.prefix}inativos 15*`);
    const since = store.countingSince(ctx.chatId);
    const limit = daysAgo(days);
    // Antes disso, "sumiu" só quereria dizer que o bot não estava olhando.
    if (!since || since > limit) {
      return ctx.reply(`Só conto as mensagens desde ${since ? formatDay(since) : formatDay(today())}. Ainda não dá pra dizer quem sumiu há ${days} dias.`);
    }

    const seen = new Map(store.lastSeen(ctx.chatId).map((person) => [person.user_id, person]));
    const { players } = await getMembers(ctx.sock, ctx.chatId);
    const quiet = players
      .map((member) => ({ member, person: seen.get(member.id) }))
      .filter(({ person }) => !person || person.last_day <= limit)
      .sort((a, b) => (a.person?.last_day ?? '').localeCompare(b.person?.last_day ?? ''));
    if (quiet.length === 0) return ctx.reply(`Ninguém sumiu nos últimos ${days} dias. 👏`);

    const mentions: string[] = [];
    const lines = quiet.slice(0, MAX_INACTIVE_SHOWN).map(({ member, person }) => {
      if (!person?.name) mentions.push(member.jid);
      return `👻 ${person?.name || tag(member)}: ${person ? `última em ${formatDay(person.last_day)}` : 'nunca vi falar'}`;
    });
    if (quiet.length > lines.length) lines.push(`E mais ${quiet.length - lines.length}.`);
    await ctx.reply([`💤 *Sumidos há ${days} dias ou mais*`, '', ...lines].join('\n'), mentions);
  },
};
