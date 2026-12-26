import { randomInt } from 'node:crypto';

export const MIN_BET = 10;
export const MIN_TARGET = 101;
export const MAX_TARGET = 10_000;

/** Fonte de sorteio, num objeto para os testes poderem trocar. */
export const rng = {
  /** Inteiro de 0 até `max - 1`. */
  int: (max: number): number => randomInt(max),
};

/** Aceita `100`, `1.000`, `tudo` e `all`. */
export function parseBet(input: string, balance: number): { bet: number } | { error: string } {
  const all = input === 'tudo' || input === 'all';
  const isNumber = /^(\d+|\d{1,3}(\.\d{3})+)$/.test(input);
  if (!all && !isNumber) return { error: 'O valor da aposta tem que ser um número inteiro ou "tudo".' };

  const bet = all ? balance : Number(input.replaceAll('.', ''));
  if (balance < MIN_BET) return { error: 'Você tá quebrado 💸 Volta amanhã e pega o daily.' };
  if (bet < MIN_BET) return { error: `A aposta mínima é ${coins(MIN_BET)}.` };
  if (bet > balance) return { error: `Você só tem ${coins(balance)}.` };
  return { bet };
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

export const coins = (amount: number): string => `${amount.toLocaleString('pt-BR')} moedas`;

export const formatMultiplier = (hundredths: number): string => `${(hundredths / 100).toFixed(2)}x`;
