/** Minúsculas e sem acento, para comparar o que as pessoas digitam. */
export const simplify = (value: string): string => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();

/** O que foi digitado depois do comando, com maiúsculas e quebras de linha. */
export const restOf = (text: string): string => text.slice(1).trim().replace(/^\S+\s*/, '');
