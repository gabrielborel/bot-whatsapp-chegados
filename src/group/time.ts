import { today } from '../db.js';
import { simplify } from '../text.js';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const UNITS: Record<string, number> = { m: MINUTE, min: MINUTE, h: HOUR, d: DAY };

/** `10m`, `2h` ou `1d` em milissegundos. */
export function parseDuration(value: string | undefined): number | undefined {
  const match = /^(\d{1,5})(m|min|h|d)$/.exec(value ?? '');
  return match && Number(match[1]) > 0 ? Number(match[1]) * UNITS[match[2]!]! : undefined;
}

export function formatDuration(ms: number): string {
  if (ms < MINUTE) return 'menos de 1 min';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min`;
  const [hours, minutes] = [Math.floor(ms / HOUR), Math.floor((ms % HOUR) / MINUTE)];
  if (ms < DAY) return minutes ? `${hours}h${String(minutes).padStart(2, '0')}` : `${hours}h`;
  const days = Math.floor(ms / DAY);
  return days === 1 ? '1 dia' : `${days} dias`;
}

/** Dia e mês, como `25/12`, no formato `12-25`. */
export function parseDayMonth(value: string | undefined): string | undefined {
  const match = /^(\d{1,2})\/(\d{1,2})$/.exec(value ?? '');
  if (!match) return;
  const day = `${match[2]!.padStart(2, '0')}-${match[1]!.padStart(2, '0')}`;
  // 2024 é bissexto, então 29/02 vale.
  return isRealDay(`2024-${day}`) ? day : undefined;
}

function isRealDay(day: string): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

/** O Brasil não tem horário de verão desde 2019. */
const inBrasilia = (day: string, time: string) => Date.parse(`${day}T${time}:00-03:00`);

const FILLER = new Set(['em', 'as', 'dia', 'daqui', 'a']);
const DEFAULT_TIME = '09:00';

/**
 * Lê quando é o lembrete no começo do texto: `10m`, `18:30`, `amanhã 9:00`, `25/12` ou `25/12 18:30`.
 * `used` é quantas palavras fazem parte da data.
 */
export function parseWhen(words: string[]): { at: number; used: number } | undefined {
  const now = Date.now();
  let i = 0;
  while (FILLER.has(simplify(words[i] ?? ''))) i++;

  const duration = parseDuration(simplify(words[i] ?? ''));
  if (duration) return { at: now + duration, used: i + 1 };

  const isTomorrow = simplify(words[i] ?? '') === 'amanha';
  const dayMonth = parseDayMonth(words[i]);
  if (isTomorrow || dayMonth) i++;
  while (FILLER.has(simplify(words[i] ?? '')) && parseTime(words[i + 1])) i++;
  const time = parseTime(words[i]);
  if (time) i++;

  if (dayMonth) {
    const year = Number(today().slice(0, 4));
    // 29/02 pode não existir neste ano nem no próximo.
    const at = [year, year + 1]
      .map((y) => `${y}-${dayMonth}`)
      .filter(isRealDay)
      .map((day) => inBrasilia(day, time ?? DEFAULT_TIME))
      .find((value) => value > now);
    return at ? { at, used: i } : undefined;
  }
  if (isTomorrow) return { at: inBrasilia(today(new Date(now + DAY)), time ?? DEFAULT_TIME), used: i };
  if (!time) return;
  const at = inBrasilia(today(), time);
  return { at: at > now ? at : at + DAY, used: i };
}

/** `18:30`, `9:00` ou `18h30`. */
function parseTime(value: string | undefined): string | undefined {
  const match = /^(\d{1,2})[:h](\d{2})$/.exec(value ?? '');
  return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? `${match[1]!.padStart(2, '0')}:${match[2]}` : undefined;
}

const whenFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
/** Como `25/12 às 18:30`. */
export const formatWhen = (at: number): string => whenFormat.format(at).replace(', ', ' às ');
