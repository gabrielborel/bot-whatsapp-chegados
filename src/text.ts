/** Minúsculas e sem acento, para comparar o que as pessoas digitam. */
export const simplify = (value: string): string => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
