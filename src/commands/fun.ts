import { rng } from '../casino.js';
import { config } from '../config.js';
import { store, today } from '../db.js';
import { getMembers, tag, type Member } from '../members.js';
import { fixedRandom, meters, scoreOf, toPercent, type Meter } from '../meters.js';
import type { Command, Context } from '../types.js';

const RANK_SIZE = 5;
const EMPTY_GROUP = 'Não tem gente suficiente no grupo pra isso.';
const NOT_FOUND = 'Não achei essa pessoa no grupo.';

/** Quem foi marcado, ou o autor da mensagem respondida. `eu` é quem mandou o comando. */
export function targetOf(ctx: Context): string | undefined {
  return ctx.mentioned[0] ?? (ctx.args[0] === 'eu' ? ctx.senderId : ctx.quotedSender);
}

/** Motivo para a pessoa não entrar na brincadeira, se houver. */
export function refusal(member: Member | undefined): string | undefined {
  if (!member) return NOT_FOUND;
  if (member.isBot) return 'Me deixa fora disso, eu sou só o bot 🤖';
  if (member.hidden) return `Essa pessoa pediu pra ficar fora da zoeira. Pra voltar, ela manda *${config.prefix}mevolta*.`;
}

const COMMENTS: [number, string][] = [
  [10, 'Quase nada. Suspeito...'],
  [40, 'Só um pouquinho.'],
  [70, 'Já dá pra desconfiar.'],
  [95, 'Não dá mais pra esconder.'],
  [100, 'Fora da escala!'],
];
const commentOn = (percent: number) => COMMENTS.find(([max]) => percent <= max)![1];

/** Pessoas do grupo em ordem, da maior para a menor pontuação do dia. */
async function ranking(ctx: Context, meter: string) {
  const day = today();
  const { players } = await getMembers(ctx.sock, ctx.chatId);
  return players
    .map((member) => ({ member, score: scoreOf(ctx.chatId, member.id, meter, day) }))
    .sort((a, b) => b.score - a.score);
}

const meterCommand = (meter: Meter): Command => ({
  name: meter.name,
  aliases: meter.aliases,
  usage: '[@fulano]',
  description: `o mais ${meter.label.toLowerCase()} do dia, ou a porcentagem de alguém`,
  category: 'zoeira',
  groupOnly: true,
  // No menu aparece só um exemplo. Os outros estão em /medidores.
  hidden: meter !== meters[0],
  async run(ctx) {
    const target = targetOf(ctx);
    if (target) {
      const member = (await getMembers(ctx.sock, ctx.chatId)).find(target);
      const problem = refusal(member);
      if (problem || !member) return ctx.reply(problem ?? NOT_FOUND);

      const percent = toPercent(scoreOf(ctx.chatId, member.id, meter.name, today()));
      return ctx.reply(`${meter.emoji} ${tag(member)} é *${percent}% ${meter.label.toLowerCase()}* hoje.\n${commentOn(percent)}`, [member.jid]);
    }

    if (ctx.args.length > 0) return ctx.reply(`Marca a pessoa com @: *${config.prefix}${meter.name} @fulano*`);

    const [first] = await ranking(ctx, meter.name);
    if (!first) return ctx.reply(EMPTY_GROUP);
    await ctx.reply(
      `${meter.emoji} *${meter.award} do grupo hoje*\n\n🏆 ${tag(first.member)}, com *${toPercent(first.score)}%*!`,
      [first.member.jid],
    );
  },
});

const rankCommand = (meter: Meter): Command => ({
  name: `rank${meter.name}`,
  aliases: [`rank${meter.name}s`, ...(meter.aliases ?? []).map((alias) => `rank${alias}`)],
  description: `top ${RANK_SIZE} ${meter.label.toLowerCase()} do dia`,
  category: 'zoeira',
  groupOnly: true,
  hidden: meter !== meters[0],
  async run(ctx) {
    const top = (await ranking(ctx, meter.name)).slice(0, RANK_SIZE);
    if (top.length === 0) return ctx.reply(EMPTY_GROUP);
    const lines = top.map(({ member, score }, i) => `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${tag(member)}: ${toPercent(score)}%`);
    await ctx.reply(
      [`${meter.emoji} *Rank ${meter.label.toLowerCase()} de hoje*`, '', ...lines].join('\n'),
      top.map(({ member }) => member.jid),
    );
  },
});

export const meterCommands: Command[] = meters.flatMap((meter) => [meterCommand(meter), rankCommand(meter)]);

export const medidores: Command = {
  name: 'medidores',
  aliases: ['medidor'],
  description: `gay, corno, gado e mais ${meters.length - 3}`,
  category: 'zoeira',
  async run(ctx) {
    const p = config.prefix;
    await ctx.reply(
      [
        '📏 *Medidores*',
        '',
        ...meters.map((meter) => `${meter.emoji} ${p}${meter.name}`),
        '',
        'Funciona assim com qualquer um:',
        `*${p}gay*: quem é o mais do grupo`,
        `*${p}gay @fulano*: a porcentagem da pessoa`,
        `*${p}gay eu*: a sua porcentagem`,
        `*${p}rankgay*: o top ${RANK_SIZE}`,
        '',
        'O resultado muda todo dia.',
      ].join('\n'),
    );
  },
};

