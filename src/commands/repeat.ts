import { config } from '../config.js';
import { store } from '../db.js';
import type { Command } from '../types.js';
import { startBlackjack } from './blackjack.js';
import { isGame, playRound } from './casino.js';
import { scratch } from './scratch.js';

export const dnv: Command = {
  name: 'dnv',
  aliases: ['denovo', 'dnovo', 'repetir'],
  description: 'repete sua última jogada',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const last = store.getLastPlay(ctx.chatId, ctx.senderId);
    if (last?.game === 'raspadinha') return scratch(ctx);
    if (last?.game === 'blackjack') return startBlackjack(ctx, String(last.bet));
    if (last && isGame(last.game)) return playRound(ctx, last.game, String(last.bet), last.option);
    await ctx.reply(`Você ainda não jogou. Começa por aqui: *${config.prefix}cassino*`);
  },
};
