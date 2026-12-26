import { coins, parseAmount, rng } from '../casino.js';
import { config } from '../config.js';
import { DAILY_MAX, store, WORK_INTERVAL_MS } from '../db.js';
import { getMembers, tag } from '../members.js';
import type { Command } from '../types.js';

const WORK_MIN = 50;
const WORK_MAX = 200;

export const daily: Command = {
  name: 'daily',
  aliases: ['diario'],
  description: 'moedas todo dia. Dias seguidos pagam mais',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const claim = store.claimDaily(ctx.chatId, ctx.senderId);
    if (!claim) return ctx.reply('⏳ Você já pegou o de hoje. Volta depois da meia-noite.');

    const streak = claim.streak > 1 ? `\n🔥 ${claim.streak} dias seguidos` : '';
    const next = claim.reward < DAILY_MAX ? 'Volta amanhã que paga mais.' : 'Você já está no prêmio máximo!';
    await ctx.reply(`💰 Caiu ${coins(claim.reward)} na conta!${streak}\nSaldo: *${coins(claim.balance)}*\n\n${next}`);
  },
};

const JOBS = [
  'Você entregou pizza e comeu uma fatia no caminho.',
  'Você vendeu curso de como vender curso.',
  'Você passeou com seis cachorros. Voltou com sete.',
  'Você formatou o PC do vizinho de novo.',
  'Você fez hora extra e o chefe disse que é tudo uma família.',
  'Você vendeu brigadeiro na faculdade.',
  'Você foi figurante em novela, de costas.',
  'Você ficou na fila do banco pra outra pessoa.',
  'Você desentupiu uma pia e viu coisas que não dá pra desver.',
  'Você tirou foto de casamento com o dedo na lente.',
  'Você consertou a impressora. Ninguém sabe como.',
  'Você segurou placa de "compro ouro" no sol.',
  'Você fez um bico de Papai Noel em julho.',
  'Você participou de reunião que podia ser um e-mail.',
];

export const trabalhar: Command = {
  name: 'trabalhar',
  aliases: ['trampar', 'trabalho'],
  description: `ganha de ${WORK_MIN} a ${WORK_MAX} moedas, uma vez por hora`,
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const pay = WORK_MIN + rng.int(WORK_MAX - WORK_MIN + 1);
    const work = store.work(ctx.chatId, ctx.senderId, pay);
    if ('waitMs' in work) {
      return ctx.reply(`😮‍💨 Você acabou de trabalhar. Volta em ${Math.ceil(Math.min(work.waitMs, WORK_INTERVAL_MS) / 60_000)} min.`);
    }
    await ctx.reply(`💼 ${JOBS[rng.int(JOBS.length)]}\n\n✅ Ganhou ${coins(pay)}\nSaldo: *${coins(work.balance)}*`);
  },
};

export const saldo: Command = {
  name: 'saldo',
  description: 'vê quanto você tem',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    await ctx.reply(`👛 Seu saldo: *${coins(balance)}*`);
  },
};

export const pix: Command = {
  name: 'pix',
  usage: '@fulano <valor>',
  description: 'manda moedas pra alguém',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const target = ctx.mentioned[0] ?? ctx.quotedSender;
    const amount = ctx.args.find((arg) => !arg.startsWith('@'));
    if (!target || !amount) return ctx.reply(`Usa assim: *${config.prefix}pix @fulano 100*`);

    const member = (await getMembers(ctx.sock, ctx.chatId)).find(target);
    if (!member) return ctx.reply('Não achei essa pessoa no grupo.');
    if (member.isBot) return ctx.reply('Eu já sou a casa, a casa sempre ganha 🤖');
    if (member.id === ctx.senderId) return ctx.reply('Pix pra você mesmo não vale. 🤨');

    const { balance } = store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const parsed = parseAmount(amount, balance, 1);
    if ('error' in parsed) return ctx.reply(parsed.error);

    store.getUser(ctx.chatId, member.id, '');
    const left = store.transfer(ctx.chatId, ctx.senderId, member.id, parsed.amount);
    await ctx.reply(`💸 Pix de *${coins(parsed.amount)}* pra ${tag(member)}!\nSeu saldo: *${coins(left)}*`, [member.jid]);
  },
};

export const ricos: Command = {
  name: 'ricos',
  description: 'top 10 do grupo',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    store.getUser(ctx.chatId, ctx.senderId, ctx.senderName);
    const mentions: string[] = [];
    const lines = store.topUsers(ctx.chatId).map((user, i) => {
      // Quem só recebeu pix ou duelo ainda não tem nome salvo, então precisa ser marcado.
      if (!user.name) mentions.push(user.user_id);
      const name = user.name || `@${user.user_id.split('@')[0]}`;
      return `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${name}: ${coins(user.balance)}`;
    });
    await ctx.reply(['🤑 *Os mais ricos do grupo*', '', ...lines].join('\n'), mentions);
  },
};