const SHIP_COMMENTS: [number, string][] = [
  [20, 'Melhor continuar só na amizade. 💔'],
  [50, 'Com muito esforço, talvez.'],
  [80, 'Tem futuro aí! 👀'],
  [100, 'Já pode marcar o casamento! 💍'],
];

/** Sempre igual para o mesmo par, em qualquer ordem. */
function shipText(chatId: string, a: Member, b: Member): string {
  const percent = toPercent(fixedRandom(chatId, 'ship', ...[a.id, b.id].sort()));
  const hearts = Math.round(percent / 10);
  const comment = SHIP_COMMENTS.find(([max]) => percent <= max)![1];
  return `${tag(a)} 💘 ${tag(b)}\n${'❤️'.repeat(hearts)}${'🤍'.repeat(10 - hearts)} *${percent}%*\n\n${comment}`;
}

export const ship: Command = {
  name: 'ship',
  aliases: ['shipar', 'shippar'],
  usage: '@fulano @ciclana',
  description: 'mede a compatibilidade do casal',
  category: 'zoeira',
  groupOnly: true,
  async run(ctx) {
    const targets = ctx.mentioned.length > 0 ? ctx.mentioned : ctx.quotedSender ? [ctx.quotedSender] : [];
    if (targets.length === 0) return ctx.reply(`Marca duas pessoas: *${config.prefix}ship @fulano @ciclana*\nSe marcar só uma, o par é você.`);

    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const [a, b] = targets.length === 1 ? [find(ctx.senderId), find(targets[0]!)] : [find(targets[0]!), find(targets[1]!)];
    const problem = refusal(a) ?? refusal(b);
    if (problem || !a || !b) return ctx.reply(problem ?? NOT_FOUND);
    if (a.id === b.id) return ctx.reply('Amor próprio é tudo, mas precisa de duas pessoas. 😅');

    await ctx.reply(shipText(ctx.chatId, a, b), [a.jid, b.jid]);
  },
};

export const casal: Command = {
  name: 'casal',
  description: 'casal do dia',
  category: 'zoeira',
  groupOnly: true,
  async run(ctx) {
    const [a, b] = await ranking(ctx, 'casal');
    if (!a || !b) return ctx.reply(EMPTY_GROUP);
    await ctx.reply(`👩‍❤️‍👨 *Casal do dia*\n\n${shipText(ctx.chatId, a.member, b.member)}`, [a.member.jid, b.member.jid]);
  },
};

export const chance: Command = {
  name: 'chance',
  usage: 'de <alguma coisa>',
  description: 'a chance de algo acontecer',
  category: 'zoeira',
  async run(ctx) {
    if (ctx.args.length === 0) return ctx.reply(`Usa assim: *${config.prefix}chance de eu ficar rico*`);
    await ctx.reply(`🔮 A chance é de *${rng.int(101)}%*.`);
  },
};

export const quem: Command = {
  name: 'quem',
  usage: 'é o mais atrasado?',
  description: 'o bot aponta alguém do grupo',
  category: 'zoeira',
  groupOnly: true,
  async run(ctx) {
    if (ctx.args.length === 0) return ctx.reply(`Usa assim: *${config.prefix}quem é o mais atrasado?*`);
    const { players } = await getMembers(ctx.sock, ctx.chatId);
    if (players.length === 0) return ctx.reply(EMPTY_GROUP);
    const member = players[rng.int(players.length)]!;
    await ctx.reply(`👉 Certeza que é ${tag(member)}.`, [member.jid]);
  },
};

export const mefora: Command = {
  name: 'mefora',
  description: 'te tira da zoeira',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    store.setHidden(ctx.chatId, ctx.senderId, true);
    await ctx.reply(`🙈 Beleza, você não entra mais nos sorteios nem nos medidores deste grupo.\nPra voltar: *${config.prefix}mevolta*`);
  },
};

export const mevolta: Command = {
  name: 'mevolta',
  description: 'te coloca de volta na zoeira',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    store.setHidden(ctx.chatId, ctx.senderId, false);
    await ctx.reply('😈 De volta pra zoeira!');
  },
};

export const zoeira: Command = {
  name: 'zoeira',
  usage: '<on|off>',
  description: 'admin liga ou desliga a zoeira',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    const [option] = ctx.args;
    if (option !== 'on' && option !== 'off') {
      const state = store.jokesEnabled(ctx.chatId) ? 'ligada' : 'desligada';
      return ctx.reply(`A zoeira está *${state}*.\nAdmin muda com *${config.prefix}zoeira on* ou *${config.prefix}zoeira off*.`);
    }
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    if (!find(ctx.senderId)?.isAdmin) return ctx.reply('Só admin do grupo pode mudar isso.');

    store.setJokesEnabled(ctx.chatId, option === 'on');
    await ctx.reply(option === 'on' ? '🤪 Zoeira ligada!' : '😇 Zoeira desligada.');
  },
};
