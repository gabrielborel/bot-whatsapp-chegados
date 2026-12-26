import type { Command } from '../types.js';
import { aviator, moeda, slot } from './casino.js';
import { daily, ricos, saldo } from './economy.js';
import { menu } from './menu.js';
import { ping } from './ping.js';

/** Para criar um comando: um arquivo nesta pasta e uma entrada nesta lista. */
export const commands: Command[] = [ping, menu, daily, saldo, ricos, moeda, slot, aviator];

const registry = new Map<string, Command>();
for (const command of commands) {
  for (const name of [command.name, ...(command.aliases ?? [])]) {
    if (registry.has(name)) throw new Error(`Comando duplicado: ${name}`);
    registry.set(name, command);
  }
}

export const findCommand = (name: string) => registry.get(name);
