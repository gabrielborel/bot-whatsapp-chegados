import { coins, parseAmount, rng } from '../casino.js';
import { config } from '../config.js';
import { store } from '../db.js';
import { getMembers, tag, type Member } from '../members.js';
import type { Command } from '../types.js';
import { refusal } from './fun.js';

const EXPIRES_MS = 2 * 60_000;

interface Duel {
  challenger: Member;
  target: Member;
  bet: number;
  expires: number;
}

/** Desafios abertos de cada grupo. Ficam só na memória: reiniciar o bot cancela todos. */
const duels = new Map<string, Duel[]>();

const openDuels = (chatId: string): Duel[] => (duels.get(chatId) ?? []).filter((duel) => duel.expires > Date.now());
const close = (chatId: string, duel: Duel) => duels.set(chatId, openDuels(chatId).filter((other) => other !== duel));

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

    // Um desafio novo cancela o anterior de quem desafiou.
    const others = openDuels(ctx.chatId).filter((duel) => duel.challenger.id !== challenger.id);
    if (others.some((duel) => duel.target.id === target.id)) return ctx.reply('Essa pessoa já tem um desafio esperando resposta.');
    duels.set(ctx.chatId, [...others, { challenger, target, bet, expires: Date.now() + EXPIRES_MS }]);

    await ctx.reply(
      `⚔️ ${tag(challenger)} desafiou ${tag(target)} valendo *${coins(bet)}*!\n\n${tag(target)}, manda *${p}aceitar* ou *${p}recusar*. Vale por 2 minutos.`,
      [challenger.jid, target.jid],
    );
  },
};

export const aceitar: Command = {
  name: 'aceitar',
  description: 'aceita o duelo',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const duel = openDuels(ctx.chatId).find(({ target }) => target.id === ctx.senderId);
    if (!duel) return ctx.reply('Ninguém te desafiou, ou o desafio já expirou.');
    close(ctx.chatId, duel);

    const { challenger, target, bet } = duel;
    // Os dois podem ter gastado as moedas depois do desafio.
    store.getUser(ctx.chatId, target.id, ctx.senderName);
    const broke = [challenger, target].find((member) => store.getUser(ctx.chatId, member.id, '').balance < bet);
    if (broke) return ctx.reply(`Duelo cancelado: ${tag(broke)} não tem mais ${coins(bet)}. 💸`, [broke.jid]);

    const [winner, loser] = rng.int(2) === 0 ? [challenger, target] : [target, challenger];
    store.settleDuel(ctx.chatId, winner.id, loser.id, bet);
    await ctx.reply(`⚔️ ${tag(winner)} venceu ${tag(loser)}!\n\n🏆 Levou *${coins(bet)}*.`, [winner.jid, loser.jid]);
  },
};

export const recusar: Command = {
  name: 'recusar',
  description: 'recusa o duelo, ou cancela o seu',
  category: 'cassino',
  groupOnly: true,
  async run(ctx) {
    const open = openDuels(ctx.chatId);
    const duel =
      open.find(({ target }) => target.id === ctx.senderId) ?? open.find(({ challenger }) => challenger.id === ctx.senderId);
    if (!duel) return ctx.reply('Não tem nenhum duelo seu esperando.');
    close(ctx.chatId, duel);

    if (duel.challenger.id === ctx.senderId) return ctx.reply('Desafio cancelado.');
    await ctx.reply(`🐔 ${tag(duel.target)} arregou pro ${tag(duel.challenger)}!`, [duel.target.jid, duel.challenger.jid]);
  },
};
