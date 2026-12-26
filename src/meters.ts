import { createHash } from 'node:crypto';

export interface Meter {
  /** Nome do comando, sem acento. */
  name: string;
  label: string;
  emoji: string;
  /** Título de quem fica em primeiro no dia. */
  award: string;
  aliases?: string[];
}

/** Para criar um medidor, basta uma linha. Ele ganha `/nome` e `/ranknome`. */
export const meters: Meter[] = [
  { name: 'gay', label: 'Gay', emoji: '🏳️‍🌈', award: 'Mais gay' },
  { name: 'hetero', label: 'Hétero', emoji: '🚹', award: 'Mais hétero' },
  { name: 'corno', label: 'Corno', emoji: '🤘', award: 'Mais corno', aliases: ['corna'] },
  { name: 'gado', label: 'Gado', emoji: '🐂', award: 'Mais gado', aliases: ['gada'] },
  { name: 'gostoso', label: 'Gostoso', emoji: '🔥', award: 'Mais gostoso', aliases: ['gostosa'] },
  { name: 'feio', label: 'Feio', emoji: '👹', award: 'Mais feio', aliases: ['feia'] },
  { name: 'mito', label: 'Mito', emoji: '😎', award: 'Maior mito' },
  { name: 'chato', label: 'Chato', emoji: '🥱', award: 'Mais chato', aliases: ['chata'] },
  { name: 'pinguco', label: 'Pinguço', emoji: '🍺', award: 'Mais pinguço', aliases: ['pinguca'] },
  { name: 'caloteiro', label: 'Caloteiro', emoji: '💸', award: 'Mais caloteiro', aliases: ['caloteira'] },
  { name: 'furao', label: 'Furão', emoji: '🏃', award: 'Mais furão', aliases: ['furona'] },
  { name: 'fominha', label: 'Fominha', emoji: '⚽', award: 'Mais fominha' },
  { name: 'ditador', label: 'Ditador', emoji: '🫡', award: 'Mais ditador', aliases: ['ditadora'] },
  { name: 'nazista', label: 'Nazista', emoji: '🤨', award: 'Mais nazista' },
  { name: 'psicopata', label: 'Psicopata', emoji: '🔪', award: 'Mais psicopata' },
  { name: 'golpista', label: 'Golpista', emoji: '🎣', award: 'Mais golpista' },
  { name: 'foragido', label: 'Foragido', emoji: '🚔', award: 'Mais foragido', aliases: ['foragida'] },
];

/** Número fixo em [0, 1) para as mesmas partes. Parece sorteio, mas repetir não muda. */
export function fixedRandom(...parts: string[]): number {
  return createHash('sha256').update(parts.join('|')).digest().readUInt32BE(0) / 2 ** 32;
}

export const toPercent = (value: number): number => Math.floor(value * 101);

/** Pontuação da pessoa no dia. Rank e porcentagem saem daqui, então sempre batem. */
export const scoreOf = (group: string, user: string, meter: string, day: string): number =>
  fixedRandom(group, user, meter, day);
