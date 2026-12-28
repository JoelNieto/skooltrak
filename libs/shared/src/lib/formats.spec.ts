import { agoText, whenText } from './app-notifications';
import { DateInput, formatsFor } from './formats';
import { attendanceKpi, balanceKpi, ParentKpiValues, workDueLabel } from './parent-home';
import { dateText, dayLabel, shortWhen, timeText } from './short-when';
import { deliveryText, eventText, reopenDay } from './store-format';

/** Non-breaking spaces read as spaces here. */
const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const es = formatsFor('es');
const en = formatsFor('en');
const utc = { timeZone: 'UTC' };
const AT = '2026-12-27T08:40:00Z';

describe('formatsFor', () => {
  it('returns the same object per language', () => {
    expect(formatsFor('es')).toBe(es);
    expect([es.locale, en.locale]).toEqual(['es-PA', 'en-US']);
  });

  it.each([
    ['date', '27 dic 2026', 'Dec 27, 2026'],
    ['time', '8:40 a. m.', '8:40 AM'],
    ['dateTime', '27 dic 2026, 8:40 a. m.', 'Dec 27, 2026, 8:40 AM'],
    ['dayMonth', '27 dic', 'Dec 27'],
    ['dayMonthTime', '27 dic, 8:40 a. m.', 'Dec 27, 8:40 AM'],
    ['longDayMonth', '27 de diciembre', 'December 27'],
    ['weekdayDate', 'dom, 27 dic', 'Sun, Dec 27'],
    ['weekdayDateTime', 'dom, 27 dic, 8:40 a. m.', 'Sun, Dec 27, 8:40 AM'],
    ['fullDay', 'domingo, 27 de diciembre', 'Sunday, December 27'],
    ['longDate', '27 de diciembre de 2026', 'December 27, 2026'],
    ['fullDate', 'domingo, 27 de diciembre de 2026', 'Sunday, December 27, 2026'],
    ['monthName', 'diciembre', 'December'],
    ['monthYear', 'diciembre de 2026', 'December 2026'],
    ['weekdayName', 'domingo', 'Sunday'],
  ] as const)('%s', (name, spanish, english) => {
    expect(plain(es[name](AT, utc))).toBe(spanish);
    expect(plain(en[name](AT, utc))).toBe(english);
    for (const empty of [null, undefined, '', 'nope', new Date('x')] as DateInput[]) expect(es[name](empty)).toBe('');
  });

  it('has short month and weekday names', () => {
    const short = { ...utc, width: 'short' } as const;
    expect([es.monthName(AT, short), es.monthYear(AT, short), es.weekdayName(AT, short)]).toEqual([
      'dic',
      'dic 2026',
      'dom',
    ]);
    expect([en.monthName(AT, short), en.monthYear(AT, short), en.weekdayName(AT, short)]).toEqual([
      'Dec',
      'Dec 2026',
      'Sun',
    ]);
  });

  it('keeps times unbroken, with no narrow spaces', () => {
    expect(es.time(AT, utc)).toBe('8:40\u00a0a.\u00a0m.');
    expect(en.time(AT, utc)).toBe('8:40\u00a0AM');
  });

  it('writes midnight and noon on the 12-hour clock', () => {
    expect([plain(es.clock('00:00')), plain(en.clock('00:00'))]).toEqual(['12:00 a. m.', '12:00 AM']);
    expect([plain(es.clock('12:00')), plain(en.clock('12:00'))]).toEqual(['12:00 p. m.', '12:00 PM']);
    expect([plain(es.clock('08:40')), plain(en.clock('13:05:00'))]).toEqual(['8:40 a. m.', '1:05 PM']);
    for (const bad of ['', '25:00', 'ocho', null, undefined]) expect(es.clock(bad)).toBe('');
  });

  it('never shifts a calendar day, whatever zone is asked for', () => {
    for (const timeZone of [undefined, 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      expect(es.date('2026-12-27', { timeZone })).toBe('27 dic 2026');
      expect(en.fullDay('2026-12-27', { timeZone })).toBe('Sunday, December 27');
    }
    expect(en.date('2026-01-01')).toBe('Jan 1, 2026');
  });

  it('writes a moment in the zone asked for', () => {
    expect(en.dateTime('2026-12-27T23:30:00Z', { timeZone: 'Pacific/Kiritimati' })).toBe('Dec 28, 2026, 1:30\u00a0PM');
    expect(en.date('2026-12-27T00:30:00Z', { timeZone: 'America/Panama' })).toBe('Dec 26, 2026');
  });

  it('writes numbers, percentages and money', () => {
    for (const f of [es, en]) {
      expect(f.number(1234.5)).toBe('1,234.5');
      expect(f.number('4', { minFractionDigits: 1, maxFractionDigits: 1 })).toBe('4.0');
      expect(f.percent(0.925)).toBe('92.5%');
      expect(f.percent(0.925, { maxFractionDigits: 0 })).toBe('93%');
      expect(f.money(1250)).toBe('$1,250.00');
      expect(f.money('12.5', null)).toBe('$12.50');
      for (const empty of [null, undefined, '', 'x', Number.NaN]) {
        expect([f.number(empty), f.percent(empty), f.money(empty)]).toEqual(['', '', '']);
      }
    }
  });

  const now = new Date(2026, 11, 27, 15, 0); // Sunday
  const before = (ms: number) => new Date(now.getTime() - ms);
  const on = (day: number, month = 11, year = 2026) => new Date(year, month, day, 9, 10);
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it('says how long ago, singular and plural days', () => {
    const times = [0, 5 * MINUTE, 3 * HOUR, 24 * HOUR, 48 * HOUR].map(before);
    expect(times.map((t) => es.ago(t, now))).toEqual([
      'hace un momento',
      'hace 5 min',
      'hace 3 h',
      'hace 1 día',
      'hace 2 días',
    ]);
    expect(times.map((t) => en.ago(t, now))).toEqual(['just now', '5 min ago', '3 h ago', '1 day ago', '2 days ago']);
    expect(es.ago(null, now)).toBe('');
  });

  it('labels the days of a conversation', () => {
    expect([on(27), on(26), on(20)].map((d) => es.dayLabel(d, now))).toEqual([
      'Hoy',
      'Ayer',
      'Domingo, 20 de diciembre',
    ]);
    expect([on(27), on(26), on(20)].map((d) => en.dayLabel(d, now))).toEqual([
      'Today',
      'Yesterday',
      'Sunday, December 20',
    ]);
    expect(en.dayLabel('2026-12-27', now)).toBe('Today');
    expect(en.dayLabel('', now)).toBe('');
  });

  it('shortens a list row time', () => {
    const days = [on(27), on(26), on(23), on(1), on(28, 10, 2025)];
    const desk = { yesterday: true };
    expect(days.map((d) => plain(es.shortWhen(d, now, desk)))).toEqual([
      '9:10 a. m.',
      'Ayer',
      'mié',
      '1 dic',
      '28 nov 2025',
    ]);
    expect(days.map((d) => plain(en.shortWhen(d, now, desk)))).toEqual([
      '9:10 AM',
      'Yesterday',
      'Wed',
      'Dec 1',
      'Nov 28, 2025',
    ]);
    expect(es.shortWhen(on(26), now)).toBe('sáb');
    expect(days.map((d) => plain(es.whenText(d, now)))).toEqual([
      '9:10 a. m.',
      'Ayer',
      '23 dic',
      '1 dic',
      '28 nov 2025',
    ]);
    expect(days.map((d) => plain(es.recentWhen(d, now)))).toEqual([
      'Hoy, 9:10 a. m.',
      'Ayer',
      'Mié 23 dic',
      '1 dic',
      '28 nov 2025',
    ]);
    expect(days.map((d) => plain(en.recentWhen(d, now)))).toEqual([
      'Today, 9:10 AM',
      'Yesterday',
      'Wed Dec 23',
      'Dec 1',
      'Nov 28, 2025',
    ]);
    expect([es.shortWhen(null, now), es.whenText('x', now), es.recentWhen(undefined, now)]).toEqual(['', '', '']);
  });
});

describe('shared helpers (LOC-001)', () => {
  const now = new Date(2026, 11, 8, 15, 0);
  const at = new Date(2026, 11, 8, 9, 42).toISOString();
  const earlier = new Date(2026, 11, 1, 9, 42).toISOString();
  const kpis = {
    attendance: { rate: 0.925, absences: 1, late: 0 },
    balance: { amount: 12.5, overdue: 0 },
  } as ParentKpiValues;

  it('write what they wrote before without a language', () => {
    expect(timeText(at)).toBe('9:42\u00a0a.\u00a0m.');
    expect(shortWhen(at, now)).toBe('9:42');
    expect(dayLabel(earlier, now)).toBe('Martes, 1 de diciembre');
    expect(dateText(earlier)).toBe('1 dic 2026');
    expect(whenText(earlier, now)).toBe('1 dic');
    expect(agoText(earlier, now)).toBe('hace 7 días');
    expect(reopenDay(earlier)).toBe('1 dic');
    expect(eventText('2026-12-20T00:00:00Z', 'America/Panama')).toBe('Sáb 19 dic · 7:00 p. m.');
    expect(attendanceKpi(kpis).value).toBe(
      new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 0 }).format(0.925),
    );
    expect(balanceKpi(kpis, 'USD')?.value).toBe(
      new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'USD' }).format(12.5),
    );
  });

  it('use the formats of the language given', () => {
    expect(plain(timeText(at, 'en'))).toBe('9:42 AM');
    expect(plain(shortWhen(at, now, {}, 'es'))).toBe('9:42 a. m.');
    expect(dayLabel(earlier, now, 'en')).toBe('Tuesday, December 1');
    expect(dateText(earlier, 'en')).toBe('Dec 1, 2026');
    expect(whenText(earlier, now, 'en')).toBe('Dec 1');
    expect(agoText(earlier, now, 'en')).toBe('7 days ago');
    expect(reopenDay(earlier, 'en')).toBe('Dec 1');
    expect(plain(eventText('2026-12-20T00:00:00Z', 'America/Panama', 'en'))).toBe('Sat Dec 19 · 7:00 PM');
    expect(deliveryText({ deliveryMethod: 'DIGITAL', items: [{ product: { eventAt: earlier } }] }, 'en')).toContain(
      'Tue Dec 1',
    );
    expect(workDueLabel({ status: 'PENDIENTE', dueAt: earlier }, 'en')).toBe('vence Tue, Dec 1');
    expect(attendanceKpi(kpis, 'es').value).toBe('93%');
    expect(balanceKpi(kpis, 'USD', 'es')?.value).toBe('$12.50');
  });
});
