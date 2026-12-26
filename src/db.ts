import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { activityQueries } from './activity/store.js';
import { config } from './config.js';
import { groupQueries } from './group/store.js';
import { socialQueries } from './social/store.js';
import { transaction } from './sqlite.js';

export const INITIAL_BALANCE = 1_000;
/** O daily começa aqui e sobe `DAILY_STEP` por dia seguido, até `DAILY_MAX`. */
export const DAILY_REWARD = 500;
export const DAILY_STEP = 100;
export const DAILY_MAX = 1_000;
/** Máximo de moedas por pessoa e por dia em quiz, forca etc., para ninguém ficar rico repetindo jogo. */
export const GAME_DAILY_LIMIT = 1_000;
export const WORK_INTERVAL_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface User {
  name: string;
  balance: number;
}

/** Dia no horário de Brasília, como `2026-12-26`. */
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

export const today = (now = new Date()): string => dayFormat.format(now);
export const daysAgo = (days: number): string => today(new Date(Date.now() - days * DAY_MS));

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
  `ALTER TABLE users ADD COLUMN streak INTEGER NOT NULL DEFAULT 0;
  UPDATE users SET streak = 1 WHERE last_daily IS NOT NULL;
  ALTER TABLE users ADD COLUMN last_work INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN last_play TEXT`,
  `ALTER TABLE users ADD COLUMN reserved INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN game_wins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN prize_day TEXT;
  ALTER TABLE users ADD COLUMN prize_coins INTEGER NOT NULL DEFAULT 0`,
  `CREATE TABLE marriages (
    group_id TEXT NOT NULL,
    user_a   TEXT NOT NULL,
    user_b   TEXT NOT NULL,
    since    TEXT NOT NULL,
    PRIMARY KEY (group_id, user_a),
    UNIQUE (group_id, user_b)
  );
  CREATE TABLE secret_draws (
    group_id TEXT PRIMARY KEY,
    owner    TEXT NOT NULL,
    drawn    INTEGER NOT NULL
  );
  CREATE TABLE secret_friends (
    group_id  TEXT NOT NULL,
    user_id   TEXT NOT NULL,
    target_id TEXT,
    PRIMARY KEY (group_id, user_id)
  )`,
  `CREATE TABLE activity (
    group_id  TEXT NOT NULL,
    user_id   TEXT NOT NULL,
    name      TEXT NOT NULL,
    total     INTEGER NOT NULL,
    first_day TEXT NOT NULL,
    last_day  TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id)
  );
  CREATE TABLE activity_days (
    group_id TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    day      TEXT NOT NULL,
    messages INTEGER NOT NULL,
    PRIMARY KEY (group_id, day, user_id)
  )`,
  `CREATE TABLE settings (group_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (group_id, key));
  CREATE TABLE warnings (group_id TEXT NOT NULL, user_id TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
  CREATE TABLE mutes (group_id TEXT NOT NULL, user_id TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
  CREATE TABLE birthdays (group_id TEXT NOT NULL, user_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (group_id, user_id));
  CREATE TABLE reminders (id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, text TEXT NOT NULL);
  CREATE TABLE lists (group_id TEXT PRIMARY KEY, title TEXT NOT NULL, owner TEXT NOT NULL);
  CREATE TABLE list_people (group_id TEXT NOT NULL, user_id TEXT NOT NULL, going INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
  CREATE TABLE afk (group_id TEXT NOT NULL, user_id TEXT NOT NULL, reason TEXT NOT NULL, since INTEGER NOT NULL, PRIMARY KEY (group_id, user_id))`,
];

function migrate(db: DatabaseSync): void {
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let i = version; i < MIGRATIONS.length; i++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[i]!);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    });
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

