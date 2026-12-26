import { config } from '../config.js';
import { store } from '../db.js';
import { DEFAULT_WELCOME, FLOOD_MESSAGES, MAX_WARNINGS, removeMember, warn } from '../group/moderation.js';
import { DAY, formatDuration, MINUTE, parseDuration } from '../group/time.js';
import { getMembers, tag, type Member } from '../members.js';
import { restOf, simplify } from '../text.js';
import type { Command, Context } from '../types.js';
import { findCommand } from './index.js';

const NEEDS_ADMIN = 'Só admin do grupo pode fazer isso.';
const BOT_NEEDS_ADMIN = 'Pra isso eu preciso ser admin do grupo. 👮';
const MAX_TEXT = 1_000;

type AdminCommand = Omit<Command, 'category' | 'groupOnly' | 'run'> & {
  /** O bot também precisa ser admin. */
  botAdmin?: boolean;
  run(ctx: Context, members: Awaited<ReturnType<typeof getMembers>>): Promise<void>;
};
const adminCommand = ({ botAdmin, run, ...command }: AdminCommand): Command => ({
  ...command,
  category: 'admin',
  groupOnly: true,
  async run(ctx) {
    const members = await getMembers(ctx.sock, ctx.chatId);
    if (!members.find(ctx.senderId)?.isAdmin) return ctx.reply(NEEDS_ADMIN);
    if (botAdmin && !members.bot?.isAdmin) return ctx.reply(BOT_NEEDS_ADMIN);
    await run(ctx, members);
  },
});

/** Quem vai ser punido, ou o motivo para não poder. */
function culprit(ctx: Context, find: (jid: string) => Member | undefined, usage: string): Member | string {
  const id = ctx.mentioned[0] ?? ctx.quotedSender;
  if (!id) return `Usa assim: *${config.prefix}${usage}*`;
  const member = find(id);
  if (!member) return 'Não achei essa pessoa no grupo.';
  if (member.isBot) return 'Eu? Jamais. 🤖';
  if (member.isAdmin) return 'Essa pessoa é admin. Resolvam entre vocês. 😅';
  return member;
}

const withoutMentions = (text: string) => text.replace(/@\d+/g, '').replace(/\s+/g, ' ').trim();

export const ban = adminCommand({
  name: 'ban',
  aliases: ['banir', 'remover'],
  usage: '@fulano',
  description: 'remove alguém do grupo',
  botAdmin: true,
  async run(ctx, { find }) {
    const member = culprit(ctx, find, 'ban @fulano');
    if (typeof member === 'string') return ctx.reply(member);
    const removed = await removeMember(ctx.sock, ctx.chatId, member);
    if (removed) store.clearWarnings(ctx.chatId, member.id);
    await ctx.reply(removed ? `🚪 ${tag(member)} foi de base.` : 'O WhatsApp não deixou remover essa pessoa.', removed ? [member.jid] : []);
  },
});

export const adv = adminCommand({
  name: 'adv',
  aliases: ['advertir', 'warn'],
  usage: '@fulano [motivo]',
  description: `advertência. Com ${MAX_WARNINGS}, a pessoa sai`,
  botAdmin: true,
  async run(ctx, { find }) {
    const member = culprit(ctx, find, 'adv @fulano motivo');
    if (typeof member === 'string') return ctx.reply(member);
    await warn(ctx, member, withoutMentions(restOf(ctx.text)).slice(0, 200));
  },
});

export const perdoar = adminCommand({
  name: 'perdoar',
  aliases: ['tiraradv', 'limparadv'],
  usage: '@fulano',
  description: 'zera as advertências',
  async run(ctx, { find }) {
    const member = culprit(ctx, find, 'perdoar @fulano');
    if (typeof member === 'string') return ctx.reply(member);
    store.clearWarnings(ctx.chatId, member.id);
    await ctx.reply(`😇 ${tag(member)} está com a ficha limpa.`, [member.jid]);
  },
});

const DEFAULT_MUTE_MS = 10 * MINUTE;
const MAX_MUTE_MS = 7 * DAY;

