import { coins, flipCoin, flyAviator, formatMultiplier, parseBet, parseTarget, spinSlot, type Side } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import type { Command, Context } from '../types.js';

/** Confere a aposta, joga, acerta o saldo e responde. `play` devolve o texto e o prêmio. */
async function playRound(ctx: Context, input: string, play: (bet: number) => { text: string; payout: number }) {
  const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
  const parsed = parseBet(input, balance);
  if ('error' in parsed) return ctx.reply(parsed.error);

  const { bet } = parsed;
  const { text, payout } = play(bet);
  const newBalance = store.settleBet(ctx.chatId, ctx.senderId, bet, payout);

  const profit = payout - bet;
  const result =
    profit > 0 ? `✅ Ganhou ${coins(profit)}` : profit < 0 ? `❌ Perdeu ${coins(-profit)}` : '😐 Recuperou a aposta';
  await ctx.reply(`${text}\n\n${result}\nSaldo: *${coins(newBalance)}*`);
}

const example = (text: string) => `Usa assim: *${config.prefix}${text}*`;

export const moeda: Command = {
  name: 'moeda',
  usage: '<valor> <cara|coroa>',
  description: 'cara ou coroa, paga 2x',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const [value, side] = ctx.args;
    if (!value || !isSide(side)) return ctx.reply(example('moeda 100 cara'));

    await playRound(ctx, value, (bet) => {
      const result = flipCoin();
      return { text: `🪙 Deu *${result}*!`, payout: result === side ? bet * 2 : 0 };
    });
  },
};

const isSide = (value: string | undefined): value is Side => value === 'cara' || value === 'coroa';

export const slot: Command = {
  name: 'slot',
  usage: '<valor>',
  description: 'caça-níquel, paga até 40x',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const [value] = ctx.args;
    if (!value) return ctx.reply(example('slot 100'));

    await playRound(ctx, value, (bet) => {
      const { reels, multiplier } = spinSlot();
      const jackpot = multiplier > 1 ? `\n🎉 *${multiplier}x!*` : '';
      return { text: `🎰 [ ${reels.join(' | ')} ]${jackpot}`, payout: bet * multiplier };
    });
  },
};

export const aviator: Command = {
  name: 'aviator',
  usage: '<valor> <multiplicador>',
  description: 'saca antes do avião cair',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const [value, targetInput] = ctx.args;
    if (!value || !targetInput) return ctx.reply(example('aviator 100 2.5'));

    const target = parseTarget(targetInput);
    if (target === undefined) return ctx.reply('O multiplicador vai de 1.01 a 100, com até duas casas. Ex.: 2.5');

    await playRound(ctx, value, (bet) => {
      const crash = flyAviator();
      const won = crash >= target;
      const text = won
        ? `✈️ Sacou em *${formatMultiplier(target)}*! O avião foi até ${formatMultiplier(crash)}.`
        : `💥 O avião caiu em *${formatMultiplier(crash)}*, antes dos ${formatMultiplier(target)}.`;
      return { text, payout: won ? Math.floor((bet * target) / 100) : 0 };
    });
  },
};
