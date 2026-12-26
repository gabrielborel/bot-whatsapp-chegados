import { downloadMediaMessage, extractMessageContent, type proto, type WAMessage } from 'baileys';
import { pino } from 'pino';
import { getContextInfo } from '../context.js';
import type { Context } from '../types.js';

const MAX_BYTES = 20 * 1024 * 1024;
const logger = pino({ level: 'silent' });

export type MediaType = 'image' | 'video' | 'sticker';
interface Found {
  type: MediaType;
  message: WAMessage;
  size: number;
}

/** Foto, vídeo ou figurinha da própria mensagem, ou da mensagem respondida. */
export function findMedia(ctx: Context): Found | 'viewOnce' | undefined {
  const own = mediaIn(ctx.msg.message);
  if (own) return own === 'viewOnce' ? own : { ...own, message: ctx.msg };

  const info = getContextInfo(ctx.msg);
  const quoted = mediaIn(info?.quotedMessage);
  if (!quoted || quoted === 'viewOnce') return quoted;
  return { ...quoted, message: { key: { remoteJid: ctx.chatId, id: info!.stanzaId, participant: info!.participant }, message: info!.quotedMessage } as WAMessage };
}

function mediaIn(message: proto.IMessage | null | undefined): Omit<Found, 'message'> | 'viewOnce' | undefined {
  const content = extractMessageContent(message);
  const found = (['image', 'video', 'sticker'] as const).find((type) => content?.[`${type}Message`]);
  if (!found) return;
  // Quem mandou para ver uma vez não quer que a mídia fique no grupo.
  if (isViewOnce(message)) return 'viewOnce';
  return { type: found, size: Number(content![`${found}Message`]!.fileLength ?? 0) };
}

function isViewOnce(message: proto.IMessage | null | undefined): boolean {
  if (!message) return false;
  if (message.viewOnceMessage || message.viewOnceMessageV2 || message.viewOnceMessageV2Extension) return true;
  if (message.ephemeralMessage) return isViewOnce(message.ephemeralMessage.message);
  return Boolean(message.imageMessage?.viewOnce || message.videoMessage?.viewOnce);
}

/** `undefined` se o arquivo for grande demais. */
export async function download(ctx: Context, { message, size }: Found): Promise<Buffer | undefined> {
  if (size > MAX_BYTES) return;
  return downloadMediaMessage(message, 'buffer', {}, { logger, reuploadRequest: ctx.sock.updateMediaMessage });
}

/** Foto de perfil. `undefined` se a pessoa não tem, ou não deixa o bot ver. */
export async function profilePicture(ctx: Context, jid: string): Promise<Buffer | undefined> {
  const url = await ctx.sock.profilePictureUrl(jid, 'image').catch(() => undefined);
  if (!url) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
  return response?.ok ? Buffer.from(await response.arrayBuffer()) : undefined;
}
