import 'dotenv/config';

const digits = (value: string | undefined) => (value ?? '').replace(/\D/g, '');

export const config = {
  prefix: process.env.PREFIX?.trim() || '!',
  phoneNumber: digits(process.env.PHONE_NUMBER),
  ownerNumber: digits(process.env.OWNER_NUMBER),
  databasePath: process.env.DATABASE_PATH?.trim() || 'data/bot.db',
  /** IDs das conversas onde o bot responde. Vazio: nenhuma. `*`: todas. */
  allowedChats: new Set((process.env.ALLOWED_CHATS ?? '').split(',').map((id) => id.trim()).filter(Boolean)),
};
