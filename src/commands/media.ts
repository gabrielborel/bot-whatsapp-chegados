import { config } from '../config.js';
import { store, today } from '../db.js';
import { imageToSticker, oneAtATime, stickerToImage, videoToSticker } from '../media/convert.js';
import { download, findMedia, profilePicture } from '../media/download.js';
import { findEmojis, magazineCover, mixEmojis, playerCard, textSticker } from '../media/draw.js';
import { getMembers, groupName, tag } from '../members.js';
import { fixedRandom } from '../meters.js';
import { pick } from '../games/engine.js';
import { restOf } from '../text.js';
import type { Command, Context } from '../types.js';
import { refusal, targetOf } from './fun.js';

const COOLDOWN_MS = 5_000;
const VIEW_ONCE = 'Essa mídia é de visualização única. Deixa quieto. 🤫';
const TOO_BIG = 'Arquivo grande demais. O limite é 20 MB.';

type MediaCommand = Omit<Command, 'category' | 'cooldownMs'>;
const mediaCommand = (command: MediaCommand): Command => ({
  ...command,
  category: 'figurinhas',
  cooldownMs: COOLDOWN_MS,
  async run(ctx) {
    try {
      await command.run(ctx);
    } catch (error) {
      console.error(`Erro no /${command.name}:`, error);
      await ctx.reply('Não consegui abrir ou converter esse arquivo. 😕');
    }
  },
});

export const figurinha = mediaCommand({
  name: 's',
  aliases: ['sticker', 'figurinha', 'fig', 'f'],
  description: 'foto, vídeo ou GIF vira figurinha',
  async run(ctx) {
    const media = findMedia(ctx);
    if (media === 'viewOnce') return ctx.reply(VIEW_ONCE);
    if (!media) return ctx.reply(`Manda uma foto ou vídeo com a legenda *${config.prefix}s*, ou responde uma com *${config.prefix}s*.`);
    if (media.type === 'sticker') return ctx.reply(`Isso já é figurinha. Pra virar foto: *${config.prefix}toimg*`);

    const file = await download(ctx, media);
    if (!file) return ctx.reply(TOO_BIG);
    const sticker = await oneAtATime(() => (media.type === 'image' ? imageToSticker(file) : videoToSticker(file)));
    if (!sticker) return ctx.reply('Esse vídeo não coube em uma figurinha. Tenta um mais curto.');
    await ctx.send({ sticker, isAnimated: media.type === 'video' });
  },
});

export const toimg = mediaCommand({
  name: 'toimg',
  aliases: ['foto', 'img'],
  description: 'figurinha vira foto',
  async run(ctx) {
    const media = findMedia(ctx);
    if (media === 'viewOnce') return ctx.reply(VIEW_ONCE);
    if (media?.type !== 'sticker') return ctx.reply(`Responde uma figurinha com *${config.prefix}toimg*.`);
    const file = await download(ctx, media);
    if (!file) return ctx.reply(TOO_BIG);
    await ctx.send({ image: await oneAtATime(() => stickerToImage(file)) });
  },
});

const MAX_TEXT = 120;

export const ttp = mediaCommand({
  name: 'ttp',
  aliases: ['texto'],
  usage: '<texto>',
  description: 'texto vira figurinha',
  async run(ctx) {
    const text = restOf(ctx.text);
    if (!text) return ctx.reply(`Usa assim: *${config.prefix}ttp bom dia grupo*`);
    if (text.length > MAX_TEXT) return ctx.reply(`Muito texto. O limite é ${MAX_TEXT} letras.`);
    const sticker = await textSticker(text);
    if (!sticker) return ctx.reply(`Não sei desenhar isso. Pra emoji, tenta *${config.prefix}emojimix 😎🍕*`);
    await ctx.send({ sticker });
  },
});

