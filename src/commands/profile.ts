import { coins } from '../casino.js';
import { store, today } from '../db.js';
import { getMembers, tag } from '../members.js';
import { fixedRandom, meters, scoreOf, toPercent } from '../meters.js';
import type { Command } from '../types.js';
import { targetOf } from './fun.js';
import { spouseOf, togetherFor } from './marriage.js';

const METERS_SHOWN = 6;

export const perfil: Command = {
  name: 'perfil',
  aliases: ['profile'],
  usage: '[@fulano]',
  description: 'moedas, jogos e as porcentagens do dia',
  category: 'zoeira',
  groupOnly: true,
  async run(ctx) {
    const member = (await getMembers(ctx.sock, ctx.chatId)).find(targetOf(ctx) ?? ctx.senderId);
    if (!member) return ctx.reply('Não achei essa pessoa no grupo.');
    if (member.isBot) return ctx.reply('Eu sou só o bot, minha vida é um livro aberto no GitHub 🤖');

    if (member.id === ctx.senderId) store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const stats = store.getStats(ctx.chatId, member.id);
    const lines = [`👤 *Perfil de* ${tag(member)}`, ''];

    if (stats) {
      lines.push(`💰 ${coins(stats.balance)} (${stats.position}º mais rico)`);
      if (stats.games > 0) {
        lines.push(`🎰 ${stats.games} jogadas, ganhou ${Math.round((stats.wins / stats.games) * 100)}%`);
        if (stats.best_win > 0) lines.push(`🏆 Maior lucro: ${coins(stats.best_win)}`);
      } else {
        lines.push('🎰 Ainda não apostou');
      }
    } else {
      lines.push('💤 Ainda não usou o bot');
    }

    const marriage = store.marriageOf(ctx.chatId, member.id);
    if (marriage) lines.push(`💍 Casamento com ${spouseOf(marriage, member.id).name || 'alguém do grupo'}, ${togetherFor(marriage)}`);

    if (!member.hidden) {
      const day = today();
      // Seis medidores por dia, os mesmos o dia todo para a mesma pessoa.
      const chosen = meters
        .map((meter) => ({ meter, order: fixedRandom(ctx.chatId, member.id, 'perfil', meter.name, day) }))
        .sort((a, b) => a.order - b.order)
        .slice(0, METERS_SHOWN);
      lines.push('', '📏 *Hoje:*');
      for (const { meter } of chosen) {
        lines.push(`${meter.emoji} ${toPercent(scoreOf(ctx.chatId, member.id, meter.name, day))}% ${meter.label.toLowerCase()}`);
      }
    }

    await ctx.reply(lines.join('\n'), [member.jid]);
  },
};
