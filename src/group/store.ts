import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '../sqlite.js';

/** Configurações de um grupo. Sem valor, o recurso está desligado. */
export type Setting = 'welcome' | 'rules' | 'antilink' | 'antiflood' | 'blocked' | 'birthdayDone';

export interface Reminder {
  id: number;
  chat_id: string;
  user_id: string;
  at: number;
  text: string;
}
export interface Afk {
  reason: string;
  since: number;
}

/** Moderação, aniversários, lembretes, lista de presença e ausências. */
export function groupQueries(db: DatabaseSync) {
  const setting = db.prepare('SELECT value FROM settings WHERE group_id = ? AND key = ?');
  const setSetting = db.prepare('INSERT INTO settings (group_id, key, value) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value');
  const clearSetting = db.prepare('DELETE FROM settings WHERE group_id = ? AND key = ?');

  const addWarning = db.prepare(`
    INSERT INTO warnings (group_id, user_id, count) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count
  `);
  const warnings = db.prepare('SELECT count FROM warnings WHERE group_id = ? AND user_id = ?');
  const clearWarnings = db.prepare('DELETE FROM warnings WHERE group_id = ? AND user_id = ?');
  const mute = db.prepare('INSERT INTO mutes (group_id, user_id, until) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET until = excluded.until');
  const unmute = db.prepare('DELETE FROM mutes WHERE group_id = ? AND user_id = ? AND until > ?');
  const isMuted = db.prepare('SELECT 1 FROM mutes WHERE group_id = ? AND user_id = ? AND until > ?');

  const setBirthday = db.prepare('INSERT INTO birthdays (group_id, user_id, day) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET day = excluded.day');
  const removeBirthday = db.prepare('DELETE FROM birthdays WHERE group_id = ? AND user_id = ?');
  const birthdays = db.prepare('SELECT user_id, day FROM birthdays WHERE group_id = ? ORDER BY day');
  const birthdaysOn = db.prepare('SELECT group_id, user_id FROM birthdays WHERE day = ?');

  const addReminder = db.prepare('INSERT INTO reminders (chat_id, user_id, at, text) VALUES (?, ?, ?, ?)');
  const reminders = db.prepare('SELECT * FROM reminders WHERE chat_id = ? AND user_id = ? ORDER BY at');
  const dueReminders = db.prepare('SELECT * FROM reminders WHERE at <= ? ORDER BY at');
  const removeReminder = db.prepare('DELETE FROM reminders WHERE id = ?');

  const list = db.prepare('SELECT title, owner FROM lists WHERE group_id = ?');
  const openList = db.prepare('INSERT INTO lists (group_id, title, owner) VALUES (?, ?, ?)');
  const deleteList = db.prepare('DELETE FROM lists WHERE group_id = ?');
  const deletePeople = db.prepare('DELETE FROM list_people WHERE group_id = ?');
  const answerList = db.prepare(`
    INSERT INTO list_people (group_id, user_id, going) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET going = excluded.going
  `);
  const listPeople = db.prepare('SELECT user_id, going FROM list_people WHERE group_id = ? ORDER BY rowid');

  const setAfk = db.prepare(`
    INSERT INTO afk (group_id, user_id, reason, since) VALUES (?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET reason = excluded.reason, since = excluded.since
  `);
  const clearAfk = db.prepare('DELETE FROM afk WHERE group_id = ? AND user_id = ?');
  const afk = db.prepare('SELECT user_id, reason, since FROM afk WHERE group_id = ?');

  return {
    setting: (group: string, key: Setting) => (setting.get(group, key) as { value: string } | undefined)?.value,
    /** `undefined` desliga. */
    setSetting(group: string, key: Setting, value: string | undefined): void {
      if (value === undefined) clearSetting.run(group, key);
      else setSetting.run(group, key, value);
    },
    /** Nomes dos comandos bloqueados no grupo. */
    blockedCommands(group: string): string[] {
      return JSON.parse((setting.get(group, 'blocked') as { value: string } | undefined)?.value ?? '[]') as string[];
    },

    /** Devolve quantas advertências a pessoa tem agora. */
    addWarning: (group: string, user: string) => (addWarning.get(group, user) as { count: number }).count,
    warnings: (group: string, user: string) => (warnings.get(group, user) as { count: number } | undefined)?.count ?? 0,
    clearWarnings: (group: string, user: string): void => void clearWarnings.run(group, user),
    mute: (group: string, user: string, until: number): void => void mute.run(group, user, until),
    /** `false` se a pessoa não estava silenciada. */
    unmute: (group: string, user: string): boolean => unmute.run(group, user, Date.now()).changes === 1,
    isMuted: (group: string, user: string): boolean => isMuted.get(group, user, Date.now()) !== undefined,

    /** `day` como `12-25`. */
    setBirthday: (group: string, user: string, day: string): void => void setBirthday.run(group, user, day),
    removeBirthday: (group: string, user: string): boolean => removeBirthday.run(group, user).changes === 1,
    birthdays: (group: string) => birthdays.all(group) as unknown as { user_id: string; day: string }[],
    birthdaysOn: (day: string) => birthdaysOn.all(day) as unknown as { group_id: string; user_id: string }[],

    addReminder: (chat: string, user: string, at: number, text: string): void => void addReminder.run(chat, user, at, text),
    reminders: (chat: string, user: string) => reminders.all(chat, user) as unknown as Reminder[],
    dueReminders: (now: number) => dueReminders.all(now) as unknown as Reminder[],
    removeReminder: (id: number): void => void removeReminder.run(id),

    attendance: (group: string) => list.get(group) as { title: string; owner: string } | undefined,
    openAttendance: (group: string, title: string, owner: string): void => void openList.run(group, title, owner),
    closeAttendance(group: string): void {
      transaction(db, () => {
        deletePeople.run(group);
        deleteList.run(group);
      });
    },
    answerAttendance: (group: string, user: string, going: boolean): void => void answerList.run(group, user, Number(going)),
    attendancePeople: (group: string) => listPeople.all(group) as unknown as { user_id: string; going: number }[],

    setAfk: (group: string, user: string, reason: string): void => void setAfk.run(group, user, reason, Date.now()),
    /** `true` se a pessoa estava ausente. */
    clearAfk: (group: string, user: string): boolean => clearAfk.run(group, user).changes === 1,
    afkPeople: (group: string) => new Map((afk.all(group) as unknown as (Afk & { user_id: string })[]).map((row) => [row.user_id, row as Afk])),
  };
}
