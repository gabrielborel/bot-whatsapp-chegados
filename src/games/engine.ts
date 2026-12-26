import type { WASocket } from 'baileys';
import { coins, rng } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import type { Context } from '../types.js';

export interface GroupGame {
  title: string;
  /** Tempo sem ninguém jogar até o jogo acabar. */
  timeoutMs: number;
  /**
   * Recebe toda mensagem sem prefixo do grupo enquanto o jogo está aberto.
   * Deve mudar o estado antes de qualquer `await`, porque duas respostas podem chegar juntas.
   */
  onMessage(ctx: Context): Promise<void> | void;
  /** O que dizer quando o tempo acaba. */
  onTimeout(): { text: string; mentions?: string[] };
}

interface ActiveGame {
  game: GroupGame;
  startedBy: string;
  /** O mais recente, porque uma reconexão troca o socket. */
  sock: WASocket;
  timer: NodeJS.Timeout;
}

/** Um jogo por grupo. */
const active = new Map<string, ActiveGame>();

export const isPlaying = (chatId: string): boolean => active.has(chatId);
export const currentGame = (chatId: string): { title: string; startedBy: string } | undefined => {
  const current = active.get(chatId);
  return current && { title: current.game.title, startedBy: current.startedBy };
};

export async function startGame(ctx: Context, game: GroupGame, intro: string, mentions?: string[]): Promise<void> {
  const current = active.get(ctx.chatId);
  if (current) {
    return ctx.reply(`Já tem um jogo rolando: *${current.game.title}*.\nQuem começou, ou um admin, encerra com *${config.prefix}parar*.`);
  }
  active.set(ctx.chatId, { game, startedBy: ctx.senderId, sock: ctx.sock, timer: schedule(ctx.chatId, game) });
  try {
    await ctx.reply(intro, mentions);
  } catch (error) {
    endGame(ctx.chatId);
    throw error;
  }
}

function schedule(chatId: string, game: GroupGame): NodeJS.Timeout {
  return setTimeout(() => {
    const current = active.get(chatId);
    if (current?.game !== game) return;
    active.delete(chatId);
    const { text, mentions } = game.onTimeout();
    current.sock.sendMessage(chatId, { text, mentions }).catch((error) => console.error('Erro ao encerrar o jogo:', error));
  }, game.timeoutMs);
}

/** Recomeça a contagem de tempo. */
export function keepAlive(chatId: string): void {
  const current = active.get(chatId);
  if (!current) return;
  clearTimeout(current.timer);
  current.timer = schedule(chatId, current.game);
}

export function endGame(chatId: string): void {
  clearTimeout(active.get(chatId)?.timer);
  active.delete(chatId);
}

export async function playMessage(ctx: Context): Promise<void> {
  const current = active.get(ctx.chatId);
  if (!current) return;
  current.sock = ctx.sock;
  await current.game.onMessage(ctx);
}

/** Dá a vitória e as moedas para quem mandou a mensagem, e devolve o texto. */
export function reward(ctx: Context, prize: number): string {
  store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
  const { paid, balance } = store.awardGame(ctx.chatId, ctx.senderId, prize);
  const text = paid > 0 ? `💰 +${coins(paid)}. Saldo: *${coins(balance)}*` : '';
  return paid < prize ? [text, '_Você chegou no limite de moedas dos jogos por hoje. A vitória ainda conta._'].filter(Boolean).join('\n') : text;
}

export function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

const decks = new Map<string, unknown[]>();

/** Tira um item sem repetir naquele grupo até passar por todos. */
export function pick<T>(chatId: string, deck: string, items: readonly T[]): T {
  const key = `${chatId}|${deck}`;
  let rest = decks.get(key) as T[] | undefined;
  if (!rest?.length) decks.set(key, (rest = shuffle(items)));
  return rest.pop()!;
}
