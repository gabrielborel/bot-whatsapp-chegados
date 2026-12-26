import { config } from '../config.js';
import type { Command } from '../types.js';
import { commands } from './index.js';

export const menu: Command = {
  name: 'menu',
  aliases: ['help', 'ajuda'],
  description: 'mostra os comandos',
  async run(ctx) {
    const lines = commands.map((c) => `*${config.prefix}${[c.name, c.usage].filter(Boolean).join(' ')}*: ${c.description}`);
    await ctx.reply(['🤖 *Comandos*', '', ...lines].join('\n'));
  },
};
