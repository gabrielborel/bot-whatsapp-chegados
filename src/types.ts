import type { WAMessage, WASocket } from 'baileys';

export interface Context {
  sock: WASocket;
  msg: WAMessage;
  /** Grupo ou conversa privada onde a mensagem chegou. */
  chatId: string;
  /** Quem mandou. Pode ser um LID (`...@lid`) em vez do número. */
  senderId: string;
  isGroup: boolean;
  /** Texto original, com prefixo e maiúsculas preservadas. */
  text: string;
  /** Nome digitado, em minúsculas (pode ser um alias). */
  commandName: string;
  /** Argumentos em minúsculas. */
  args: string[];
  reply(text: string): Promise<void>;
}

export interface Command {
  name: string;
  aliases?: string[];
  description: string;
  groupOnly?: boolean;
  /** Tempo que o usuário espera após este comando. Padrão: 3s. */
  cooldownMs?: number;
  run(ctx: Context): Promise<void>;
}