export const emojimix = mediaCommand({
  name: 'emojimix',
  aliases: ['mix'],
  usage: '😎🍕',
  description: 'mistura dois emojis',
  async run(ctx) {
    const [first, second] = findEmojis(ctx.text);
    if (!first || !second) return ctx.reply(`Manda dois emojis: *${config.prefix}emojimix 😎🍕*`);
    const sticker = await mixEmojis(first, second);
    if (!sticker) return ctx.reply('Não tenho o desenho de um desses emojis. Tenta outro.');
    await ctx.send({ sticker });
  },
});

/** Foto enviada, foto respondida ou foto de perfil de quem foi marcado. */
async function findPortrait(ctx: Context) {
  const { find } = await getMembers(ctx.sock, ctx.chatId);
  const media = findMedia(ctx);
  if (media === 'viewOnce') return { problem: VIEW_ONCE };
  const member = find(ctx.mentioned[0] ?? (media ? ctx.senderId : (targetOf(ctx) ?? ctx.senderId)));
  const problem = member?.id === ctx.senderId ? undefined : refusal(member);
  if (problem || !member) return { problem: problem ?? 'Não achei essa pessoa no grupo.' };

  const photo = media?.type === 'image' ? await download(ctx, media) : await profilePicture(ctx, member.jid);
  if (!photo) return { problem: 'Não consegui ver a foto de perfil. Manda uma foto com o comando na legenda.' };
  const name = member.id === ctx.senderId && ctx.senderName ? ctx.senderName : (store.nameOf(ctx.chatId, member.id) ?? 'Sem nome');
  return { member, photo, name };
}

const STATS = ['RIT', 'CHU', 'PAS', 'DRI', 'DEF', 'FIS'];

export const craque = mediaCommand({
  name: 'craque',
  aliases: ['jogador'],
  usage: '[@fulano]',
  description: 'carta de jogador com a foto da pessoa',
  groupOnly: true,
  async run(ctx) {
    const found = await findPortrait(ctx);
    if (!found.member) return ctx.reply(found.problem);
    const { member, photo, name } = found;
    const stats = STATS.map((label) => ({ label, value: 40 + Math.floor(fixedRandom(ctx.chatId, member.id, 'craque', label, today()) * 60) }));
    const overall = Math.round(stats.reduce((sum, { value }) => sum + value, 0) / stats.length);
    const image = await oneAtATime(() => playerCard(photo, name, overall, stats));
    await ctx.send({ image, caption: `⚽ A carta de hoje de ${tag(member)}: *${overall}* de geral!`, mentions: [member.jid] });
  },
});

const HEADLINES = [
  'EXCLUSIVO: "Eu não atraso, o relógio adianta"',
  'O segredo pra ganhar no aviator',
  '10 dicas pra chegar por último no churrasco',
  'Rotina: acorda, reclama, repete',
  '"Meu áudio de 8 minutos era urgente"',
  'Teste: você também responde só com figurinha?',
  'Entrevista: como sair sem ser visto',
  'Moda: a mesma camiseta há 6 anos',
  'Especial: a arte de dizer "tô chegando"',
  'Receita: miojo gourmet em 3 minutos',
  'Finanças: gastei tudo na roleta, e agora?',
  'Bastidores: a verdade sobre o rolê de sábado',
  'Pessoa do ano, segundo a própria pessoa',
  'Saúde: dormir às 4h e viver pra contar',
];

export const capa = mediaCommand({
  name: 'capa',
  aliases: ['revista'],
  usage: '[@fulano]',
  description: 'capa de revista com a foto da pessoa',
  groupOnly: true,
  async run(ctx) {
    const found = await findPortrait(ctx);
    if (!found.member) return ctx.reply(found.problem);
    const { member, photo, name } = found;
    const title = (await groupName(ctx.sock, ctx.chatId)) ?? 'Zoeira';
    const headlines = [0, 1, 2].map(() => pick(ctx.chatId, 'manchetes', HEADLINES));
    const image = await oneAtATime(() => magazineCover(photo, title, name, headlines));
    await ctx.send({ image, caption: `📰 ${tag(member)} saiu na capa!`, mentions: [member.jid] });
  },
});
