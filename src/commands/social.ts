import { rng } from '../casino.js';
import { config } from '../config.js';
import { pick, shuffle } from '../games/engine.js';
import { getMembers, tag } from '../members.js';
import * as content from '../social/content.js';
import type { Command, Context } from '../types.js';
import { refusal, targetOf } from './fun.js';

const NOT_FOUND = 'Não achei essa pessoa no grupo.';
const EMPTY_GROUP = 'Não tem gente suficiente no grupo pra isso.';

/** O que foi digitado depois do comando, com maiúsculas. */
const restOf = (ctx: Context) => ctx.text.slice(1).trim().replace(/^\S+\s*/, '');

export const interactionCommands: Command[] = content.interactions.map(({ name, aliases, emoji, texts }, i) => ({
  name,
  aliases,
  usage: '@fulano',
  description: 'e outras: beijar, abraçar, tapa...',
  category: 'zoeira',
  groupOnly: true,
  // No menu aparece só um exemplo. Os outros estão em /interacoes.
  hidden: i > 0,
  async run(ctx) {
    const targetId = ctx.mentioned[0] ?? ctx.quotedSender;
    if (!targetId) return ctx.reply(`Em quem? *${config.prefix}${name} @fulano*`);
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const [me, target] = [find(ctx.senderId), find(targetId)];
    const problem = refusal(target);
    if (problem || !me || !target) return ctx.reply(problem ?? NOT_FOUND);
    if (me.id === target.id) return ctx.reply('Em você mesmo? Marca outra pessoa. 😅');

    const text = pick(ctx.chatId, name, texts).replace(/\b[AB]\b/g, (who) => tag(who === 'A' ? me : target));
    await ctx.reply(`${emoji} ${text}`, [me.jid, target.jid]);
  },
}));

export const interacoes: Command = {
  name: 'interacoes',
  aliases: ['interacao'],
  description: `beijar, abraçar, tapa e mais ${content.interactions.length - 3}`,
  category: 'zoeira',
  async run(ctx) {
    const lines = content.interactions.map(({ name, emoji }) => `${emoji} ${config.prefix}${name}`);
    await ctx.reply(['🫂 *Interações*', '', ...lines, '', 'Marca a pessoa, ou responde uma mensagem dela.'].join('\n'));
  },
};

export const vod: Command = {
  name: 'vod',
  aliases: ['verdadeoudesafio', 'garrafa'],
  description: 'gira a garrafa: verdade ou desafio?',
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const { players } = await getMembers(ctx.sock, ctx.chatId);
    if (players.length === 0) return ctx.reply(EMPTY_GROUP);
    const member = players[rng.int(players.length)]!;
    const p = config.prefix;
    await ctx.reply(`🍾 A garrafa apontou pra ${tag(member)}!\n\nManda *${p}verdade* ou *${p}desafio*.`, [member.jid]);
  },
};

/** `/verdade` é para quem mandou. `/verdade @fulano` é para a outra pessoa. */
const askCommand = (name: string, emoji: string, description: string, items: string[]): Command => ({
  name,
  usage: '[@fulano]',
  description,
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const member = find(targetOf(ctx) ?? ctx.senderId);
    // Quem saiu da zoeira ainda pode jogar por conta própria.
    const problem = member?.id === ctx.senderId ? undefined : refusal(member);
    if (problem || !member) return ctx.reply(problem ?? NOT_FOUND);
    await ctx.reply(`${emoji} ${tag(member)}: *${pick(ctx.chatId, name, items)}*`, [member.jid]);
  },
});

export const verdade = askCommand('verdade', '🤐', 'uma pergunta indiscreta', content.truths);
export const desafio = askCommand('desafio', '🔥', 'um desafio pra cumprir', content.dares);

export const eununca: Command = {
  name: 'eununca',
  description: 'enquete de "eu nunca"',
  category: 'social',
  groupOnly: true,
  run: (ctx) => ctx.poll(`Eu nunca ${pick(ctx.chatId, 'eununca', content.neverHaveI)}`, ['Eu já 🙋', 'Eu nunca 😇']),
};

const CHAMBERS = 6;
/** Quantas câmaras faltam em cada grupo, e em qual está a bala. */
const revolvers = new Map<string, { left: number; bullet: number }>();

export const roletarussa: Command = {
  name: 'roletarussa',
  aliases: ['rr'],
  description: 'uma bala, seis câmaras. Cada um puxa uma vez',
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const gun = revolvers.get(ctx.chatId) ?? { left: CHAMBERS, bullet: 1 + rng.int(CHAMBERS) };
    if (gun.left === gun.bullet) {
      revolvers.delete(ctx.chatId);
      return ctx.reply(`💥 *BANG!* Já era pra você.\n\nO tambor foi recarregado. Próximo: *${config.prefix}roletarussa*`);
    }
    gun.left--;
    revolvers.set(ctx.chatId, gun);
    const risk = gun.left === 1 ? 'Só sobrou a da bala. Quem encara? 😈' : `Restam ${gun.left} câmaras. Próximo!`;
    await ctx.reply(`🔫 *Click.* Você escapou!\n\n${risk}`);
  },
};

