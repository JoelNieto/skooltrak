import type { LanguageFormats } from '@/shared';

/** "8.5 / 10": the points got of the points there were. */
export const scoreText = (formats: LanguageFormats, score: number, total: number): string =>
  `${formats.number(score)} / ${formats.number(total)}`;

/** The share of the points got, in whole percent; '' when there were none to get. */
export const scorePercent = (formats: LanguageFormats, score: number, total: number): string =>
  total > 0 ? formats.percent(score / total, { maxFractionDigits: 0 }) : '';
