import { coins, DEFAULT_BET, rng } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import { shuffle } from '../games/engine.js';
import type { Command, Context } from '../types.js';

export const SCRATCH_PRICE = 50;
/** Chances em mil. O resto (600) não ganha nada. Retorno médio: 96%. */
export const SCRATCH_PRIZES = [
  { symbol: '🍀', prize: 50, chance: 220 },
  { symbol: '🍒', prize: 100, chance: 110 },
  { symbol: '⭐', prize: 200, chance: 50 },
  { symbol: '💎', prize: 500, chance: 16 },
  { symbol: '👑', prize: 2_000, chance: 4 },
];

function drawPrize() {
  let ticket = rng.int(1_000);
  for (const option of SCRATCH_PRIZES) {
    if (ticket < option.chance) return option;
    ticket -= option.chance;
  }
}

/** Nove símbolos. Só o premiado aparece três vezes. */
function card(winner: string | undefined): string {
  const others = SCRATCH_PRIZES.map(({ symbol }) => symbol).filter((symbol) => symbol !== winner);
  const filler = shuffle([...others, ...others]);
  const cells = winner ? shuffle([winner, winner, winner, ...filler.slice(0, 6)]) : filler.slice(0, 9);
  return [0, 3, 6].map((row) => cells.slice(row, row + 3).join(' ')).join('\n');
}

export async function scratch(ctx: Context): Promise<void> {
  const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
  if (balance < SCRATCH_PRICE) return ctx.reply(`A raspadinha custa ${coins(SCRATCH_PRICE)} e você tem ${coins(balance)}. Tenta *${config.prefix}trabalhar*.`);

  const won = drawPrize();
  const newBalance = store.settleBet(ctx.chatId, ctx.senderId, SCRATCH_PRICE, won?.prize ?? 0);
  // O preço é fixo, então não muda a aposta de sempre da pessoa.
  const usual = store.getLastPlay(ctx.chatId, ctx.senderId)?.bet ?? DEFAULT_BET;
  store.saveLastPlay(ctx.chatId, ctx.senderId, { game: 'raspadinha', bet: usual, option: '' });

  const result = won ? `✅ Três ${won.symbol}! Prêmio de ${coins(won.prize)}` : '❌ Não foi dessa vez';
  await ctx.reply(`🎟️ *Raspadinha* (${coins(SCRATCH_PRICE)})\n\n${card(won?.symbol)}\n\n${result}\nSaldo: *${coins(newBalance)}*\n🔁 *${config.prefix}dnv* compra outra`);
}

export const raspadinha: Command = {
  name: 'raspadinha',
  aliases: ['raspar'],
  description: `custa ${SCRATCH_PRICE}, prêmio de até 2.000`,
  category: 'cassino',
  groupOnly: true,
  run: scratch,
};
