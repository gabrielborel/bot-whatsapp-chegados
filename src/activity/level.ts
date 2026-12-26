const TITLES: [number, string][] = [
  [0, 'Fantasma'],
  [1, 'Leitor de tela'],
  [5, 'Figurante'],
  [10, 'Fala pouco'],
  [15, 'Resenheiro'],
  [20, 'Tagarela'],
  [30, 'Dono do grupo'],
  [40, 'Desempregado'],
  [50, 'Lenda'],
];

/** Mensagens para chegar em um nível: 10, 30, 60, 100... */
export const messagesFor = (level: number): number => 5 * level * (level + 1);
export const levelOf = (messages: number): number => Math.floor((Math.sqrt(1 + (4 * messages) / 5) - 1) / 2);
export const titleOf = (level: number): string => TITLES.filter(([min]) => level >= min).at(-1)![1];
