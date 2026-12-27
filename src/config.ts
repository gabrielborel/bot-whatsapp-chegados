import 'dotenv/config';

const digits = (value: string | undefined) => (value ?? '').replace(/\D/g, '');

const prefixes = process.env.PREFIX?.replace(/\s/g, '') || '/!';

export const config = {
  /** Cada caractere é um prefixo aceito. */
  prefixes: new Set(prefixes),
  /** O primeiro, usado nos exemplos que o bot mostra. */
  prefix: [...prefixes][0]!,
  phoneNumber: digits(process.env.PHONE_NUMBER),
  ownerNumber: digits(process.env.OWNER_NUMBER),
  /** Pasta da sessão do WhatsApp. */
  authPath: process.env.AUTH_PATH?.trim() || 'auth',
  /** Código de saída quando o WhatsApp encerra a sessão. O serviço em `deploy/` não reinicia o bot com o 2. */
  logoutExitCode: Number(process.env.LOGOUT_EXIT_CODE?.trim() || 2),
  databasePath: process.env.DATABASE_PATH?.trim() || 'data/bot.db',
  /** IDs das conversas onde o bot responde. Vazio: nenhuma. `*`: todas. */
  allowedChats: new Set((process.env.ALLOWED_CHATS ?? '').split(',').map((id) => id.trim()).filter(Boolean)),
};
