import { jidDecode, jidNormalizedUser, type GroupMetadata, type GroupParticipant, type WASocket } from 'baileys';
import { config } from './config.js';
import { store } from './db.js';

const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { expires: number; metadata: Promise<GroupMetadata> }>();

export interface Member {
  /** Mesmo formato do `senderId`: LID quando existe, senão o número. */
  id: string;
  /** ID que o grupo usa. É o que vai na menção. */
  jid: string;
  isAdmin: boolean;
  /** A pessoa pediu para ficar fora da zoeira. */
  hidden: boolean;
  isBot: boolean;
}

function getMetadata(sock: WASocket, chatId: string): Promise<GroupMetadata> {
  const cached = cache.get(chatId);
  if (cached && cached.expires > Date.now()) return cached.metadata;

  const metadata = sock.groupMetadata(chatId);
  const entry = { expires: Date.now() + CACHE_MS, metadata };
  cache.set(chatId, entry);
  metadata.catch(() => {
    if (cache.get(chatId) === entry) cache.delete(chatId);
  });
  return metadata;
}

/** Para o Baileys não buscar o grupo inteiro a cada mensagem enviada. */
export async function cachedMetadata(chatId: string): Promise<GroupMetadata | undefined> {
  const cached = cache.get(chatId);
  return cached && cached.expires > Date.now() ? cached.metadata.catch(() => undefined) : undefined;
}

/** Chamar quando o grupo muda (alguém entra, sai ou vira admin). */
export const forgetGroup = (chatId: string | undefined): void => {
  if (chatId) cache.delete(chatId);
};

/** `undefined` se o bot não está mais no grupo. */
export const groupName = (sock: WASocket, chatId: string): Promise<string | undefined> =>
  getMetadata(sock, chatId).then(({ subject }) => subject, () => undefined);

export async function getMembers(sock: WASocket, chatId: string) {
  const { participants, subject } = await getMetadata(sock, chatId);
  const hidden = store.hiddenUsers(chatId);
  const byAnyId = new Map<string, Member>();

  const all = participants.map((participant) => {
    const ids = idsOf(participant);
    const id = ids.find((jid) => jid.endsWith('@lid')) ?? ids[0]!;
    const member: Member = {
      id,
      jid: ids[0]!,
      isAdmin: Boolean(participant.admin),
      hidden: hidden.has(id),
      isBot: false,
    };
    for (const jid of ids) byAnyId.set(jid, member);
    return member;
  });

  for (const [jid, member] of byAnyId) if (isBot(sock, jid)) member.isBot = true;

  const find = (jid: string) => byAnyId.get(jidNormalizedUser(jid));
  return {
    subject,
    all,
    /** O próprio bot, mesmo quando roda no número do dono. */
    bot: [sock.user?.id, sock.user?.lid].map((id) => id && find(id)).find((member) => typeof member === 'object'),
    /** Quem pode ser sorteado. */
    players: all.filter((member) => !member.isBot && !member.hidden),
    find,
  };
}

/** Se o bot roda no número do dono, ele conta como uma pessoa do grupo. */
export const isBot = (sock: WASocket, jid: string): boolean =>
  !ownerIsBot(sock) && [sock.user?.id, sock.user?.lid].some((id) => id && jidNormalizedUser(id) === jidNormalizedUser(jid));

const idsOf = (participant: GroupParticipant): string[] =>
  [participant.id, participant.lid, participant.phoneNumber].filter(Boolean).map((jid) => jidNormalizedUser(jid));

/** Texto da menção. O WhatsApp troca pelo nome se o ID também for em `mentions`. */
export const tag = (member: Member): string => `@${member.jid.split('@')[0]}`;

export function ownerIsBot(sock: WASocket): boolean {
  const botNumber = jidDecode(sock.user?.id)?.user;
  return Boolean(botNumber && config.ownerNumber) && withoutNinthDigit(botNumber!) === withoutNinthDigit(config.ownerNumber);
}

/** Muitos celulares brasileiros aparecem no WhatsApp sem o 9 na frente. */
function withoutNinthDigit(phone: string): string {
  return phone.replace(/^(55\d{2})9(\d{8})$/, '$1$2');
}
