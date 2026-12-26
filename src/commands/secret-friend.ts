import { config } from '../config.js';
import { store } from '../db.js';
import { shuffle } from '../games/engine.js';
import { getMembers, groupName } from '../members.js';
import type { Command, Context } from '../types.js';

const MIN_PEOPLE = 3;

const help = () => {
  const command = `${config.prefix}amigosecreto`;
  return `*${command} entrar* ou *${command} sair*\n*${command} sortear* quando todo mundo entrar`;
};

function participants(chatId: string): { text: string; mentions: string[] } {
  const friends = store.secretFriends(chatId);
  const names = friends.map(({ user_id, name }) => name || `@${user_id.split('@')[0]}`);
  return {
    text: `Participando (${friends.length}): ${names.join(', ') || 'ninguém ainda'}`,
    mentions: friends.filter(({ name }) => !name).map(({ user_id }) => user_id),
  };
}

async function canManage(ctx: Context, owner: string): Promise<boolean> {
  if (owner === ctx.senderId) return true;
  return Boolean((await getMembers(ctx.sock, ctx.chatId)).find(ctx.senderId)?.isAdmin);
}

export const amigosecreto: Command = {
  name: 'amigosecreto',
  aliases: ['amigooculto'],
  usage: '[entrar|sair|sortear|cancelar]',
  description: 'sorteio de amigo secreto',
  category: 'social',
  groupOnly: true,
  async run(ctx) {
    const p = config.prefix;
    const { chatId, senderId } = ctx;
    const draw = store.secretDraw(chatId);
    const [action] = ctx.args;

    if (!draw) {
      if (action && action !== 'entrar') return ctx.reply(`Não tem amigo secreto aberto. Começa com *${p}amigosecreto*`);
      store.getUser(chatId, senderId, ctx.senderName);
      store.openSecretDraw(chatId, senderId);
      store.joinSecretDraw(chatId, senderId);
      return ctx.reply(`🎁 *Amigo secreto aberto!* Você já está dentro.\n\n${help()}`);
    }

    if (action === 'cancelar') {
      if (!(await canManage(ctx, draw.owner))) return ctx.reply('Só quem abriu, ou um admin, pode cancelar.');
      store.cancelSecretDraw(chatId);
      return ctx.reply('🎁 Amigo secreto cancelado. Os pares foram apagados.');
    }

    if (draw.drawn) {
      const { text, mentions } = participants(chatId);
      return ctx.reply(
        `🎁 O amigo secreto já foi sorteado! Me chama no *privado* com *${p}meuamigo* pra ver quem você tirou.\n\n${text}\n\nPra fazer outro: *${p}amigosecreto cancelar*`,
        mentions,
      );
    }

    if (action === 'entrar') {
      store.getUser(chatId, senderId, ctx.senderName);
      return store.joinSecretDraw(chatId, senderId) ? ctx.react('🎁') : ctx.reply('Você já está dentro. 😉');
    }
    if (action === 'sair') {
      return store.leaveSecretDraw(chatId, senderId) ? ctx.react('👋') : ctx.reply('Você nem tinha entrado.');
    }
    if (action === 'sortear') {
      const { find } = await getMembers(ctx.sock, chatId);
      if (draw.owner !== senderId && !find(senderId)?.isAdmin) return ctx.reply('Só quem abriu, ou um admin, pode sortear.');
      // Outro `sortear` pode ter terminado durante a espera. Sortear de novo trocaria os pares.
      if (store.secretDraw(chatId)?.drawn !== false) return;
      // Quem saiu do grupo não entra, senão alguém ficaria sem presente.
      const friends = store.secretFriends(chatId).map(({ user_id }) => user_id);
      for (const id of friends) if (!find(id)) store.leaveSecretDraw(chatId, id);
      const present = friends.filter((id) => find(id));
      if (present.length < MIN_PEOPLE) return ctx.reply(`Precisa de pelo menos ${MIN_PEOPLE} pessoas. Tem ${present.length}.`);

      store.saveSecretDraw(chatId, shuffle(present));
      const { text, mentions } = participants(chatId);
      return ctx.reply(`🎁 *Sorteado!*\n\n${text}\n\nCada um me chama no *privado* e manda *${p}meuamigo* pra ver quem tirou. 🤫`, mentions);
    }

    const { text, mentions } = participants(chatId);
    await ctx.reply(`🎁 *Amigo secreto*\n\n${text}\n\n${help()}`, mentions);
  },
};

/** Quem tirou quem só sai no privado, e só quando a pessoa pede: mandar para todo mundo parece spam. */
export const meuamigo: Command = {
  name: 'meuamigo',
  aliases: ['meuamigosecreto'],
  description: 'no privado, mostra quem você tirou no amigo secreto',
  category: 'social',
  allowInPrivate: (userId) => store.secretTargets(userId).length > 0,
  async run(ctx) {
    if (ctx.isGroup) return ctx.reply('🤫 Aqui não! Me manda isso no *privado*.');
    const targets = store.secretTargets(ctx.senderId);
    if (targets.length === 0) return ctx.reply('Você não está em nenhum amigo secreto já sorteado.');

    const lines = await Promise.all(
      targets.map(async ({ group_id, target_id, name }) => {
        const mention = `@${target_id.split('@')[0]}`;
        const friend = name ? `*${name}* (${mention})` : mention;
        return `🎁 Em *${(await groupName(ctx.sock, group_id)) ?? 'um grupo'}*, você tirou ${friend}`;
      }),
    );
    await ctx.reply(`${lines.join('\n')}\n\n🤫 Não conta pra ninguém!`, [...new Set(targets.map(({ target_id }) => target_id))]);
  },
};
