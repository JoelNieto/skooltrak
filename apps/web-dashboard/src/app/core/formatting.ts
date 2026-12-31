/// <reference lib="es2021.intl" />
import { LanguageFormats } from '@/shared';

/**
 * LOC-001: what the web dashboard needs around `formatsFor`. Dates, times, numbers and money shown to a
 * person come from `Formats` or its pipes; these only compose them.
 */

/**
 * The `YYYY-MM-DD` key of an instant in a time zone (the reader's without one). A value to compare or send,
 * never text shown to a person, so it does not depend on the language.
 */
export function isoDayIn(date: Date, timeZone?: string): string {
  // eslint-disable-next-line no-restricted-syntax -- an ISO key, not a date shown to a person
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * What a `datetime-local` field holds (`YYYY-MM-DDTHH:mm`) for an instant on the clock of a time zone.
 * A value to compare or send, never text shown to a person. The other way round is the API's job.
 */
export function wallClockIn(date: Date, timeZone: string): string {
  // eslint-disable-next-line no-restricted-syntax -- an ISO key, not a date shown to a person
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${isoDayIn(date, timeZone)}T${part('hour')}:${part('minute')}`;
}

/** The time zone the reader's computer is set to. */
export function readerTimeZone(): string {
  // eslint-disable-next-line no-restricted-syntax -- reads a setting, formats nothing
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Ends a sentence with one period: a Spanish time already ends in one ("9:00 a. m."). */
export const sentence = (text: string) => (text.endsWith('.') ? text : `${text}.`);

/** "Hoy" / "Today". */
export const todayWord = (formats: LanguageFormats) => formats.dayLabel(new Date());

/** "las 8:40 a. m.", or "la 1:00 p. m." for one o'clock: a time inside a Spanish sentence ("hasta las…"). */
export function theTime(formats: LanguageFormats, time: string): string {
  return `${Number(time.slice(0, 2)) % 12 === 1 ? 'la' : 'las'} ${formats.clock(time)}`;
}

/** "a las 8:40 a. m.", or "a la 1:00 p. m.". */
export const atTime = (formats: LanguageFormats, time: string) => `a ${theTime(formats, time)}`;

/** "7:00–7:45 a. m.": a range inside a narrow schedule block, naming the half of the day once when shared. */
export function clockRange(formats: LanguageFormats, start: string, end: string): string {
  const from = formats.clock(start);
  const to = formats.clock(end);
  const sameHalf = Number(start.slice(0, 2)) < 12 === Number(end.slice(0, 2)) < 12;
  return `${sameHalf ? from.slice(0, from.indexOf('\u00a0')) : from}–${to}`;
}

/** "340 KB", "2.4 MB": a file's size. */
export function fileSize(formats: LanguageFormats, bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unit = Math.floor(Math.log(bytes) / Math.log(1024));
  const value = bytes / Math.pow(1024, unit);
  const decimals = value >= 10 || unit === 0 ? 0 : 1;
  return `${formats.number(value, { minFractionDigits: decimals, maxFractionDigits: decimals })} ${units[unit]}`;
}

/** A score or an average, always with one decimal: "4.0". */
export const oneDecimal = (formats: LanguageFormats, value: number) =>
  formats.number(value, { minFractionDigits: 1, maxFractionDigits: 1 });

/** "A", "A y B", "A, B y C" in the reader's language. */
export function listOf(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}
