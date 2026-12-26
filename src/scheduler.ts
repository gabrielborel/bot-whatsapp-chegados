import type { WASocket } from 'baileys';
import { dailyBackup } from './backup.js';
import { config } from './config.js';
import { daysAgo, store, today } from './db.js';
import { DAY, HOUR } from './group/time.js';
import { getMembers, tag } from './members.js';

const TICK_MS = 30_000;
/** Hora de Brasília em que os parabéns saem. */
const BIRTHDAY_HOUR = 9;
/** O /rank só usa a última semana. O total fica em outra tabela. */
const ACTIVITY_DAYS_KEPT = 30;
/** Se o envio falha por tanto tempo, o bot deve ter saído do grupo. */
const GIVE_UP_MS = DAY;

const isAllowed = (chatId: string) => config.allowedChats.has('*') || config.allowedChats.has(chatId);

export async function sendReminders(sock: WASocket): Promise<void> {
  const now = Date.now();
  for (const { id, chat_id, user_id, at, text } of store.dueReminders(now)) {
    if (isAllowed(chat_id)) {
      try {
        // Dentro do grupo, a menção precisa do ID que o grupo usa.
        const jid = chat_id.endsWith('@g.us') ? ((await getMembers(sock, chat_id)).find(user_id)?.jid ?? user_id) : user_id;
        const late = now - at > HOUR ? ' (atrasado, eu estava desligado)' : '';
        await sock.sendMessage(chat_id, { text: `⏰ @${jid.split('@')[0]}, lembrete${late}: *${text}*`, mentions: [jid] });
      } catch (error) {
        console.error('Não consegui mandar um lembrete:', error);
        if (now - at < GIVE_UP_MS) continue;
      }
    }
    store.removeReminder(id);
  }
}

export async function sendBirthdays(sock: WASocket): Promise<void> {
  const day = today();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit' }).format(Date.now()));
  if (hour < BIRTHDAY_HOUR) return;

  const [year, monthDay] = [Number(day.slice(0, 4)), day.slice(5)];
  const isLeap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  const people = [...store.birthdaysOn(monthDay), ...(monthDay === '02-28' && !isLeap ? store.birthdaysOn('02-29') : [])];
  for (const chatId of new Set(people.map(({ group_id }) => group_id))) {
    if (!isAllowed(chatId) || store.setting(chatId, 'birthdayDone') === day) continue;
    try {
      const { find } = await getMembers(sock, chatId);
      const present = people.filter(({ group_id }) => group_id === chatId).map(({ user_id }) => find(user_id)).filter((member) => member !== undefined);
      // Marca antes de enviar: parabéns a menos é melhor que parabéns repetido.
      store.setSetting(chatId, 'birthdayDone', day);
      if (present.length === 0) continue;
      await sock.sendMessage(chatId, {
        text: `🎂 Hoje é aniversário de ${present.map(tag).join(' e ')}! Parabéns! 🎉`,
        mentions: present.map(({ jid }) => jid),
      });
    } catch (error) {
      console.error('Não consegui mandar os parabéns:', error);
    }
  }
}

let current: WASocket | undefined;
let timer: NodeJS.Timeout | undefined;
let running = false;
let cleanedOn = '';

/** Chamar com o socket ao conectar e com `undefined` ao cair. */
export function setSchedulerSocket(sock: WASocket | undefined): void {
  current = sock;
  timer ??= setInterval(() => void tick(), TICK_MS);
}

async function tick(): Promise<void> {
  if (running || !current) return;
  running = true;
  try {
    await sendReminders(current);
    await sendBirthdays(current);
    if (cleanedOn !== today()) {
      cleanedOn = today();
      store.pruneActivity(daysAgo(ACTIVITY_DAYS_KEPT));
      dailyBackup(config.databasePath, store.copyTo);
    }
  } catch (error) {
    console.error('Erro nas tarefas agendadas:', error);
  } finally {
    running = false;
  }
}
