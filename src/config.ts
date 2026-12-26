import 'dotenv/config';

const digits = (value: string | undefined) => (value ?? '').replace(/\D/g, '');

export const config = {
  prefix: process.env.PREFIX?.trim() || '!',
  phoneNumber: digits(process.env.PHONE_NUMBER),
  ownerNumber: digits(process.env.OWNER_NUMBER),
};
