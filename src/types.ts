import type { AnyMessageContent, WAMessage, WASocket } from 'baileys';

export type Category = 'zoeira' | 'cassino' | 'jogos' | 'social' | 'figurinhas' | 'grupo' | 'admin' | 'geral';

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
  /** Nome digitado, em minúsculas e sem acento (pode ser um alias). */
  commandName: string;
  /** Argumentos em minúsculas. */
  args: string[];
  /** IDs das pessoas marcadas, na ordem. */
  mentioned: string[];
  /** Autor da mensagem respondida, se o comando foi uma resposta a alguém (não ao bot). */
  quotedSender?: string;
  /** Para marcar alguém, o texto precisa ter `@id` e o ID completo ir em `mentions`. */
  reply(text: string, mentions?: string[]): Promise<void>;
  /** Responde com qualquer coisa que não seja só texto, como figurinha ou foto. */
  send(content: AnyMessageContent): Promise<void>;
  /** Reage à mensagem com um emoji. */
  react(emoji: string): Promise<void>;
  /** Enquete em que cada pessoa escolhe uma opção. */
  poll(question: string, options: string[]): Promise<void>;
}

export interface Command {
  name: string;
  aliases?: string[];
  /** Argumentos mostrados no menu, como `<valor>`. */
  usage?: string;
  description: string;
  category: Category;
  groupOnly?: boolean;
  /** Quem pode usar o comando no privado mesmo que a conversa não esteja em `ALLOWED_CHATS`. */
  allowInPrivate?(userId: string): boolean;
  /** Não aparece no menu. */
  hidden?: boolean;
  /** Tempo que o usuário espera após este comando. Padrão: 3s. */
  cooldownMs?: number;
  run(ctx: Context): Promise<void>;
}
