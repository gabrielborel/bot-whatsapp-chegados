import type { DatabaseSync } from 'node:sqlite';

export interface Activity {
  total: number;
  first_day: string;
  last_day: string;
}
export interface Talker {
  user_id: string;
  name: string;
  messages: number;
}

/** Quantas mensagens cada pessoa mandou. Só a contagem: o texto nunca é guardado. */
export function activityQueries(db: DatabaseSync) {
  const add = db.prepare(`
    INSERT INTO activity (group_id, user_id, name, total, first_day, last_day) VALUES (:group, :user, :name, 1, :day, :day)
    ON CONFLICT DO UPDATE SET total = total + 1, last_day = MAX(last_day, :day), name = COALESCE(NULLIF(:name, ''), name)
  `);
  const addDay = db.prepare(`
    INSERT INTO activity_days (group_id, user_id, day, messages) VALUES (:group, :user, :day, 1)
    ON CONFLICT DO UPDATE SET messages = messages + 1
  `);
  const forever = db.prepare('SELECT user_id, name, total AS messages FROM activity WHERE group_id = ? ORDER BY total DESC, name');
  const recent = db.prepare(`
    SELECT d.user_id, a.name, SUM(d.messages) AS messages FROM activity_days d
    JOIN activity a ON a.group_id = d.group_id AND a.user_id = d.user_id
    WHERE d.group_id = ? AND d.day >= ? GROUP BY d.user_id ORDER BY messages DESC, a.name
  `);
  const one = db.prepare('SELECT total, first_day, last_day FROM activity WHERE group_id = ? AND user_id = ?');
  const all = db.prepare('SELECT user_id, name, last_day FROM activity WHERE group_id = ?');
  const start = db.prepare('SELECT MIN(first_day) AS day FROM activity WHERE group_id = ?');
  const prune = db.prepare('DELETE FROM activity_days WHERE day < ?');
  const nameOf = db.prepare(`
    SELECT COALESCE(
      (SELECT NULLIF(name, '') FROM users WHERE group_id = :group AND user_id = :user),
      (SELECT NULLIF(name, '') FROM activity WHERE group_id = :group AND user_id = :user)
    ) AS name
  `);

  return {
    countMessage(group: string, user: string, name: string, day: string): void {
      add.run({ group, user, name, day });
      addDay.run({ group, user, day });
    },
    /** Quem mais falou, a partir de um dia ou desde sempre. */
    topTalkers: (group: string, since?: string) => (since ? recent.all(group, since) : forever.all(group)) as unknown as Talker[],
    activityOf: (group: string, user: string) => one.get(group, user) as unknown as Activity | undefined,
    lastSeen: (group: string) => all.all(group) as unknown as { user_id: string; name: string; last_day: string }[],
    /** Dia em que o bot começou a contar no grupo. */
    countingSince: (group: string) => (start.get(group) as { day: string | null }).day ?? undefined,
    pruneActivity: (before: string): void => void prune.run(before),
    /** Último nome que a pessoa usou no grupo, se o bot souber. */
    nameOf: (group: string, user: string) => (nameOf.get({ group, user }) as { name: string | null }).name ?? undefined,
  };
}