export const mute = adminCommand({
  name: 'mute',
  aliases: ['mutar', 'silenciar'],
  usage: '@fulano [10m]',
  description: 'apaga tudo que a pessoa mandar por um tempo',
  botAdmin: true,
  async run(ctx, { find }) {
    const member = culprit(ctx, find, 'mute @fulano 10m');
    if (typeof member === 'string') return ctx.reply(member);
    const typed = ctx.args.find((arg) => !arg.startsWith('@'));
    const duration = typed ? parseDuration(typed) : DEFAULT_MUTE_MS;
    if (!duration || duration > MAX_MUTE_MS) return ctx.reply('O tempo vai assim: *10m*, *2h* ou *1d*. O máximo é 7d.');
    store.mute(ctx.chatId, member.id, Date.now() + duration);
    await ctx.reply(`🤐 ${tag(member)} está sem falar por ${formatDuration(duration)}.`, [member.jid]);
  },
});

export const desmute = adminCommand({
  name: 'desmute',
  aliases: ['desmutar', 'unmute'],
  usage: '@fulano',
  description: 'devolve a voz',
  async run(ctx, { find }) {
    const member = culprit(ctx, find, 'desmute @fulano');
    if (typeof member === 'string') return ctx.reply(member);
    const wasMuted = store.unmute(ctx.chatId, member.id);
    await ctx.reply(wasMuted ? `🗣️ ${tag(member)} pode falar de novo.` : `${tag(member)} não estava silenciado.`, [member.jid]);
  },
});

export const antilink = adminCommand({
  name: 'antilink',
  usage: '<on|convites|off>',
  description: 'apaga links e dá advertência',
  botAdmin: true,
  async run(ctx) {
    const modes: Record<string, string | undefined> = { on: 'todos', convites: 'convites', off: undefined };
    const [option = ''] = ctx.args;
    if (!Object.hasOwn(modes, option)) {
      const current = store.setting(ctx.chatId, 'antilink');
      const p = config.prefix;
      return ctx.reply(
        `🔗 Antilink: *${current ?? 'desligado'}*\n\n*${p}antilink on*: apaga qualquer link\n*${p}antilink convites*: só convites de grupo\n*${p}antilink off*: desliga\n\nCada link vale uma advertência. Admin pode mandar.`,
      );
    }
    store.setSetting(ctx.chatId, 'antilink', modes[option]);
    await ctx.reply(option === 'off' ? '🔗 Antilink desligado.' : `🔗 Antilink ligado para ${option === 'on' ? 'qualquer link' : 'convites de grupo'}.`);
  },
});

export const antiflood = adminCommand({
  name: 'antiflood',
  usage: '<on|off>',
  description: 'cala por 2 minutos quem manda mensagem demais',
  botAdmin: true,
  async run(ctx) {
    const [option] = ctx.args;
    if (option !== 'on' && option !== 'off') {
      const current = store.setting(ctx.chatId, 'antiflood') ? 'ligado' : 'desligado';
      return ctx.reply(`🌊 Antiflood: *${current}*\nMuda com *${config.prefix}antiflood on* ou *${config.prefix}antiflood off*.`);
    }
    store.setSetting(ctx.chatId, 'antiflood', option === 'on' ? '1' : undefined);
    await ctx.reply(option === 'on' ? `🌊 Antiflood ligado: mais de ${FLOOD_MESSAGES} mensagens em 10 segundos dá 2 minutos de silêncio.` : '🌊 Antiflood desligado.');
  },
});

/** Não dá para bloquear o que serve para desbloquear. */
const UNBLOCKABLE = new Set(['bloqcmd', 'desbloqcmd', 'menu']);

export const bloqcmd = adminCommand({
  name: 'bloqcmd',
  aliases: ['bloquearcmd'],
  usage: '[comando]',
  description: 'desliga um comando no grupo',
  async run(ctx) {
    const blocked = store.blockedCommands(ctx.chatId);
    const typed = ctx.args[0];
    if (!typed) {
      const list = blocked.map((name) => config.prefix + name).join(', ') || 'nenhum';
      return ctx.reply(`🚫 Bloqueados: ${list}\n\nPra bloquear: *${config.prefix}bloqcmd nome*\nPra liberar: *${config.prefix}desbloqcmd nome*`);
    }
    const name = commandName(typed);
    if (!name) return ctx.reply('Não conheço esse comando.');
    if (UNBLOCKABLE.has(name)) return ctx.reply('Esse não dá pra bloquear.');
    store.setSetting(ctx.chatId, 'blocked', JSON.stringify([...new Set([...blocked, name])]));
    await ctx.reply(`🚫 *${config.prefix}${name}* bloqueado neste grupo.`);
  },
});

