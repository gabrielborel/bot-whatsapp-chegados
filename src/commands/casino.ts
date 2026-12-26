import { coins, DEFAULT_BET, flipCoin, flyAviator, formatMultiplier, MIN_BET, parseAmount, parseTarget, spinSlot, type Side } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import type { Command, Context } from '../types.js';

interface Game {
  /** Confere a opção (lado da moeda, alvo do avião) e devolve o erro, se houver. */
  check?(option: string): string | undefined;
  play(bet: number, option: string): { text: string; payout: number };
}

const example = (text: string) => `Usa assim: *${config.prefix}${text}*`;
const isSide = (value: string | undefined): value is Side => value === 'cara' || value === 'coroa';

const games = {
  moeda: {
    check: (side) => (isSide(side) ? undefined : example('cara 100')),
    play(bet, side) {
      const result = flipCoin();
      return { text: `🪙 Deu *${result}*!`, payout: result === side ? bet * 2 : 0 };
    },
  },
  slot: {
    play(bet) {
      const { reels, multiplier } = spinSlot();
      const jackpot = multiplier > 1 ? `\n🎉 *${multiplier}x!*` : '';
      return { text: `🎰 [ ${reels.join(' | ')} ]${jackpot}`, payout: bet * multiplier };
    },
  },
  aviator: {
    check: (target) =>
      parseTarget(target) === undefined ? 'O multiplicador vai de 1.01 a 100, com até duas casas. Ex.: 2.5' : undefined,
    play(bet, option) {
      const target = parseTarget(option)!;
      const crash = flyAviator();
      const won = crash >= target;
      const text = won
        ? `✈️ Sacou em *${formatMultiplier(target)}*! O avião foi até ${formatMultiplier(crash)}.`
        : `💥 O avião caiu em *${formatMultiplier(crash)}*, antes dos ${formatMultiplier(target)}.`;
      return { text, payout: won ? Math.floor((bet * target) / 100) : 0 };
    },
  },
} satisfies Record<string, Game>;
type GameName = keyof typeof games;

/** Confere a aposta, joga, acerta o saldo e responde. Sem `amount`, repete o último valor. */
async function playRound(ctx: Context, name: GameName, amount: string | undefined, option = '') {
  const game: Game = games[name];
  const problem = game.check?.(option);
  if (problem) return ctx.reply(problem);

  const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
  const usual = store.getLastPlay(ctx.chatId, ctx.senderId)?.bet ?? DEFAULT_BET;
  // Quem não digitou valor não pode levar erro de saldo: aposta o que tem.
  const parsed = parseAmount(amount ?? String(Math.min(usual, Math.max(balance, MIN_BET))), balance);
  if ('error' in parsed) return ctx.reply(parsed.error);

  const bet = parsed.amount;
  const { text, payout } = game.play(bet, option);
  const newBalance = store.settleBet(ctx.chatId, ctx.senderId, bet, payout);
  store.saveLastPlay(ctx.chatId, ctx.senderId, { game: name, bet, option });

  const profit = payout - bet;
  const result =
    profit > 0 ? `✅ Ganhou ${coins(profit)}` : profit < 0 ? `❌ Perdeu ${coins(-profit)}` : '😐 Recuperou a aposta';
  const hint =
    newBalance < MIN_BET ? `💸 Quebrou! Manda *${config.prefix}trabalhar*` : `🔁 *${config.prefix}dnv* joga de novo`;
  await ctx.reply(`${text}\n\n${result}\nSaldo: *${coins(newBalance)}*\n${hint}`);
}

export const cassino: Command = {
  name: 'cassino',
  aliases: ['casino', 'apostar', 'bet'],
  description: 'os jogos, com exemplos prontos',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const p = config.prefix;
    const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const usual = store.getLastPlay(ctx.chatId, ctx.senderId)?.bet ?? DEFAULT_BET;
    await ctx.reply(
      [
        `🎰 *Cassino*\nSeu saldo: *${coins(balance)}*`,
        [
          `🪙 *${p}cara 100* ou *${p}coroa 100*\nAcertou, dobra.`,
          `🎰 *${p}slot 100*\nTrês iguais pagam até 40x. Dois iguais devolvem a aposta.`,
          `✈️ *${p}aviator 100 2.5*\nPaga 2.5x se o avião passar disso. Você escolhe o número.`,
          `⚔️ *${p}duelo @fulano 100*\nO vencedor leva tudo.`,
        ].join('\n\n'),
        `🔁 *${p}dnv* repete a última jogada.\nO valor pode ser *100*, *1k*, *metade* ou *tudo*. Sem valor, vai o de sempre: ${coins(usual)}.`,
        `Sem grana? *${p}daily* e *${p}trabalhar*`,
      ].join('\n\n'),
    );
  },
};

export const moeda: Command = {
  name: 'moeda',
  usage: '<cara|coroa> [valor]',
  description: 'cara ou coroa, paga 2x',
  category: 'cassino',
  groupOnly: true,
  hidden: true,
  run: (ctx) => playRound(ctx, 'moeda', ctx.args.find((arg) => !isSide(arg)), ctx.args.find(isSide)),
};

const sideCommand = (side: Side): Command => ({
  name: side,
  usage: '[valor]',
  description: `aposta em ${side}, paga 2x`,
  category: 'cassino',
  groupOnly: true,
  run: (ctx) => playRound(ctx, 'moeda', ctx.args[0], side),
});
export const cara = sideCommand('cara');
export const coroa = sideCommand('coroa');

export const slot: Command = {
  name: 'slot',
  aliases: ['slots'],
  usage: '[valor]',
  description: 'caça-níquel, paga até 40x',
  category: 'cassino',
  groupOnly: true,
  run: (ctx) => playRound(ctx, 'slot', ctx.args[0]),
};

export const aviator: Command = {
  name: 'aviator',
  aliases: ['aviao', 'crash'],
  usage: '[valor] [multiplicador]',
  description: 'saca antes do avião cair. Sem multiplicador, saca em 2x',
  category: 'cassino',
  groupOnly: true,
  run(ctx) {
    const [first, second] = ctx.args;
    // `/aviator 3x`: só o alvo, com a aposta de sempre.
    if (first?.endsWith('x') && !second) return playRound(ctx, 'aviator', undefined, first);
    return playRound(ctx, 'aviator', first, second ?? '2');
  },
};

export const dnv: Command = {
  name: 'dnv',
  aliases: ['denovo', 'dnovo', 'repetir'],
  description: 'repete sua última jogada',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const last = store.getLastPlay(ctx.chatId, ctx.senderId);
    if (!last || !Object.hasOwn(games, last.game)) {
      return ctx.reply(`Você ainda não jogou. Começa por aqui: *${config.prefix}cassino*`);
    }
    await playRound(ctx, last.game as GameName, String(last.bet), last.option);
  },
};
