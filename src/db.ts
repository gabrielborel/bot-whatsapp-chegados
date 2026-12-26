import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export const INITIAL_BALANCE = 1_000;
export const DAILY_REWARD = 500;

export interface User {
  name: string;
  balance: number;
}

/** Dia no horário de Brasília, como `2026-12-26`. */
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      group_id   TEXT NOT NULL,
      user_id    TEXT NOT NULL,
      name       TEXT NOT NULL,
      balance    INTEGER NOT NULL CHECK (balance >= 0),
      last_daily TEXT,
      PRIMARY KEY (group_id, user_id)
    )
  `);

  const upsert = db.prepare(`
    INSERT INTO users (group_id, user_id, name, balance) VALUES (?, ?, ?, ${INITIAL_BALANCE})
    ON CONFLICT DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), name)
    RETURNING name, balance
  `);
  const daily = db.prepare(`
    UPDATE users SET balance = balance + ${DAILY_REWARD}, last_daily = :day
    WHERE group_id = :group AND user_id = :user AND last_daily IS NOT :day
    RETURNING balance
  `);
  const settle = db.prepare(`
    UPDATE users SET balance = balance - :bet + :payout
    WHERE group_id = :group AND user_id = :user AND balance >= :bet
    RETURNING balance
  `);
  const top = db.prepare(`
    SELECT name, balance FROM users WHERE group_id = ? ORDER BY balance DESC, name LIMIT ?
  `);

  return {
    /** Busca a pessoa. Na primeira vez, cria com o saldo inicial. */
    getUser(group: string, user: string, name: string): User {
      return upsert.get(group, user, name) as unknown as User;
    },
    /** Devolve o saldo novo, ou `undefined` se já pegou hoje. */
    claimDaily(group: string, user: string, now = new Date()): number | undefined {
      return balanceOf(daily.get({ group, user, day: dayFormat.format(now) }));
    },
    /** Cobra a aposta e paga o prêmio de uma vez. Devolve o saldo novo. */
    settleBet(group: string, user: string, bet: number, payout: number): number {
      const balance = balanceOf(settle.get({ group, user, bet, payout }));
      if (balance === undefined) throw new Error('Aposta maior que o saldo');
      return balance;
    },
    topUsers(group: string, limit = 10): User[] {
      return top.all(group, limit) as unknown as User[];
    },
    close: () => db.close(),
  };
}

const balanceOf = (row: unknown) => (row as { balance: number } | undefined)?.balance;

export const store = openStore(config.databasePath);
