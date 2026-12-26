import { config } from '../config.js';
import { store } from '../db.js';
import { DAY, formatWhen, parseDayMonth, parseWhen } from '../group/time.js';
import { getMembers } from '../members.js';
import { restOf, simplify } from '../text.js';
import type { Command, Context } from '../types.js';

const MAX_TEXT = 300;
const EMPTY_NAME = 'Sem nome';
const nameIn = (ctx: Context, id: string) => store.nameOf(ctx.chatId, id) ?? EMPTY_NAME;

export const niver: Command = {
  name: 'niver',
  aliases: ['aniversario'],
  usage: '25/12',
  description: 'guarda seu aniversário, e o bot avisa no dia',
  category: 'grupo',
  groupOnly: true,
  async run(ctx) {
    const [option] = ctx.args;
    if (option === 'apagar') {
      return ctx.reply(store.removeBirthday(ctx.chatId, ctx.senderId) ? '🎂 Aniversário apagado.' : 'Eu nem sabia seu aniversário.');
    }
    const day = parseDayMonth(option);
    if (!day) return ctx.reply(`Usa assim: *${config.prefix}niver 25/12*\nPra apagar: *${config.prefix}niver apagar*`);
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    store.setBirthday(ctx.chatId, ctx.senderId, day);
    await ctx.reply(`🎂 Anotado: ${day.split('-').reverse().join('/')}. Vou avisar o grupo no dia!`);
  },
};

export const nivers: Command = {
  name: 'nivers',
  aliases: ['aniversarios', 'aniversariantes'],
  description: 'aniversários do grupo',
  category: 'grupo',
  groupOnly: true,
  async run(ctx) {
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const lines = store
      .birthdays(ctx.chatId)
      .filter(({ user_id }) => find(user_id))
      .map(({ user_id, day }) => `${day.split('-').reverse().join('/')}: ${nameIn(ctx, user_id)}`);
    if (lines.length === 0) return ctx.reply(`Ninguém contou o aniversário ainda. Começa com *${config.prefix}niver 25/12*`);
    await ctx.reply(['🎂 *Aniversários*', '', ...lines].join('\n'));
  },
};

const MAX_REMINDERS = 10;

export const lembrete: Command = {
  name: 'lembrete',
  aliases: ['lembrar', 'lembreme'],
  usage: '<quando> <o quê>',
  description: 'te lembra de alguma coisa',
  category: 'grupo',
  async run(ctx) {
    const p = config.prefix;
    const words = restOf(ctx.text).split(/\s+/);
    if (simplify(words[0]!) === 'apagar') {
      const reminder = store.reminders(ctx.chatId, ctx.senderId)[Number(words[1]) - 1];
      if (!reminder) return ctx.reply(`Qual? Veja os números em *${p}lembretes*.`);
      store.removeReminder(reminder.id);
      return ctx.reply(`⏰ Lembrete apagado: ${reminder.text}`);
    }

    const when = parseWhen(words);
    const text = words.slice(when?.used).join(' ').slice(0, MAX_TEXT);
    if (!when || !text) {
      return ctx.reply(
        `Usa assim:\n*${p}lembrete 10m tirar o bolo*\n*${p}lembrete 18:30 futebol*\n*${p}lembrete amanhã 9:00 médico*\n*${p}lembrete 25/12 ligar pra vó*`,
      );
    }
    if (when.at > Date.now() + 366 * DAY) return ctx.reply('Longe demais. O máximo é 1 ano.');
    if (store.reminders(ctx.chatId, ctx.senderId).length >= MAX_REMINDERS) return ctx.reply(`Você já tem ${MAX_REMINDERS} lembretes aqui. Apaga algum em *${p}lembretes*.`);
    store.addReminder(ctx.chatId, ctx.senderId, when.at, text);
    await ctx.reply(`⏰ Combinado, ${formatWhen(when.at)}: ${text}`);
  },
};

export const lembretes: Command = {
  name: 'lembretes',
  description: 'seus lembretes nesta conversa',
  category: 'grupo',
  async run(ctx) {
    const lines = store.reminders(ctx.chatId, ctx.senderId).map(({ at, text }, i) => `${i + 1}. ${formatWhen(at)}: ${text}`);
    if (lines.length === 0) return ctx.reply('Você não tem lembretes aqui.');
    await ctx.reply(['⏰ *Seus lembretes*', '', ...lines, '', `Pra apagar: *${config.prefix}lembrete apagar 1*`].join('\n'));
  },
};

