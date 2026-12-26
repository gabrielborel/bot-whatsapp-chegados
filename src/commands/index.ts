import type { Command } from '../types.js';
import { blackjack, parar, pedir } from './blackjack.js';
import { aviator, cara, cassino, coroa, corrida, moeda, ppt, roleta, slot } from './casino.js';
import { aceitar, duelo, recusar } from './duel.js';
import { daily, pix, ricos, saldo, trabalhar } from './economy.js';
import { casal, chance, medidores, mefora, meterCommands, mevolta, quem, ship, zoeira } from './fun.js';
import { adedonha, anagrama, bandeira, charada, forca, matematica, quiz, rankjogos, velha } from './games.js';
import { menu } from './menu.js';
import { ping } from './ping.js';
import { perfil } from './profile.js';
import { dnv } from './repeat.js';
import { raspadinha } from './scratch.js';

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
  roleta,
  blackjack,
  pedir,
  corrida,
  ppt,
  raspadinha,
  dnv,
  duelo,
  aceitar,
  recusar,
  saldo,
  daily,
  trabalhar,
  pix,
  ricos,
  quiz,
  forca,
  anagrama,
  bandeira,
  matematica,
  charada,
  adedonha,
  velha,
  parar,
  rankjogos,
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
