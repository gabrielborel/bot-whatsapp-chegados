import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../sqlite.js';

export interface Marriage {
  user_a: string;
  user_b: string;
  name_a: string | null;
  name_b: string | null;
  /** Dia do casamento, como `2026-12-26`. */
  since: string;
}

/** Casamentos e amigo secreto. Faz parte do `store` de `db.ts`. */
export function socialQueries(db: DatabaseSync) {
  const marriages = `
    SELECT m.user_a, m.user_b, a.name AS name_a, b.name AS name_b, m.since FROM marriages m
    LEFT JOIN users a ON a.group_id = m.group_id AND a.user_id = m.user_a
    LEFT JOIN users b ON b.group_id = m.group_id AND b.user_id = m.user_b
    WHERE m.group_id = :group`;
  const allMarriages = db.prepare(`${marriages} ORDER BY m.since, m.rowid LIMIT 20`);
  const marriageOf = db.prepare(`${marriages} AND :user IN (m.user_a, m.user_b)`);
  const marry = db.prepare('INSERT INTO marriages (group_id, user_a, user_b, since) VALUES (?, ?, ?, ?)');
  const divorce = db.prepare('DELETE FROM marriages WHERE group_id = :group AND :user IN (user_a, user_b)');

  const draw = db.prepare('SELECT owner, drawn FROM secret_draws WHERE group_id = ?');
  const openDraw = db.prepare('INSERT INTO secret_draws (group_id, owner, drawn) VALUES (?, ?, 0)');
  const closeDraw = db.prepare('UPDATE secret_draws SET drawn = 1 WHERE group_id = ?');
  const deleteDraw = db.prepare('DELETE FROM secret_draws WHERE group_id = ?');
  const deleteFriends = db.prepare('DELETE FROM secret_friends WHERE group_id = ?');
  const join = db.prepare('INSERT OR IGNORE INTO secret_friends (group_id, user_id) VALUES (?, ?)');
  const leave = db.prepare('DELETE FROM secret_friends WHERE group_id = ? AND user_id = ?');
  const friends = db.prepare(`
    SELECT f.user_id, u.name FROM secret_friends f
    LEFT JOIN users u ON u.group_id = f.group_id AND u.user_id = f.user_id
    WHERE f.group_id = ? ORDER BY f.rowid
  `);
  const setTarget = db.prepare('UPDATE secret_friends SET target_id = ? WHERE group_id = ? AND user_id = ?');
  const targets = db.prepare(`
    SELECT f.group_id, f.target_id, u.name FROM secret_friends f
    LEFT JOIN users u ON u.group_id = f.group_id AND u.user_id = f.target_id
    WHERE f.user_id = ? AND f.target_id IS NOT NULL
  `);

  return {
    marriages: (group: string) => allMarriages.all({ group }) as unknown as Marriage[],
    marriageOf: (group: string, user: string) => marriageOf.get({ group, user }) as unknown as Marriage | undefined,
    marry: (group: string, a: string, b: string, day: string): void => void marry.run(group, a, b, day),
    divorce: (group: string, user: string): void => void divorce.run({ group, user }),

    /** O amigo secreto do grupo, se houver um aberto ou já sorteado. */
    secretDraw(group: string): { owner: string; drawn: boolean } | undefined {
      const row = draw.get(group) as { owner: string; drawn: number } | undefined;
      return row && { owner: row.owner, drawn: row.drawn === 1 };
    },
    openSecretDraw: (group: string, owner: string): void => void openDraw.run(group, owner),
    cancelSecretDraw(group: string): void {
      transaction(db, () => {
        deleteFriends.run(group);
        deleteDraw.run(group);
      });
    },
    /** `false` se a pessoa já estava. */
    joinSecretDraw: (group: string, user: string): boolean => join.run(group, user).changes === 1,
    leaveSecretDraw: (group: string, user: string): boolean => leave.run(group, user).changes === 1,
    secretFriends: (group: string) => friends.all(group) as unknown as { user_id: string; name: string | null }[],
    /** `order` é uma roda: cada pessoa tira a seguinte, então ninguém tira a si mesmo. */
    saveSecretDraw(group: string, order: string[]): void {
      transaction(db, () => {
        order.forEach((user, i) => setTarget.run(order[(i + 1) % order.length]!, group, user));
        closeDraw.run(group);
      });
    },
    /** Quem a pessoa tirou, em cada grupo. */
    secretTargets: (user: string) => targets.all(user) as unknown as { group_id: string; target_id: string; name: string | null }[],
  };
}