export const desbloqcmd = adminCommand({
  name: 'desbloqcmd',
  aliases: ['liberarcmd'],
  usage: '<comando>',
  description: 'libera um comando bloqueado',
  async run(ctx) {
    const blocked = store.blockedCommands(ctx.chatId);
    const name = commandName(ctx.args[0]);
    if (!name || !blocked.includes(name)) return ctx.reply('Esse comando não está bloqueado.');
    store.setSetting(ctx.chatId, 'blocked', JSON.stringify(blocked.filter((other) => other !== name)));
    await ctx.reply(`✅ *${config.prefix}${name}* liberado.`);
  },
});

/** Aceita com ou sem prefixo, e qualquer apelido. */
const commandName = (typed = '') => findCommand(simplify(config.prefixes.has(typed.charAt(0)) ? typed.slice(1) : typed))?.name;

export const bemvindo = adminCommand({
  name: 'bemvindo',
  aliases: ['boasvindas'],
  usage: '<on|off|texto>',
  description: 'mensagem para quem entra',
  async run(ctx) {
    const text = restOf(ctx.text);
    if (!text) {
      const current = store.setting(ctx.chatId, 'welcome');
      const p = config.prefix;
      return ctx.reply(
        `👋 Boas-vindas: *${current ? 'ligadas' : 'desligadas'}*${current ? `\n\n${current}` : ''}\n\n*${p}bemvindo on*: usa a mensagem padrão\n*${p}bemvindo Oi {nome}, bem-vindo ao {grupo}!*: usa a sua\n*${p}bemvindo off*: desliga`,
      );
    }
    if (text.length > MAX_TEXT) return ctx.reply(`Muito texto. O limite é ${MAX_TEXT} letras.`);
    const option = text.toLowerCase();
    store.setSetting(ctx.chatId, 'welcome', option === 'off' ? undefined : option === 'on' ? DEFAULT_WELCOME : text);
    await ctx.reply(option === 'off' ? '👋 Boas-vindas desligadas.' : '👋 Pronto! Vou receber quem entrar no grupo.');
  },
});

export const regras: Command = {
  name: 'regras',
  usage: '[texto]',
  description: 'mostra as regras. Admin muda',
  category: 'admin',
  groupOnly: true,
  async run(ctx) {
    const text = restOf(ctx.text);
    if (!text) {
      const rules = store.setting(ctx.chatId, 'rules');
      return ctx.reply(rules ? `📜 *Regras do grupo*\n\n${rules}` : `Este grupo não tem regras. 😈\nAdmin cria com *${config.prefix}regras texto*.`);
    }
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    if (!find(ctx.senderId)?.isAdmin) return ctx.reply(NEEDS_ADMIN);
    if (text.length > MAX_TEXT) return ctx.reply(`Muito texto. O limite é ${MAX_TEXT} letras.`);
    const erase = simplify(text) === 'apagar';
    store.setSetting(ctx.chatId, 'rules', erase ? undefined : text);
    await ctx.reply(erase ? '📜 Regras apagadas.' : '📜 Regras salvas.');
  },
};

const CALL_INTERVAL_MS = 5 * MINUTE;
const lastCall = new Map<string, number>();

export const marcar = adminCommand({
  name: 'marcar',
  aliases: ['todos'],
  usage: '[texto]',
  description: 'chama todo mundo',
  async run(ctx, { all }) {
    const wait = (lastCall.get(ctx.chatId) ?? -Infinity) + CALL_INTERVAL_MS - Date.now();
    if (wait > 0) return ctx.reply(`Já chamei todo mundo agora há pouco. Espera ${formatDuration(wait)}.`);
    lastCall.set(ctx.chatId, Date.now());
    const people = all.filter(({ isBot }) => !isBot);
    await ctx.reply(`📢 *${restOf(ctx.text) || 'Atenção, grupo!'}*\n\n${people.map(tag).join(' ')}`, people.map(({ jid }) => jid));
  },
});
