import type { Command } from '../types.js';
import { aviator, cara, cassino, coroa, dnv, moeda, slot } from './casino.js';
import { aceitar, duelo, recusar } from './duel.js';
import { daily, pix, ricos, saldo, trabalhar } from './economy.js';
import { casal, chance, medidores, mefora, meterCommands, mevolta, quem, ship, zoeira } from './fun.js';
import { menu } from './menu.js';
import { ping } from './ping.js';
import { perfil } from './profile.js';

/** Para criar um comando: exporte de um arquivo desta pasta e ponha nesta lista. */
export const commands: Command[] = [
  ...meterCommands,
  medidores,
  perfil,
  ship,
  casal,
  chance,
  quem,
  cassino,
  cara,
  coroa,
  moeda,
  slot,
  aviator,
  dnv,
  duelo,
  aceitar,
  recusar,
  saldo,
  daily,
  trabalhar,
  pix,
  ricos,
  menu,
  ping,
  mefora,
  mevolta,
  zoeira,
];

const registry = new Map<string, Command>();
for (const command of commands) {
  for (const name of [command.name, ...(command.aliases ?? [])]) {
    if (registry.has(name)) throw new Error(`Comando duplicado: ${name}`);
    registry.set(name, command);
  }
}

export const findCommand = (name: string) => registry.get(name);
