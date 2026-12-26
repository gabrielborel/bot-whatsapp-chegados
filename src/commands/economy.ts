import { coins } from '../casino.js';
import { DAILY_REWARD, store } from '../db.js';
import type { Command } from '../types.js';

export const daily: Command = {
  name: 'daily',
  description: `pega ${coins(DAILY_REWARD)} por dia`,
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const balance = store.claimDaily(ctx.chatId, ctx.senderId);
    await ctx.reply(
      balance === undefined
        ? '⏳ Você já pegou o de hoje. Volta depois da meia-noite.'
        : `💰 Caiu ${coins(DAILY_REWARD)} na conta!\nSaldo: *${coins(balance)}*`,
    );
  },
};

export const saldo: Command = {
  name: 'saldo',
  description: 'vê quanto você tem',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    await ctx.reply(`👛 Seu saldo: *${coins(balance)}*`);
  },
};

export const ricos: Command = {
  name: 'ricos',
  description: 'top 10 do grupo',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const lines = store
      .topUsers(ctx.chatId)
      .map((user, i) => `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${user.name || 'Sem nome'}: ${coins(user.balance)}`);
    await ctx.reply(['🤑 *Os mais ricos do grupo*', '', ...lines].join('\n'));
  },
};
