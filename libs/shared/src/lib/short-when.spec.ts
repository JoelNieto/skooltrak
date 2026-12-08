import { dateText, dayLabel, shortWhen, timeText } from './short-when';

describe('shortWhen', () => {
  const now = new Date(2026, 11, 8, 15, 0); // Tue 8 Dec 2026
  const at = (d: number, m = 11, y = 2026, h = 9, min = 42) => new Date(y, m, d, h, min).toISOString();
  const desk = { yesterday: true, hour12: true };

  it('says the time today', () => {
    expect(shortWhen(at(8), now, desk)).toBe('9:42 a. m.');
    expect(shortWhen(at(8, 11, 2026, 15, 5), now, desk)).toBe('3:05 p. m.');
    expect(shortWhen(at(8, 11, 2026, 0, 7), now, desk)).toBe('12:07 a. m.');
    expect(shortWhen(at(8), now)).toMatch(/^9:42/);
  });

  it('says "Ayer" for yesterday, only when asked', () => {
    expect(shortWhen(at(7), now, desk)).toBe('Ayer');
    expect(shortWhen(at(7), now)).toBe('lun');
  });

  it('says the weekday within the last 6 days', () => {
    expect(shortWhen(at(6), now, desk)).toBe('dom');
    expect(shortWhen(at(2), now, desk)).toBe('mié');
  });

  it('says the day and month beyond that, with the year only for another year', () => {
    expect(shortWhen(at(1), now, desk)).toBe('1 dic');
    expect(shortWhen(at(28, 10), now, desk)).toBe('28 nov');
    expect(shortWhen(at(28, 10, 2025), now, desk)).toBe('28 nov 2025');
  });

  it('counts calendar days, not 24-hour spans', () => {
    expect(shortWhen(new Date(2026, 11, 7, 23, 59).toISOString(), new Date(2026, 11, 8, 0, 1), desk)).toBe('Ayer');
  });
});

describe('dayLabel', () => {
  const now = new Date(2026, 11, 8, 15, 0);
  it('says Hoy, Ayer, then the long date', () => {
    expect(dayLabel(new Date(2026, 11, 8, 8).toISOString(), now)).toBe('Hoy');
    expect(dayLabel(new Date(2026, 11, 7, 8).toISOString(), now)).toBe('Ayer');
    expect(dayLabel(new Date(2026, 11, 1, 8).toISOString(), now)).toBe('Martes, 1 de diciembre');
  });
});

describe('timeText', () => {
  it('says the clock time with a.\u00a0m. / p.\u00a0m.', () => {
    expect(timeText(new Date(2026, 11, 8, 15, 40).toISOString())).toBe('3:40\u00a0p.\u00a0m.');
    expect(timeText(new Date(2026, 11, 8, 0, 5).toISOString())).toBe('12:05\u00a0a.\u00a0m.');
  });
});

describe('dateText', () => {
  it('writes the date in Spanish', () => {
    expect(dateText(new Date(2026, 11, 8, 12).toISOString())).toBe('8 dic 2026');
  });
});
