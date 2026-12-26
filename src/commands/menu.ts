import { config } from '../config.js';
import type { Category, Command } from '../types.js';
import { commands } from './index.js';

const CATEGORIES: Record<Category, string> = {
  zoeira: '🤪 Zoeira',
  cassino: '🎰 Cassino',
  jogos: '🎮 Jogos',
  social: '💍 Social',
  figurinhas: '🖼️ Figurinhas',
  grupo: '📌 Grupo',
  admin: '👮 Admin',
  geral: '⚙️ Geral',
};

const isCategory = (value: string | undefined): value is Category => value !== undefined && Object.hasOwn(CATEGORIES, value);
const visible = (category: Category) => commands.filter((c) => c.category === category && !c.hidden);

export const menu: Command = {
  name: 'menu',
  aliases: ['help', 'ajuda', 'comandos'],
  usage: '[categoria]',
  description: 'mostra os comandos',
  category: 'geral',
  async run(ctx) {
    const p = config.prefix;
    const [category] = ctx.args;
    if (isCategory(category)) {
      const lines = visible(category).map((c) => `*${p}${[c.name, c.usage].filter(Boolean).join(' ')}*\n${c.description}`);
      return ctx.reply([`*${CATEGORIES[category]}*`, ...lines].join('\n\n'));
    }

    const names = Object.keys(CATEGORIES) as Category[];
    const sections = names.map((name) => `*${CATEGORIES[name]}*\n${visible(name).map((c) => p + c.name).join('  ')}`);
    await ctx.reply(
      ['🤖 *Menu*', ...sections, `Pra ver como usa: ${names.map((name) => `*${p}menu ${name}*`).join(', ')}`].join('\n\n'),
    );
  },
};
