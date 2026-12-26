import type { Command } from '../types.js';
import { inativos, level, rank } from './activity.js';
import { blackjack, parar, pedir } from './blackjack.js';
import { aviator, cara, cassino, coroa, corrida, moeda, ppt, roleta, slot } from './casino.js';
import { aceitar, duelo, recusar } from './duel.js';
import { daily, pix, ricos, saldo, trabalhar } from './economy.js';
import { casal, chance, medidores, mefora, meterCommands, mevolta, quem, ship, zoeira } from './fun.js';
import { adedonha, anagrama, bandeira, charada, forca, matematica, quiz, rankjogos, velha } from './games.js';
import { casais, casar, divorciar } from './marriage.js';
import { capa, craque, emojimix, figurinha, toimg, ttp } from './media.js';
import { menu } from './menu.js';
import {
  adv,
  antiflood,
  antilink,
  ban,
  bemvindo,
  bloqcmd,
  desbloqcmd,
  desmute,
  marcar,
  mute,
  perdoar,
  regras,
} from './moderation.js';
import { ping } from './ping.js';
import { perfil } from './profile.js';
import { dnv } from './repeat.js';
import { raspadinha } from './scratch.js';
import { amigosecreto, meuamigo } from './secret-friend.js';
import {
  cantada,
  conselho,
  dado,
  desafio,
  escolher,
  eununca,
  fato,
  interacoes,
  interactionCommands,
  numero,
  pergunta,
  piada,
  roletarussa,
  sorteio,
  verdade,
  vod,
} from './social.js';
import { afk, enquete, lembrete, lembretes, lista, naovou, niver, nivers, vou } from './utilities.js';

/** Para criar um comando: exporte de um arquivo desta pasta e ponha nesta lista. */
export const commands: Command[] = [
  ...meterCommands,
  medidores,
  perfil,
  ship,
  casal,
  chance,
  quem,
  ...interactionCommands,
  interacoes,
  pergunta,
  piada,
  cantada,
  conselho,
  fato,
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
  casar,
  divorciar,
  casais,
  vod,
  verdade,
  desafio,
  eununca,
  roletarussa,
  amigosecreto,
  meuamigo,
  figurinha,
  toimg,
  ttp,
  emojimix,
  craque,
  capa,
  lista,
  vou,
  naovou,
  lembrete,
  lembretes,
  niver,
  nivers,
  enquete,
  afk,
  regras,
  bemvindo,
  marcar,
  ban,
  adv,
  perdoar,
  mute,
  desmute,
  antilink,
  antiflood,
  bloqcmd,
  desbloqcmd,
  menu,
  rank,
  level,
  inativos,
  aceitar,
  recusar,
  sorteio,
  escolher,
  dado,
  numero,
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