const textCommand = (command: Pick<Command, 'name' | 'aliases' | 'description'>, emoji: string, items: string[]): Command => ({
  ...command,
  category: 'zoeira',
  run: (ctx) => ctx.reply(`${emoji} ${pick(ctx.chatId, command.name, items)}`),
});

export const piada = textCommand({ name: 'piada', description: 'piada ruim' }, '🤡', content.jokes);
export const cantada = textCommand({ name: 'cantada', description: 'cantada pior ainda' }, '😏', content.pickupLines);
export const conselho = textCommand({ name: 'conselho', description: 'sabedoria duvidosa' }, '🧙', content.advice);
export const fato = textCommand({ name: 'fato', aliases: ['curiosidade'], description: 'curiosidade de verdade' }, '🤓', content.facts);

export const pergunta: Command = {
  name: 'pergunta',
  aliases: ['8ball', 'bola8'],
  usage: 'vou ficar rico?',
  description: 'o bot responde sim, não ou talvez',
  category: 'zoeira',
  async run(ctx) {
    if (ctx.args.length === 0) return ctx.reply(`Pergunta alguma coisa: *${config.prefix}pergunta vou ficar rico?*`);
    await ctx.reply(`🎱 ${content.oracle[rng.int(content.oracle.length)]}`);
  },
};

export const dado: Command = {
  name: 'dado',
  aliases: ['dados'],
  usage: '[lados]',
  description: 'rola um dado',
  category: 'geral',
  async run(ctx) {
    const sides = Number(ctx.args[0]?.replace(/^d/, '') ?? 6);
    if (!Number.isInteger(sides) || sides < 2 || sides > 1_000) return ctx.reply(`Usa assim: *${config.prefix}dado* ou *${config.prefix}dado 20* (de 2 a 1.000 lados)`);
    await ctx.reply(`🎲 Deu *${1 + rng.int(sides)}*${sides === 6 ? '' : ` no dado de ${sides}`}!`);
  },
};

const MAX_NUMBER = 1_000_000_000;

export const numero: Command = {
  name: 'numero',
  usage: '[de] [até]',
  description: 'sorteia um número',
  category: 'geral',
  async run(ctx) {
    const numbers = ctx.args.filter((arg) => /^-?\d+$/.test(arg)).map(Number);
    if (numbers.length !== ctx.args.length || numbers.length > 2 || numbers.some((n) => Math.abs(n) > MAX_NUMBER)) {
      return ctx.reply(`Usa assim: *${config.prefix}numero 1 100*`);
    }
    const [a, b] = numbers.length === 2 ? numbers : [1, numbers[0] ?? 100];
    const [min, max] = [Math.min(a!, b!), Math.max(a!, b!)];
    await ctx.reply(`🔢 De ${min} a ${max}, deu *${min + rng.int(max - min + 1)}*!`);
  },
};

export const escolher: Command = {
  name: 'escolher',
  aliases: ['escolha'],
  usage: 'pizza, sushi ou lanche',
  description: 'decide por você',
  category: 'geral',
  async run(ctx) {
    const options = restOf(ctx).split(/\s*[,;\n]\s*|\s+ou\s+/i).map((option) => option.trim()).filter(Boolean);
    if (options.length < 2) return ctx.reply(`Dá pelo menos duas opções: *${config.prefix}escolher pizza, sushi ou lanche*`);
    await ctx.reply(`🤔 Vai de *${options[rng.int(options.length)]!.slice(0, 200)}*.`);
  },
};

const MAX_WINNERS = 10;

export const sorteio: Command = {
  name: 'sorteio',
  aliases: ['sortear'],
  usage: '[quantidade] [prêmio]',
  description: 'sorteia gente do grupo',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    // `/sorteio 3`, `/sorteio caixa de bombom` ou `/sorteio 2 caixa de bombom`.
    const [, number, prize = ''] = /^(\d+(?=\s|$))?\s*([^]*)$/.exec(restOf(ctx))!;
    const count = Number(number ?? 1);
    if (count < 1 || count > MAX_WINNERS) return ctx.reply(`Dá pra sortear de 1 a ${MAX_WINNERS} pessoas: *${config.prefix}sorteio 3*`);
    const { players } = await getMembers(ctx.sock, ctx.chatId);
    if (players.length < count) return ctx.reply(EMPTY_GROUP);
    const winners = shuffle(players).slice(0, count);
    await ctx.reply([`🎉 *Sorteio${prize && `: ${prize.slice(0, 200)}`}*`, '', ...winners.map((member) => `🏅 ${tag(member)}`)].join('\n'), winners.map(({ jid }) => jid));
  },
};
