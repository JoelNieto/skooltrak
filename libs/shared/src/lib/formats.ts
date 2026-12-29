/**
 * LOC-001 BR .7: dates, times, numbers and money in the reader's language. Framework-free, so the web
 * dashboard, the shared components and the helpers next to this file use the same ones. Spanish is `es-PA`,
 * English `en-US`. Times always use the 12-hour clock. The time zone, the currency and the amount never
 * depend on the language.
 *
 * A date is a `Date`, a timestamp or a string. A `YYYY-MM-DD` string is a calendar day: it is never shifted
 * by a time zone. Anything empty or invalid formats as `''`.
 */
export type FormatLanguage = 'es' | 'en';

export type DateInput = string | number | Date | null | undefined;
export type NumberInput = number | string | null | undefined;

export interface DateFormatOptions {
  /** IANA zone (the school's). Without it, the reader's own. Ignored for `YYYY-MM-DD` strings. */
  timeZone?: string | null;
}

export interface NameFormatOptions extends DateFormatOptions {
  width?: 'long' | 'short';
}

export interface NumberFormatOptions {
  minFractionDigits?: number;
  maxFractionDigits?: number;
}

export interface RelativeWhenOptions {
  /** Say "Ayer" / "Yesterday" instead of yesterday's weekday. */
  yesterday?: boolean;
}

export interface LanguageFormats {
  readonly language: FormatLanguage;
  readonly locale: 'es-PA' | 'en-US';
  /** "27 dic 2026" / "Dec 27, 2026" */
  date(value: DateInput, options?: DateFormatOptions): string;
  /** "8:40 a. m." / "8:40 AM" (non-breaking spaces). */
  time(value: DateInput, options?: DateFormatOptions): string;
  /** "27 dic 2026, 8:40 a. m." / "Dec 27, 2026, 8:40 AM" */
  dateTime(value: DateInput, options?: DateFormatOptions): string;
  /** "27 dic" / "Dec 27" */
  dayMonth(value: DateInput, options?: DateFormatOptions): string;
  /** "27 dic, 8:40 a. m." / "Dec 27, 8:40 AM" */
  dayMonthTime(value: DateInput, options?: DateFormatOptions): string;
  /** "27 de diciembre" / "December 27" */
  longDayMonth(value: DateInput, options?: DateFormatOptions): string;
  /** "dom, 27 dic" / "Sun, Dec 27" */
  weekdayDate(value: DateInput, options?: DateFormatOptions): string;
  /** "dom, 27 dic, 8:40 a. m." / "Sun, Dec 27, 8:40 AM" */
  weekdayDateTime(value: DateInput, options?: DateFormatOptions): string;
  /** "domingo, 27 de diciembre" / "Sunday, December 27" */
  fullDay(value: DateInput, options?: DateFormatOptions): string;
  /** "27 de diciembre de 2026" / "December 27, 2026" */
  longDate(value: DateInput, options?: DateFormatOptions): string;
  /** "domingo, 27 de diciembre de 2026" / "Sunday, December 27, 2026" */
  fullDate(value: DateInput, options?: DateFormatOptions): string;
  /** "diciembre" / "December"; short: "dic" / "Dec" */
  monthName(value: DateInput, options?: NameFormatOptions): string;
  /** "diciembre de 2026" / "December 2026"; short: "dic 2026" / "Dec 2026" */
  monthYear(value: DateInput, options?: NameFormatOptions): string;
  /** "domingo" / "Sunday"; short: "dom" / "Sun" */
  weekdayName(value: DateInput, options?: NameFormatOptions): string;
  /** An `HH:mm` (or `HH:mm:ss`) wall-clock time: "8:40 a. m." / "8:40 AM". */
  clock(time: string | null | undefined): string;
  /** "1,234.5" */
  number(value: NumberInput, options?: NumberFormatOptions): string;
  /** A ratio: 0.925 → "92.5%". One decimal at most unless said otherwise. */
  percent(value: NumberInput, options?: Pick<NumberFormatOptions, 'maxFractionDigits'>): string;
  /** "$1,250.00", with the school's currency (USD without one). */
  money(amount: NumberInput, currencyCode?: string | null): string;
  /** "hace un momento", "hace 5 min", "hace 3 h", "hace 2 días" / "just now", "5 min ago", "2 days ago" */
  ago(value: DateInput, now?: Date): string;
  /** Between the days of a conversation: "Hoy", "Ayer", "Domingo, 27 de diciembre". */
  dayLabel(value: DateInput, now?: Date): string;
  /** A list row's time: the time today, "Ayer" (with `yesterday`), "lun" within 6 days, "28 nov", "28 nov 2025". */
  shortWhen(value: DateInput, now?: Date, options?: RelativeWhenOptions): string;
  /** As `shortWhen` without weekdays: the time today, "Ayer", "3 dic", "3 dic 2025" (notifications). */
  whenText(value: DateInput, now?: Date): string;
  /** A channel list's time: "Hoy, 9:10 a. m.", "Ayer", "Jue 4 dic", "4 dic", "4 dic 2025". */
  recentWhen(value: DateInput, now?: Date): string;
}

