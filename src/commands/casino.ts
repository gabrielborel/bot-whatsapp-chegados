import { coins, DEFAULT_BET, findRouletteBet, flipCoin, flyAviator, formatMultiplier, MIN_BET, parseAmount, parseTarget, raceHorses, rng, spinRoulette, spinSlot, type Side } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import { simplify } from '../text.js';
import type { Command, Context } from '../types.js';

interface Game {
  /** Confere a opção (lado da moeda, alvo do avião) e devolve o erro, se houver. */
  check?(option: string): string | undefined;
  play(bet: number, option: string): { text: string; payout: number };
}

const example = (text: string) => `Usa assim: *${config.prefix}${text}*`;
const isSide = (value: string | undefined): value is Side => value === 'cara' || value === 'coroa';

const HORSES = ['Pé de Pano', 'Trovão', 'Boleto Vencido', 'Segunda-Feira', 'Wi-Fi do Vizinho'];
/** Cinco cavalos com a mesma chance, pagando 4.75x: retorno médio de 95%. */
const HORSE_PAYOUT = 475;
const HANDS = ['pedra', 'papel', 'tesoura'];
const HAND_EMOJI = ['🪨', '📄', '✂️'];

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
  roleta: {
    check: (option) =>
      findRouletteBet(option) ? undefined : `${example('roleta vermelho 100')}\nPode ser vermelho, preto, par, ímpar ou um número de 0 a 36.`,
    play(bet, option) {
      const { number, emoji } = spinRoulette();
      const { wins, multiplier } = findRouletteBet(option)!;
      return { text: `🎡 A bolinha parou no *${number}* ${emoji}`, payout: wins(number) ? bet * multiplier : 0 };
    },
  },
  corrida: {
    check: (horse) => (/^[1-5]$/.test(horse) ? undefined : `${example('corrida 3 100')}\nEscolha um cavalo:\n${HORSES.map((name, i) => `${i + 1}. ${name}`).join('\n')}`),
    play(bet, horse) {
      const { winner, distances } = raceHorses();
      const track = distances.map((distance, i) => `${i + 1} ${'▬'.repeat(distance)}🏇${i === winner ? ' 🏁' : ''}`).join('\n');
      const won = winner === Number(horse) - 1;
      return { text: `${track}\n\n🏆 Venceu o *${winner + 1}. ${HORSES[winner]}*`, payout: won ? Math.floor((bet * HORSE_PAYOUT) / 100) : 0 };
    },
  },
  ppt: {
    check: (hand) => (HANDS.includes(hand) ? undefined : example('ppt pedra 100')),
    play(bet, hand) {
      const mine = rng.int(3);
      // Na ordem de HANDS, cada mão ganha da anterior.
      const outcome = (HANDS.indexOf(hand) - mine + 3) % 3;
      return {
        text: `${HAND_EMOJI[HANDS.indexOf(hand)]} contra ${HAND_EMOJI[mine]}\nEu joguei *${HANDS[mine]}*.`,
        payout: outcome === 1 ? bet * 2 : outcome === 0 ? bet : 0,
      };
    },
  },
} satisfies Record<string, Game>;
type GameName = keyof typeof games;
export const isGame = (name: string): name is GameName => Object.hasOwn(games, name);

/** Confere a aposta, joga, acerta o saldo e responde. Sem `amount`, repete o último valor. */
export async function playRound(ctx: Context, name: GameName, amount: string | undefined, option = '') {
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
          `🪙 *${p}cara 100* ou *${p}coroa 100*: dobra`,
          `🎰 *${p}slot 100*: três iguais pagam até 40x`,
          `✈️ *${p}aviator 100 2.5*: você escolhe onde sacar`,
          `🎡 *${p}roleta vermelho 100*: cor paga 2x, número paga 36x`,
          `🃏 *${p}blackjack 100*: contra o bot, até 21`,
          `🏇 *${p}corrida 3 100*: cavalo de 1 a 5, paga 4.75x`,
          `✂️ *${p}ppt pedra 100*: empate devolve`,
          `🎟️ *${p}raspadinha*: custa 50, prêmio de até 2.000`,
          `⚔️ *${p}duelo @fulano 100*: o vencedor leva tudo`,
        ].join('\n'),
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

export const roleta: Command = {
  name: 'roleta',
  usage: '<vermelho|preto|par|ímpar|0 a 36> [valor]',
  description: 'cor, par ou ímpar pagam 2x. Número paga 36x',
  category: 'cassino',
  groupOnly: true,
  run(ctx) {
    const [first = '', second] = ctx.args.map(simplify);
    // Aceita `/roleta 100 vermelho`. Com dois números, o primeiro é a casa.
    if (second && !/^\d+$/.test(second) && findRouletteBet(second)) return playRound(ctx, 'roleta', first, second);
    return playRound(ctx, 'roleta', second, first);
  },
};

export const corrida: Command = {
  name: 'corrida',
  aliases: ['cavalo'],
  usage: '<1 a 5> [valor]',
  description: 'escolha um cavalo, paga 4.75x',
  category: 'cassino',
  groupOnly: true,
  run: (ctx) => playRound(ctx, 'corrida', ctx.args[1], ctx.args[0]),
};

export const ppt: Command = {
  name: 'ppt',
  aliases: ['jokenpo'],
  usage: '<pedra|papel|tesoura> [valor]',
  description: 'contra o bot, paga 2x e empate devolve',
  category: 'cassino',
  groupOnly: true,
  run: (ctx) => playRound(ctx, 'ppt', ctx.args.find((arg) => !HANDS.includes(arg)), ctx.args.find((arg) => HANDS.includes(arg))),
};