export const lista: Command = {
  name: 'lista',
  aliases: ['presenca'],
  usage: '[churrasco sábado]',
  description: 'lista de presença',
  category: 'grupo',
  groupOnly: true,
  async run(ctx) {
    const p = config.prefix;
    const title = restOf(ctx.text).slice(0, MAX_TEXT);
    const current = store.attendance(ctx.chatId);
    if (!current) {
      if (!title || simplify(title) === 'fechar') return ctx.reply(`Não tem lista aberta. Cria com *${p}lista churrasco sábado*`);
      store.openAttendance(ctx.chatId, title, ctx.senderId);
      return ctx.reply(`📋 *${title}*\n\nQuem vai manda *${p}vou*. Quem não vai, *${p}naovou*.`);
    }
    if (simplify(title) === 'fechar') {
      const { find } = await getMembers(ctx.sock, ctx.chatId);
      if (current.owner !== ctx.senderId && !find(ctx.senderId)?.isAdmin) return ctx.reply('Só quem criou a lista, ou um admin, pode fechar.');
      const summary = attendanceText(ctx, current.title);
      store.closeAttendance(ctx.chatId);
      return ctx.reply(`${summary}\n\n🔒 Lista fechada.`);
    }
    if (title) return ctx.reply(`Já tem uma lista aberta: *${current.title}*.\nFecha com *${p}lista fechar*.`);
    await ctx.reply(`${attendanceText(ctx, current.title)}\n\n*${p}vou* ou *${p}naovou*`);
  },
};

function attendanceText(ctx: Context, title: string): string {
  const people = store.attendancePeople(ctx.chatId);
  const names = (going: number) => people.filter((person) => person.going === going).map(({ user_id }) => nameIn(ctx, user_id));
  const [yes, no] = [names(1), names(0)];
  return `📋 *${title}*\n\n✅ Vão (${yes.length}): ${yes.join(', ') || 'ninguém ainda'}\n❌ Não vão (${no.length}): ${no.join(', ') || 'ninguém'}`;
}

const answerCommand = (name: string, aliases: string[], going: boolean): Command => ({
  name,
  aliases,
  description: going ? 'confirma presença na lista' : 'avisa que não vai',
  category: 'grupo',
  groupOnly: true,
  async run(ctx) {
    if (!store.attendance(ctx.chatId)) return ctx.reply(`Não tem lista aberta. Cria com *${config.prefix}lista churrasco sábado*`);
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    store.answerAttendance(ctx.chatId, ctx.senderId, going);
    await ctx.react(going ? '✅' : '❌');
  },
});
export const vou = answerCommand('vou', ['bora'], true);
export const naovou = answerCommand('naovou', ['nvou'], false);

export const afk: Command = {
  name: 'afk',
  aliases: ['ausente'],
  usage: '[motivo]',
  description: 'avisa quem te marcar que você saiu',
  category: 'grupo',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    store.setAfk(ctx.chatId, ctx.senderId, restOf(ctx.text).slice(0, MAX_TEXT));
    await ctx.reply('😴 Beleza. Quem te marcar vai ser avisado. Quando você falar de novo, eu tiro.');
  },
};

/** Limites do WhatsApp. */
const MAX_OPTIONS = 12;
const MAX_OPTION = 100;
const MAX_QUESTION = 255;

export const enquete: Command = {
  name: 'enquete',
  aliases: ['votacao', 'poll'],
  usage: 'Pergunta? opção, opção',
  description: 'cria uma enquete',
  category: 'grupo',
  groupOnly: true,
  async run(ctx) {
    const text = restOf(ctx.text);
    // `Pergunta? a, b` ou `Pergunta | a | b`.
    const [question = '', ...options] = (
      text.includes('|') ? text.split('|') : text.replace(/\?\s*/, '?\n').split(/\n|,/)
    ).map((part) => part.trim()).filter(Boolean);
    const unique = [...new Set(options)];
    if (unique.length < 2) return ctx.reply(`Usa assim: *${config.prefix}enquete Onde vai ser? Bar, Casa do João, Praia*`);
    if (unique.length > MAX_OPTIONS) return ctx.reply(`O WhatsApp só aceita ${MAX_OPTIONS} opções.`);
    if (question.length > MAX_QUESTION || unique.some((option) => option.length > MAX_OPTION)) return ctx.reply('Muito texto. Encurta a pergunta ou as opções.');
    await ctx.poll(question, unique);
  },
};