const LOCALES = { es: 'es-PA', en: 'en-US' } as const;

const WORDS = {
  es: {
    today: 'Hoy',
    yesterday: 'Ayer',
    justNow: 'hace un momento',
    minutes: (n: number) => `hace ${n} min`,
    hours: (n: number) => `hace ${n} h`,
    days: (n: number) => (n === 1 ? 'hace 1 día' : `hace ${n} días`),
  },
  en: {
    today: 'Today',
    yesterday: 'Yesterday',
    justNow: 'just now',
    minutes: (n: number) => `${n} min ago`,
    hours: (n: number) => `${n} h ago`,
    days: (n: number) => (n === 1 ? '1 day ago' : `${n} days ago`),
  },
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86_400_000;

interface Parsed {
  date: Date;
  /** A `YYYY-MM-DD` calendar day, held as midnight UTC. */
  dateOnly: boolean;
}

function parse(value: DateInput): Parsed | null {
  if (value === null || value === undefined || value === '') return null;
  const dateOnly = typeof value === 'string' && DATE_ONLY.test(value);
  const date = new Date(dateOnly ? `${value as string}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : { date, dateOnly };
}

/** The moment as the reader's clock sees it: a calendar day is that day's local midnight. */
function local(value: DateInput): Date | null {
  const parsed = parse(value);
  if (!parsed) return null;
  const { date, dateOnly } = parsed;
  return dateOnly ? new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) : date;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysBefore = (at: Date, now: Date) => Math.round((startOfDay(now) - startOfDay(at)) / DAY);
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Engines put a plain, a non-breaking or a narrow (U+202F) space in "8:40 a. m.": always the non-breaking one. */
const spaces = (text: string) => text.replace(/\u202f/g, '\u00a0');
const unbroken = (text: string) => text.replace(/\s/g, '\u00a0');
const noDots = (text: string) => text.replace(/\./g, '');

function toNumber(value: NumberInput): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function create(language: FormatLanguage): LanguageFormats {
  const locale = LOCALES[language];
  const words = WORDS[language];
  const dates = new Map<string, Intl.DateTimeFormat>();
  const numbers = new Map<string, Intl.NumberFormat>();

  const intlDate = (options: Intl.DateTimeFormatOptions) => {
    const key = JSON.stringify(options);
    let format = dates.get(key);
    if (!format) dates.set(key, (format = new Intl.DateTimeFormat(locale, options)));
    return format;
  };
  const intlNumber = (options: Intl.NumberFormatOptions) => {
    const key = JSON.stringify(options);
    let format = numbers.get(key);
    if (!format) numbers.set(key, (format = new Intl.NumberFormat(locale, options)));
    return format;
  };

  const format = (value: DateInput, parts: Intl.DateTimeFormatOptions, options?: DateFormatOptions) => {
    const parsed = parse(value);
    if (!parsed) return '';
    const timeZone = parsed.dateOnly ? 'UTC' : options?.timeZone || undefined;
    return spaces(intlDate({ ...parts, ...(timeZone ? { timeZone } : {}) }).format(parsed.date));
  };
  /** Month and weekday abbreviations without the dot some engines add in Spanish. */
  const day = (value: DateInput, parts: Intl.DateTimeFormatOptions, options?: DateFormatOptions) =>
    noDots(format(value, parts, options));
  const withTime = (text: string, value: DateInput, options?: DateFormatOptions) =>
    text ? `${text}, ${formats.time(value, options)}` : '';

  const formats: LanguageFormats = {
    language,
    locale,
    date: (value, options) => day(value, { day: 'numeric', month: 'short', year: 'numeric' }, options),
    time: (value, options) => unbroken(format(value, { hour: 'numeric', minute: '2-digit', hour12: true }, options)),
    dateTime: (value, options) => withTime(formats.date(value, options), value, options),
    dayMonth: (value, options) => day(value, { day: 'numeric', month: 'short' }, options),
    dayMonthTime: (value, options) => withTime(formats.dayMonth(value, options), value, options),
    longDayMonth: (value, options) => format(value, { day: 'numeric', month: 'long' }, options),
    weekdayDate: (value, options) => day(value, { weekday: 'short', day: 'numeric', month: 'short' }, options),
    weekdayDateTime: (value, options) => withTime(formats.weekdayDate(value, options), value, options),
    fullDay: (value, options) => format(value, { weekday: 'long', day: 'numeric', month: 'long' }, options),
    longDate: (value, options) => format(value, { day: 'numeric', month: 'long', year: 'numeric' }, options),
    fullDate: (value, options) =>
      format(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, options),
    monthName: (value, options) => day(value, { month: options?.width ?? 'long' }, options),
    monthYear: (value, options) => day(value, { month: options?.width ?? 'long', year: 'numeric' }, options),
    weekdayName: (value, options) => day(value, { weekday: options?.width ?? 'long' }, options),
    clock(time) {
      const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time ?? '');
      if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return '';
      return formats.time(Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])), { timeZone: 'UTC' });
    },
    number(value, options) {
      const number = toNumber(value);
      if (number === null) return '';
      return intlNumber({
        minimumFractionDigits: options?.minFractionDigits,
        maximumFractionDigits: options?.maxFractionDigits,
      }).format(number);
    },
    percent(value, options) {
      const number = toNumber(value);
      if (number === null) return '';
      return spaces(
        intlNumber({ style: 'percent', maximumFractionDigits: options?.maxFractionDigits ?? 1 }).format(number),
      );
    },
    money(amount, currencyCode) {
      const number = toNumber(amount);
      if (number === null) return '';
      return spaces(
        intlNumber({ style: 'currency', currency: currencyCode || 'USD', currencyDisplay: 'narrowSymbol' }).format(
          number,
        ),
      );
    },
    ago(value, now = new Date()) {
      const at = local(value);
      if (!at) return '';
      const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
      if (minutes < 1) return words.justNow;
      if (minutes < 60) return words.minutes(minutes);
      const hours = Math.floor(minutes / 60);
      return hours < 24 ? words.hours(hours) : words.days(Math.floor(hours / 24));
    },
    dayLabel(value, now = new Date()) {
      const at = local(value);
      if (!at) return '';
      const days = daysBefore(at, now);
      if (days === 0) return words.today;
      if (days === 1) return words.yesterday;
      return upper(formats.fullDay(at));
    },
    shortWhen(value, now = new Date(), options = {}) {
      const at = local(value);
      if (!at) return '';
      const days = daysBefore(at, now);
      if (days <= 0) return formats.time(at);
      if (days === 1 && options.yesterday) return words.yesterday;
      if (days < 7) return formats.weekdayName(at, { width: 'short' });
      return at.getFullYear() === now.getFullYear() ? formats.dayMonth(at) : formats.date(at);
    },
    whenText(value, now = new Date()) {
      const at = local(value);
      if (!at) return '';
      const days = daysBefore(at, now);
      if (days <= 0) return formats.time(at);
      if (days === 1) return words.yesterday;
      return at.getFullYear() === now.getFullYear() ? formats.dayMonth(at) : formats.date(at);
    },
    recentWhen(value, now = new Date()) {
      const at = local(value);
      if (!at) return '';
      const days = daysBefore(at, now);
      if (days === 0) return `${words.today}, ${formats.time(at)}`;
      if (days === 1) return words.yesterday;
      if (at.getFullYear() !== now.getFullYear()) return formats.date(at);
      const date = formats.dayMonth(at);
      return now.getTime() - at.getTime() < 6 * DAY
        ? `${upper(formats.weekdayName(at, { width: 'short' }))} ${date}`
        : date;
    },
  };
  return formats;
}

const cache: Partial<Record<FormatLanguage, LanguageFormats>> = {};

/** The formats of a language. The same object every time. */
export function formatsFor(language: FormatLanguage): LanguageFormats {
  return (cache[language] ??= create(language));
}
