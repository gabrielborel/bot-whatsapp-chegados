import { randomInt } from 'node:crypto';
import { config } from './config.js';

export const MIN_BET = 10;
/** Para quem nunca jogou e não digitou o valor. */
export const DEFAULT_BET = 100;
export const MIN_TARGET = 101;
export const MAX_TARGET = 10_000;

/** Fonte de sorteio, num objeto para os testes poderem trocar. */
export const rng = {
  /** Inteiro de 0 até `max - 1`. */
  int: (max: number): number => randomInt(max),
};

/** Aceita `100`, `1.000`, `1k`, `2,5k`, `metade` e `tudo`. */
export function parseAmount(input: string, balance: number, min = MIN_BET): { amount: number } | { error: string } {
  const amount = readAmount(input, balance);
  if (amount === undefined) return { error: 'O valor tem que ser um número inteiro, *1k*, *metade* ou *tudo*.' };
  if (balance < min) return { error: `Você tá quebrado 💸 Manda *${config.prefix}trabalhar* pra levantar uma grana.` };
  if (amount < min) return { error: `O mínimo é ${coins(min)}.` };
  if (amount > balance) return { error: `Você só tem ${coins(balance)}.` };
  return { amount };
}

function readAmount(input: string, balance: number): number | undefined {
  if (input === 'tudo' || input === 'all') return balance;
  if (input === 'metade') return Math.floor(balance / 2);
  if (/^(\d+|\d{1,3}(\.\d{3})+)$/.test(input)) return Number(input.replaceAll('.', ''));
  const thousands = /^(\d+(?:[.,]\d)?)k$/.exec(input);
  return thousands ? Math.round(Number(thousands[1]!.replace(',', '.')) * 1000) : undefined;
}

/** Lê `2`, `2x`, `2.5` ou `2,5` e devolve centésimos (250), para não errar conta com decimal. */
export function parseTarget(input: string): number | undefined {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?x?$/.exec(input);
  if (!match) return;
  const target = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return target >= MIN_TARGET && target <= MAX_TARGET ? target : undefined;
}

export type Side = 'cara' | 'coroa';

export const flipCoin = (): Side => (rng.int(2) === 0 ? 'cara' : 'coroa');

/** Símbolo → quanto três iguais pagam. Dois iguais devolvem a aposta. */
export const SLOT_PAYOUTS = { '🍒': 5, '🍋': 8, '🍇': 12, '🔔': 20, '💎': 30, '7️⃣': 40 };
type SlotSymbol = keyof typeof SLOT_PAYOUTS;
const SLOT_SYMBOLS = Object.keys(SLOT_PAYOUTS) as SlotSymbol[];

export function spinSlot(): { reels: SlotSymbol[]; multiplier: number } {
  const reels = [0, 1, 2].map(() => SLOT_SYMBOLS[rng.int(SLOT_SYMBOLS.length)]!);
  const different = new Set(reels).size;
  return { reels, multiplier: different === 1 ? SLOT_PAYOUTS[reels[0]!] : different === 2 ? 1 : 0 };
}

const RANGE = 2 ** 32;

/**
 * Onde o avião cai, em centésimos: 0,97 / U, com U uniforme em (0, 1].
 * A chance de passar de x é 0,97 / x, então a casa fica com 3% em qualquer alvo.
 */
export function flyAviator(): number {
  const crash = Math.floor((97 * RANGE) / (rng.int(RANGE) + 1));
  return Math.min(Math.max(crash, 100), 100_000);
}

export const coins = (amount: number): string => `${amount.toLocaleString('pt-BR')} ${amount === 1 ? 'moeda' : 'moedas'}`;

export const formatMultiplier = (hundredths: number): string => `${(hundredths / 100).toFixed(2)}x`;

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

/** Roleta europeia: 0 a 36. No zero, cor e par/ímpar perdem. Retorno médio: 97,3%. */
export function spinRoulette(): { number: number; emoji: string } {
  const number = rng.int(37);
  return { number, emoji: number === 0 ? '🟢' : RED.has(number) ? '🔴' : '⚫' };
}

const ROULETTE_BETS: Record<string, (number: number) => boolean> = {
  vermelho: (n) => RED.has(n),
  preto: (n) => n !== 0 && !RED.has(n),
  par: (n) => n !== 0 && n % 2 === 0,
  impar: (n) => n % 2 === 1,
};

/** Lê a aposta da roleta, sem acento. `verde` é o zero. */
export function findRouletteBet(option: string): { wins: (number: number) => boolean; multiplier: number } | undefined {
  if (Object.hasOwn(ROULETTE_BETS, option)) return { wins: ROULETTE_BETS[option]!, multiplier: 2 };
  const number = option === 'verde' ? 0 : /^\d{1,2}$/.test(option) ? Number(option) : -1;
  return number >= 0 && number <= 36 ? { wins: (n) => n === number, multiplier: 36 } : undefined;
}

/** Cinco cavalos com a mesma chance. A distância é só para desenhar a pista. */
export function raceHorses(): { winner: number; distances: number[] } {
  const winner = rng.int(5);
  return { winner, distances: [0, 1, 2, 3, 4].map((horse) => (horse === winner ? 9 : 3 + rng.int(6))) };
}
