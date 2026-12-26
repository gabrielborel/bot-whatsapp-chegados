import { coins, DEFAULT_BET, MIN_BET, parseAmount, rng } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import { currentGame, endGame } from '../games/engine.js';
import { getMembers } from '../members.js';
import type { Command, Context } from '../types.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
/** Menor que o normal, porque uma mão são vários comandos seguidos. */
const PLAY_COOLDOWN_MS = 1_000;
const SUITS = ['♠️', '♥️', '♦️', '♣️'];

interface Card {
  /** 0 é o ás, 12 é o rei. */
  rank: number;
  suit: number;
}
interface Hand {
  bet: number;
  player: Card[];
  dealer: Card[];
}

/**
 * Mãos abertas. A aposta fica reservada no banco enquanto isso: se o bot
 * reiniciar, a mão some e as moedas voltam sozinhas.
 */
const hands = new Map<string, Hand>();
const keyOf = (ctx: Context) => `${ctx.chatId}|${ctx.senderId}`;

const draw = (): Card => ({ rank: rng.int(13), suit: rng.int(4) });
const show = (cards: Card[]) => cards.map(({ rank, suit }) => `${RANKS[rank]}${SUITS[suit]}`).join(' ');

/** O ás vale 11 enquanto não estoura. */
export function handValue(cards: { rank: number }[]): number {
  const total = cards.reduce((sum, { rank }) => sum + Math.min(rank + 1, 10), 0);
  return total <= 11 && cards.some(({ rank }) => rank === 0) ? total + 10 : total;
}
const isBlackjack = (cards: Card[]) => cards.length === 2 && handValue(cards) === 21;

function table({ bet, player, dealer }: Hand, reveal: boolean): string {
  const bot = reveal ? `${show(dealer)} (*${handValue(dealer)}*)` : `${show(dealer.slice(0, 1))} 🂠`;
  return `🃏 *Blackjack* valendo ${coins(bet)}\n\nVocê: ${show(player)} (*${handValue(player)}*)\nBot: ${bot}`;
}
const instructions = () => `*${config.prefix}pedir* mais uma carta ou *${config.prefix}parar*?`;

export async function startBlackjack(ctx: Context, input: string | undefined): Promise<void> {
  const open = hands.get(keyOf(ctx));
  if (open) return ctx.reply(`Você ainda tem uma mão aberta!\n\n${table(open, false)}\n\n${instructions()}`);

  const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
  const usual = store.getLastPlay(ctx.chatId, ctx.senderId)?.bet ?? DEFAULT_BET;
  const parsed = parseAmount(input ?? String(Math.min(usual, Math.max(balance, MIN_BET))), balance);
  if ('error' in parsed) return ctx.reply(parsed.error);

  const hand: Hand = { bet: parsed.amount, player: [draw(), draw()], dealer: [draw(), draw()] };
  store.reserve(ctx.chatId, ctx.senderId, hand.bet);
  store.saveLastPlay(ctx.chatId, ctx.senderId, { game: 'blackjack', bet: hand.bet, option: '' });
  hands.set(keyOf(ctx), hand);

  if (isBlackjack(hand.player) || isBlackjack(hand.dealer)) return finish(ctx, hand);
  await ctx.reply(`${table(hand, false)}\n\n${instructions()}`);
}

async function finish(ctx: Context, hand: Hand): Promise<void> {
  hands.delete(keyOf(ctx));
  const { bet, player, dealer } = hand;
  const mine = handValue(player);
  if (mine <= 21 && !isBlackjack(player)) while (handValue(dealer) < 17) dealer.push(draw());
  const house = handValue(dealer);

  let payout = 0;
  let result = `❌ Perdeu ${coins(bet)}`;
  if (mine > 21) {
    result = `💥 Estourou! Perdeu ${coins(bet)}`;
  } else if (isBlackjack(player) && !isBlackjack(dealer)) {
    payout = Math.floor(bet * 2.5);
    result = `🎉 *BLACKJACK!* Ganhou ${coins(payout - bet)}`;
  } else if (isBlackjack(dealer) && !isBlackjack(player)) {
    result = `😈 O bot fez blackjack. Perdeu ${coins(bet)}`;
  } else if (house > 21 || mine > house) {
    payout = bet * 2;
    result = `✅ ${house > 21 ? 'O bot estourou! ' : ''}Ganhou ${coins(bet)}`;
  } else if (mine === house) {
    payout = bet;
    result = '😐 Empate. Recuperou a aposta';
  }

  const balance = store.settleReserved(ctx.chatId, ctx.senderId, payout);
  await ctx.reply(`${table(hand, true)}\n\n${result}\nSaldo: *${coins(balance)}*\n🔁 *${config.prefix}dnv* joga de novo`);
}

export const blackjack: Command = {
  name: 'blackjack',
  aliases: ['bj', '21'],
  usage: '[valor]',
  description: 'chegue perto de 21 sem estourar. Blackjack paga 2.5x',
  category: 'cassino',
  groupOnly: true,
  cooldownMs: PLAY_COOLDOWN_MS,
  run: (ctx) => startBlackjack(ctx, ctx.args[0]),
};

export const pedir: Command = {
  name: 'pedir',
  aliases: ['carta'],
  description: 'pede uma carta no blackjack',
  category: 'cassino',
  groupOnly: true,
  cooldownMs: PLAY_COOLDOWN_MS,
  async run(ctx) {
    const hand = hands.get(keyOf(ctx));
    if (!hand) return ctx.reply(`Você não tem mão aberta. Começa com *${config.prefix}blackjack 100*`);
    hand.player.push(draw());
    // Com 21 não há por que pedir mais.
    if (handValue(hand.player) >= 21) return finish(ctx, hand);
    await ctx.reply(`${table(hand, false)}\n\n${instructions()}`);
  },
};

export const parar: Command = {
  name: 'parar',
  description: 'para no blackjack, ou encerra o jogo do grupo',
  category: 'jogos',
  groupOnly: true,
  cooldownMs: PLAY_COOLDOWN_MS,
  async run(ctx) {
    const hand = hands.get(keyOf(ctx));
    if (hand) return finish(ctx, hand);

    const game = currentGame(ctx.chatId);
    if (!game) return ctx.reply('Não tem nenhum jogo rolando.');
    if (game.startedBy !== ctx.senderId) {
      const { find } = await getMembers(ctx.sock, ctx.chatId);
      if (!find(ctx.senderId)?.isAdmin) return ctx.reply('Só quem começou o jogo, ou um admin, pode encerrar.');
    }
    endGame(ctx.chatId);
    await ctx.reply(`🏁 Jogo encerrado: *${game.title}*.`);
  },
};
