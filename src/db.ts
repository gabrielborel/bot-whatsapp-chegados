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

export const today = (now = new Date()): string => dayFormat.format(now);

/** Cada item roda uma vez, na ordem. Para mudar o banco, só acrescente no fim. */
const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS users (
    group_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    name       TEXT NOT NULL,
    balance    INTEGER NOT NULL CHECK (balance >= 0),
    last_daily TEXT,
    PRIMARY KEY (group_id, user_id)
  )`,
  `ALTER TABLE users ADD COLUMN games INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN wins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN best_win INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE groups (
    group_id TEXT PRIMARY KEY,
    jokes_on INTEGER NOT NULL
  )`,
];

function migrate(db: DatabaseSync): void {
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[i]!);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

export interface Stats {
  balance: number;
  games: number;
  wins: number;
  best_win: number;
  /** 1 é a pessoa mais rica do grupo. */
  position: number;
}

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  migrate(db);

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
    UPDATE users SET
      balance = balance - :bet + :payout,
      games = games + 1,
      wins = wins + (:payout > :bet),
      best_win = MAX(best_win, :payout - :bet)
    WHERE group_id = :group AND user_id = :user AND balance >= :bet
    RETURNING balance
  `);
  const top = db.prepare(`
    SELECT name, balance FROM users WHERE group_id = ? ORDER BY balance DESC, name LIMIT ?
  `);
  const stats = db.prepare(`
    SELECT balance, games, wins, best_win,
      (SELECT COUNT(*) + 1 FROM users other WHERE other.group_id = me.group_id AND other.balance > me.balance) AS position
    FROM users me WHERE group_id = ? AND user_id = ?
  `);
  const hide = db.prepare('UPDATE users SET hidden = ? WHERE group_id = ? AND user_id = ?');
  const hiddenIds = db.prepare('SELECT user_id FROM users WHERE group_id = ? AND hidden = 1');
  const jokes = db.prepare('SELECT jokes_on FROM groups WHERE group_id = ?');
  const setJokes = db.prepare(`
    INSERT INTO groups (group_id, jokes_on) VALUES (?, ?)
    ON CONFLICT DO UPDATE SET jokes_on = excluded.jokes_on
  `);

  return {
    /** Busca a pessoa. Na primeira vez, cria com o saldo inicial. */
    getUser(group: string, user: string, name: string): User {
      return upsert.get(group, user, name) as unknown as User;
    },
    /** Devolve o saldo novo, ou `undefined` se já pegou hoje. */
    claimDaily(group: string, user: string, now = new Date()): number | undefined {
      return balanceOf(daily.get({ group, user, day: today(now) }));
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
    /** `undefined` se a pessoa nunca usou o bot neste grupo. */
    getStats(group: string, user: string): Stats | undefined {
      return stats.get(group, user) as unknown as Stats | undefined;
    },
    setHidden(group: string, user: string, hidden: boolean): void {
      hide.run(Number(hidden), group, user);
    },
    hiddenUsers(group: string): Set<string> {
      return new Set(hiddenIds.all(group).map((row) => String(row.user_id)));
    },
    jokesEnabled(group: string): boolean {
      const row = jokes.get(group);
      return row === undefined || row.jokes_on === 1;
    },
    setJokesEnabled(group: string, enabled: boolean): void {
      setJokes.run(group, Number(enabled));
    },
    close: () => db.close(),
  };
}

const balanceOf = (row: unknown) => (row as { balance: number } | undefined)?.balance;

export const store = openStore(config.databasePath);
