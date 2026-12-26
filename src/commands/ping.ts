import { toNumber } from 'baileys';
import type { Command } from '../types.js';

export const ping: Command = {
  name: 'ping',
  description: 'vê se o bot tá vivo',
  category: 'geral',
  async run(ctx) {
    // O WhatsApp só informa o horário em segundos, então o valor é aproximado.
    const latency = Math.max(0, Date.now() - toNumber(ctx.msg.messageTimestamp) * 1000);
    await ctx.reply(`pong 🏓 (${latency}ms)`);
  },
};
