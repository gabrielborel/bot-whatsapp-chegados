import { config } from '../config.js';
import { store, today } from '../db.js';
import { getMembers, tag, type Member } from '../members.js';
import { addRequest } from '../social/requests.js';
import type { Marriage } from '../social/store.js';
import type { Command } from '../types.js';
import { refusal } from './fun.js';

const EXPIRES_MS = 5 * 60_000;

/** Há quanto tempo o casal está junto. */
export function togetherFor({ since }: Marriage): string {
  const days = Math.round((Date.parse(today()) - Date.parse(since)) / (24 * 60 * 60_000));
  return days <= 0 ? 'desde hoje' : days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

export const spouseOf = (marriage: Marriage, userId: string) =>
  marriage.user_a === userId ? { id: marriage.user_b, name: marriage.name_b } : { id: marriage.user_a, name: marriage.name_a };

export const casar: Command = {
  name: 'casar',
  aliases: ['casamento'],
  usage: '@fulano',
  description: 'pede alguém em casamento',
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const p = config.prefix;
    const targetId = ctx.mentioned[0] ?? ctx.quotedSender;
    if (!targetId) return ctx.reply(`Usa assim: *${p}casar @fulano*`);

    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const [me, target] = [find(ctx.senderId), find(targetId)];
    const problem = refusal(target);
    if (problem || !me || !target) return ctx.reply(problem ?? 'Não achei essa pessoa no grupo.');
    if (me.id === target.id) return ctx.reply('Casar com você mesmo sai barato, mas não vale. 😅');

    const alreadyMarried = (): Member | undefined => [me, target].find(({ id }) => store.marriageOf(ctx.chatId, id));
    const taken = alreadyMarried();
    if (taken === me) return ctx.reply(`Você já está em um casamento! Antes, *${p}divorciar*.`);
    if (taken) return ctx.reply(`${tag(target)} já está em um casamento. 💔`, [target.jid]);

    store.getUser(ctx.chatId, me.id, ctx.senderName);
    const added = addRequest(
      ctx.chatId,
      {
        from: me,
        to: target,
        async accept(answer) {
          // Um dos dois pode ter casado com outra pessoa enquanto isso.
          const late = alreadyMarried();
          if (late) return answer.reply(`Tarde demais: ${tag(late)} já casou. 💔`, [late.jid]);
          store.getUser(ctx.chatId, target.id, answer.senderName);
          store.marry(ctx.chatId, me.id, target.id, today());
          await answer.reply(`💒 ${tag(me)} e ${tag(target)} se casaram!\n\nPode beijar. 💋`, [me.jid, target.jid]);
        },
        refuse: (answer) => answer.reply(`💔 ${tag(target)} disse não pra ${tag(me)}. Que climão.`, [target.jid, me.jid]),
      },
      EXPIRES_MS,
    );
    if (!added) return ctx.reply('Essa pessoa já tem um pedido esperando resposta.');

    await ctx.reply(
      `💍 ${tag(target)}, você aceita se casar com ${tag(me)}?\n\nManda *${p}aceito* ou *${p}recuso*. Vale por 5 minutos.`,
      [target.jid, me.jid],
    );
  },
};

export const divorciar: Command = {
  name: 'divorciar',
  aliases: ['divorcio'],
  description: 'acaba com o casamento',
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const marriage = store.marriageOf(ctx.chatId, ctx.senderId);
    if (!marriage) return ctx.reply('Você nem casou ainda. 🤷');
    store.divorce(ctx.chatId, ctx.senderId);
    const { id, name } = spouseOf(marriage, ctx.senderId);
    const ex = name || `@${id.split('@')[0]}`;
    await ctx.reply(`📄 Divórcio assinado com ${ex}. Durou ${duration(marriage)}.\nQuem fica com o cachorro?`, name ? [] : [id]);
  },
};

const duration = (marriage: Marriage) => {
  const text = togetherFor(marriage);
  return text === 'desde hoje' ? 'menos de um dia' : text.replace('há ', '');
};

export const casais: Command = {
  name: 'casais',
  description: 'quem é casado com quem',
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const mentions: string[] = [];
    const label = (name: string | null, id: string) => {
      if (name) return name;
      mentions.push(id);
      return `@${id.split('@')[0]}`;
    };
    const lines = store
      .marriages(ctx.chatId)
      .map((m) => `💞 ${label(m.name_a, m.user_a)} e ${label(m.name_b, m.user_b)}, ${togetherFor(m)}`);
    if (lines.length === 0) return ctx.reply(`Ninguém casou ainda. Começa com *${config.prefix}casar @fulano*`);
    await ctx.reply(['💒 *Casais do grupo*', '', ...lines].join('\n'), mentions);
  },
};
