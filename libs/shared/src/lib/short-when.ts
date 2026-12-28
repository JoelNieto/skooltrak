import { FormatLanguage, formatsFor } from './formats';
import { clockText } from './parent-courses';

/*
 * Each helper takes an optional `language` last (LOC-001). Without it the output is the phone app's Spanish,
 * unchanged; with it, the web dashboard's formats (`formatsFor`).
 */

const TIME = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('es', { weekday: 'short' });
const DAY_MONTH = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

const LONG_DAY = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });

const DATE = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const clean = (s: string) => s.replace('.', '');

/** "9:42 a. m." in the reader's time zone (non-breaking spaces, so a time never wraps inside itself). */
export function timeText(iso: string, language?: FormatLanguage): string {
  if (language) return formatsFor(language).time(iso);
  const at = new Date(iso);
  return clockText(`${at.getHours()}:${at.getMinutes()}`);
}

export interface ShortWhenOptions {
  /** Say "Ayer" for yesterday instead of its weekday (the web list does; the phone list doesn't). */
  yesterday?: boolean;
  /** Today's time as "9:42 a. m." (non-breaking spaces) instead of the locale's "9:42". */
  hour12?: boolean;
}

/**
 * A list row's time, as short as it can be, in the reader's time zone: the time today, "Ayer" (with
 * `yesterday`), the weekday within the last 6 days ("lun"), then "28 nov" and, for another year,
 * "28 nov 2025".
 */
export function shortWhen(
  iso: string,
  now: Date = new Date(),
  options: ShortWhenOptions = {},
  language?: FormatLanguage,
): string {
  // With a language the time is always 12-hour: `hour12` only matters without one.
  if (language) return formatsFor(language).shortWhen(iso, now, options);
  const at = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) {
    return options.hour12 ? timeText(iso) : TIME.format(at);
  }
  if (days === 1 && options.yesterday) return 'Ayer';
  if (days < 7) return clean(WEEKDAY.format(at));
  if (at.getFullYear() === now.getFullYear()) return clean(DAY_MONTH.format(at));
  return clean(DAY_MONTH_YEAR.format(at));
}

/** The label between days of a conversation: "Hoy", "Ayer", "Lunes, 1 de diciembre". */
export function dayLabel(iso: string, now: Date = new Date(), language?: FormatLanguage): string {
  if (language) return formatsFor(language).dayLabel(iso, now);
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  const label = LONG_DAY.format(new Date(iso));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "8 dic 2026": the full date in Spanish, as the phone's Detalles shows it. */
export function dateText(iso: string, language?: FormatLanguage): string {
  if (language) return formatsFor(language).date(iso);
  return DATE.format(new Date(iso));
}
