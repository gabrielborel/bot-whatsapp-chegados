import type { Member } from '../members.js';
import type { Context } from '../types.js';

export interface Request {
  from: Member;
  to: Member;
  accept(ctx: Context): Promise<void>;
  refuse(ctx: Context): Promise<void>;
}

/** Pedidos (duelo, casamento) esperando `/aceitar`. Só na memória: reiniciar o bot cancela todos. */
const requests = new Map<string, (Request & { expires: number })[]>();

const open = (chatId: string) => (requests.get(chatId) ?? []).filter(({ expires }) => expires > Date.now());

/** `false` se a outra pessoa já tem um pedido esperando. Um pedido novo cancela o anterior de quem pediu. */
export function addRequest(chatId: string, request: Request, expiresMs: number): boolean {
  const others = open(chatId).filter(({ from }) => from.id !== request.from.id);
  if (others.some(({ to }) => to.id === request.to.id)) return false;
  requests.set(chatId, [...others, { ...request, expires: Date.now() + expiresMs }]);
  return true;
}

/** Tira o pedido da fila e o devolve, para não dar para responder duas vezes. */
export function takeRequest(chatId: string, side: 'to' | 'from', userId: string): Request | undefined {
  const pending = open(chatId);
  const request = pending.find((other) => other[side].id === userId);
  if (request) requests.set(chatId, pending.filter((other) => other !== request));
  return request;
}
