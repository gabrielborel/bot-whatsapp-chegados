import { coins, parseAmount, rng } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import { getMembers, tag } from '../members.js';
import { addRequest, takeRequest } from '../social/requests.js';
import type { Command } from '../types.js';
import { refusal } from './fun.js';

const EXPIRES_MS = 2 * 60_000;

export const duelo: Command = {
  name: 'duelo',
  aliases: ['x1', 'duelar'],
  usage: '@fulano <valor>',
  description: 'desafia alguém. O vencedor leva tudo',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const p = config.prefix;
    const targetId = ctx.mentioned[0] ?? ctx.quotedSender;
    const amount = ctx.args.find((arg) => !arg.startsWith('@'));
    if (!targetId || !amount) return ctx.reply(`Usa assim: *${p}duelo @fulano 100*`);

    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const challenger = find(ctx.senderId);
    const target = find(targetId);
    const problem = refusal(target);
    if (problem || !target || !challenger) return ctx.reply(problem ?? 'Não achei essa pessoa no grupo.');
    if (target.id === challenger.id) return ctx.reply('Brigar com você mesmo é terapia, não duelo. 😅');

    const { balance } = store.getUser(ctx.chatId, challenger.id, ctx.senderName);
    const parsed = parseAmount(amount, balance);
    if ('error' in parsed) return ctx.reply(parsed.error);
    const bet = parsed.amount;
    if (store.getUser(ctx.chatId, target.id, '').balance < bet) return ctx.reply(`${tag(target)} não tem ${coins(bet)}. 💸`, [target.jid]);

    const added = addRequest(
      ctx.chatId,
      {
        from: challenger,
        to: target,
        async accept(answer) {
          // Os dois podem ter gastado as moedas depois do desafio.
          store.getUser(ctx.chatId, target.id, answer.senderName);
          const broke = [challenger, target].find((member) => store.getUser(ctx.chatId, member.id, '').balance < bet);
          if (broke) return answer.reply(`Duelo cancelado: ${tag(broke)} não tem mais ${coins(bet)}. 💸`, [broke.jid]);

          const [winner, loser] = rng.int(2) === 0 ? [challenger, target] : [target, challenger];
          store.settleDuel(ctx.chatId, winner.id, loser.id, bet);
          await answer.reply(`⚔️ ${tag(winner)} venceu ${tag(loser)}!\n\n🏆 Levou *${coins(bet)}*.`, [winner.jid, loser.jid]);
        },
        refuse: (answer) => answer.reply(`🐔 ${tag(target)} arregou pro ${tag(challenger)}!`, [target.jid, challenger.jid]),
      },
      EXPIRES_MS,
    );
    if (!added) return ctx.reply('Essa pessoa já tem um pedido esperando resposta.');

    await ctx.reply(
      `⚔️ ${tag(challenger)} desafiou ${tag(target)} valendo *${coins(bet)}*!\n\n${tag(target)}, manda *${p}aceitar* ou *${p}recusar*. Vale por 2 minutos.`,
      [challenger.jid, target.jid],
    );
  },
};

export const aceitar: Command = {
  name: 'aceitar',
  aliases: ['aceito'],
  description: 'aceita um duelo ou pedido de casamento',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    const request = takeRequest(ctx.chatId, 'to', ctx.senderId);
    if (!request) return ctx.reply('Nenhum pedido pra você, ou ele já expirou.');
    await request.accept(ctx);
  },
};

export const recusar: Command = {
  name: 'recusar',
  aliases: ['recuso'],
  description: 'recusa um pedido, ou cancela o seu',
  category: 'geral',
  groupOnly: true,
  async run(ctx) {
    const received = takeRequest(ctx.chatId, 'to', ctx.senderId);
    if (received) return received.refuse(ctx);
    const sent = takeRequest(ctx.chatId, 'from', ctx.senderId);
    await ctx.reply(sent ? 'Pedido cancelado.' : 'Não tem nenhum pedido seu esperando.');
  },
};
