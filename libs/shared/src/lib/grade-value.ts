import type { FormatLanguage } from './formats';

/**
 * ASM-001 BR .2: what a gradebook cell may hold. Shared by the API (refuses a save) and the grid
 * (flags the cell as the teacher types). `EX`, any case, excuses the student (BR .3).
 */

export interface GradeScale {
  minimum: number;
  maximum: number;
}

/** Why a cell is refused, in each language: the API's per-cell reasons and the grid's. */
const CELL_TEXTS = {
  es: { notANumber: 'Escribe un número', oneDecimal: 'Máximo un decimal', between: (min: string, max: string) => `Entre ${min} y ${max}` },
  en: { notANumber: 'Enter a number', oneDecimal: 'One decimal at most', between: (min: string, max: string) => `Between ${min} and ${max}` },
} satisfies Record<FormatLanguage, object>;

export const NOT_A_NUMBER = CELL_TEXTS.es.notANumber;
export const ONE_DECIMAL = CELL_TEXTS.es.oneDecimal;
export const outOfRange = (scale: GradeScale, language: FormatLanguage = 'es') =>
  CELL_TEXTS[language].between(formatScore(scale.minimum), formatScore(scale.maximum));

/** Why a score is not valid on the scale, or null when it is: within [minimum, maximum], one decimal at most. */
export function scoreError(score: number, scale: GradeScale, language: FormatLanguage = 'es'): string | null {
  if (!Number.isFinite(score)) return CELL_TEXTS[language].notANumber;
  if (score < scale.minimum || score > scale.maximum) return outOfRange(scale, language);
  if (Math.abs(score * 10 - Math.round(score * 10)) > 1e-9) return CELL_TEXTS[language].oneDecimal;
  return null;
}

/**
 * ACA-004 BR .15: `minimum + (maximum − minimum) × points ÷ total`, to one decimal, halves up, on the
 * scale; null when there is no total. It is worked out in whole numbers (points in tenths, the scale in
 * hundredths), so that no 3.35 turns into 3.3. Where an end of the scale has two decimals, the result is
 * the nearest one-decimal value inside it.
 */
export function gradeFromPoints(points: number, total: number, { minimum, maximum }: GradeScale): number | null {
  const whole = Math.round(total * 10);
  if (whole <= 0) return null;
  const low = Math.round(minimum * 100);
  const high = Math.round(maximum * 100);
  // The grade in tenths is `dividend / divisor`.
  const dividend = low * whole + (high - low) * Math.round(points * 10);
  const divisor = 10 * whole;
  const tenths = Math.floor((2 * dividend + divisor) / (2 * divisor));
  return Math.min(Math.max(tenths, Math.ceil(low / 10)), Math.floor(high / 10)) / 10;
}

/** What the teacher types to excuse a student (BR .3). */
export const EXCUSED_TEXT = 'EX';

export type ParsedCell =
  | { score: number | null; excused: boolean; error: null }
  | { score: null; excused: false; error: string };

/** Reads what the teacher typed: empty is no score; `EX` excuses; `4,5` and `4.5` are the same. */
export function parseCell(text: string, scale: GradeScale, language: FormatLanguage = 'es'): ParsedCell {
  const value = text.trim().replace(',', '.');
  if (value === '') return { score: null, excused: false, error: null };
  if (value.toUpperCase() === EXCUSED_TEXT) return { score: null, excused: true, error: null };
  if (!/^[-+]?\d+(\.\d+)?$/.test(value) && !/^[-+]?\.\d+$/.test(value)) return { score: null, excused: false, error: CELL_TEXTS[language].notANumber };
  const score = Number(value);
  const error = scoreError(score, scale, language);
  return error ? { score: null, excused: false, error } : { score, excused: false, error: null };
}

/** `4` → "4", `4.5` → "4.5"; how a saved score is shown in an input. */
export function formatScore(score: number): string {
  return String(Math.round(score * 10) / 10);
}
