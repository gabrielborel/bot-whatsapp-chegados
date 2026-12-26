import type { WAMessage, WASocket } from 'baileys';

export interface Context {
  sock: WASocket;
  msg: WAMessage;
  /** Grupo ou conversa privada onde a mensagem chegou. */
  chatId: string;
  /** Quem mandou. É o LID (`...@lid`) sempre que o WhatsApp informa, senão o número. */
  senderId: string;
  /** Nome do perfil de quem mandou. Pode vir vazio. */
  senderName: string;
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
  /** Argumentos mostrados no menu, como `<valor>`. */
  usage?: string;
  description: string;
  groupOnly?: boolean;
  /** Tempo que o usuário espera após este comando. Padrão: 3s. */
  cooldownMs?: number;
  run(ctx: Context): Promise<void>;
}