/** Última jogada, para o `/dnv` e para a aposta sem valor. */
export interface LastPlay {
  game: string;
  bet: number;
  option: string;
}

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  migrate(db);
  // Mãos de blackjack que ficaram abertas quando o bot parou: devolve a aposta.
  db.exec('UPDATE users SET balance = balance + reserved, reserved = 0 WHERE reserved > 0');

  const upsert = db.prepare(`
    INSERT INTO users (group_id, user_id, name, balance) VALUES (?, ?, ?, ${INITIAL_BALANCE})
    ON CONFLICT DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), name)
    RETURNING name, balance
  `);
  const daily = db.prepare(`
    UPDATE users SET
      streak = CASE WHEN last_daily = :yesterday THEN streak + 1 ELSE 1 END,
      balance = balance + MIN(${DAILY_MAX}, ${DAILY_REWARD} + CASE WHEN last_daily = :yesterday THEN streak * ${DAILY_STEP} ELSE 0 END),
      last_daily = :day
    WHERE group_id = :group AND user_id = :user AND last_daily IS NOT :day
    RETURNING balance, streak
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
    SELECT user_id, name, balance FROM users WHERE group_id = ? ORDER BY balance DESC, name LIMIT ?
  `);
  const stats = db.prepare(`
    SELECT balance, games, wins, best_win,
      (SELECT COUNT(*) + 1 FROM users other WHERE other.group_id = me.group_id AND other.balance > me.balance) AS position
    FROM users me WHERE group_id = ? AND user_id = ?
  `);
  const lastWork = db.prepare('SELECT last_work FROM users WHERE group_id = ? AND user_id = ?');
  const setWork = db.prepare(`
    UPDATE users SET balance = balance + :pay, last_work = :now WHERE group_id = :group AND user_id = :user RETURNING balance
  `);
  const add = db.prepare(`
    UPDATE users SET balance = balance + :amount
    WHERE group_id = :group AND user_id = :user AND balance + :amount >= 0
    RETURNING balance
  `);
  const lastPlay = db.prepare('SELECT last_play FROM users WHERE group_id = ? AND user_id = ?');
  const setLastPlay = db.prepare('UPDATE users SET last_play = ? WHERE group_id = ? AND user_id = ?');
  const reserve = db.prepare(`
    UPDATE users SET balance = balance - :bet, reserved = :bet
    WHERE group_id = :group AND user_id = :user AND balance >= :bet AND reserved = 0
  `);
  const getReserved = db.prepare('SELECT reserved FROM users WHERE group_id = ? AND user_id = ?');
  const release = db.prepare('UPDATE users SET balance = balance + reserved, reserved = 0 WHERE group_id = ? AND user_id = ?');
  const prizeToday = db.prepare('SELECT prize_day, prize_coins FROM users WHERE group_id = ? AND user_id = ?');
  const award = db.prepare(`
    UPDATE users SET balance = balance + :paid, game_wins = game_wins + 1, prize_day = :day, prize_coins = :total
    WHERE group_id = :group AND user_id = :user RETURNING balance
  `);
  const players = db.prepare(`
    SELECT user_id, name, game_wins FROM users WHERE group_id = ? AND game_wins > 0 ORDER BY game_wins DESC, name LIMIT ?
  `);
  const isHidden = db.prepare('SELECT 1 FROM users WHERE group_id = ? AND user_id = ? AND hidden = 1');
  const hide = db.prepare('UPDATE users SET hidden = ? WHERE group_id = ? AND user_id = ?');
  const hiddenIds = db.prepare('SELECT user_id FROM users WHERE group_id = ? AND hidden = 1');
  const jokes = db.prepare('SELECT jokes_on FROM groups WHERE group_id = ?');
  const setJokes = db.prepare(`
    INSERT INTO groups (group_id, jokes_on) VALUES (?, ?)
    ON CONFLICT DO UPDATE SET jokes_on = excluded.jokes_on
  `);

  function settleBet(group: string, user: string, bet: number, payout: number): number {
    const balance = balanceOf(settle.get({ group, user, bet, payout }));
    if (balance === undefined) throw new Error('Aposta maior que o saldo');
    return balance;
  }

  return {
    /** Busca a pessoa. Na primeira vez, cria com o saldo inicial. */
    getUser(group: string, user: string, name: string): User {
      return upsert.get(group, user, name) as unknown as User;
    },
    /** `undefined` se já pegou hoje. */
    claimDaily(group: string, user: string, now = new Date()) {
      const yesterday = today(new Date(now.getTime() - DAY_MS));
      const row = daily.get({ group, user, day: today(now), yesterday }) as { balance: number; streak: number } | undefined;
      return row && { ...row, reward: Math.min(DAILY_MAX, DAILY_REWARD + (row.streak - 1) * DAILY_STEP) };
    },
    /** Paga o trabalho, ou diz quanto falta para o próximo. */
    work(group: string, user: string, pay: number, now = Date.now()): { balance: number } | { waitMs: number } {
      const last = (lastWork.get(group, user) as { last_work: number } | undefined)?.last_work ?? 0;
      const waitMs = last + WORK_INTERVAL_MS - now;
      return waitMs > 0 ? { waitMs } : { balance: balanceOf(setWork.get({ group, user, pay, now }))! };
    },
    /** Devolve o saldo novo de quem mandou. */
    transfer(group: string, from: string, to: string, amount: number): number {
      return transaction(db, () => {
        const balance = balanceOf(add.get({ group, user: from, amount: -amount }));
        if (balance === undefined || !add.get({ group, user: to, amount })) throw new Error('Transferência inválida');
        return balance;
      });
    },
    /** Separa a aposta de um jogo que demora, para ela não ser gasta enquanto isso. */
    reserve(group: string, user: string, bet: number): void {
      if (reserve.run({ group, user, bet }).changes !== 1) throw new Error('Não deu para reservar a aposta');
    },
    /** Acerta a aposta reservada e devolve o saldo novo. */
    settleReserved(group: string, user: string, payout: number): number {
      return transaction(db, () => {
        const { reserved } = getReserved.get(group, user) as { reserved: number };
        release.run(group, user);
        return settleBet(group, user, reserved, payout);
      });
    },
    /** Conta a vitória e paga o prêmio, até o limite do dia. */
    awardGame(group: string, user: string, prize: number, day = today()): { paid: number; balance: number } {
      const row = prizeToday.get(group, user) as { prize_day: string | null; prize_coins: number };
      const earned = row.prize_day === day ? row.prize_coins : 0;
      const paid = Math.max(0, Math.min(prize, GAME_DAILY_LIMIT - earned));
      return { paid, balance: balanceOf(award.get({ group, user, paid, day, total: earned + paid }))! };
    },
    topPlayers(group: string, limit = 10): { user_id: string; name: string; game_wins: number }[] {
      return players.all(group, limit) as unknown as { user_id: string; name: string; game_wins: number }[];
    },
    getLastPlay(group: string, user: string): LastPlay | undefined {
      const json = lastPlay.get(group, user)?.last_play;
      return typeof json === 'string' ? (JSON.parse(json) as LastPlay) : undefined;
    },
    saveLastPlay(group: string, user: string, play: LastPlay): void {
      setLastPlay.run(JSON.stringify(play), group, user);
    },
    /** Cobra a aposta e paga o prêmio de uma vez. Devolve o saldo novo. */
    settleBet,
    /** O vencedor recebe a aposta dos dois. */
    settleDuel(group: string, winner: string, loser: string, bet: number): void {
      transaction(db, () => {
        settleBet(group, loser, bet, 0);
        settleBet(group, winner, bet, bet * 2);
      });
    },
    topUsers(group: string, limit = 10): (User & { user_id: string })[] {
      return top.all(group, limit) as unknown as (User & { user_id: string })[];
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
    isHidden: (group: string, user: string): boolean => isHidden.get(group, user) !== undefined,
    jokesEnabled(group: string): boolean {
      const row = jokes.get(group);
      return row === undefined || row.jokes_on === 1;
    },
    setJokesEnabled(group: string, enabled: boolean): void {
      setJokes.run(group, Number(enabled));
    },
    ...socialQueries(db),
    ...activityQueries(db),
    ...groupQueries(db),
    /** Copia o banco inteiro para um arquivo novo, mesmo com o bot rodando. */
    copyTo: (path: string): void => void db.prepare('VACUUM INTO ?').run(path),
    close: () => db.close(),
  };
}

const balanceOf = (row: unknown) => (row as { balance: number } | undefined)?.balance;

export const store = openStore(config.databasePath);
