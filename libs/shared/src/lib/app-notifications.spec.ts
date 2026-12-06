import { agoText, whenText } from './app-notifications';

describe('whenText (MOB-003-S05)', () => {
  const now = new Date(2026, 11, 3, 15, 0);

  it('says the time today, "Ayer", the day this year, and the year before', () => {
    expect(whenText(new Date(2026, 11, 3, 8, 40).toISOString(), now)).toBe('8:40\u00a0a.\u00a0m.');
    expect(whenText(new Date(2026, 11, 2, 23, 0).toISOString(), now)).toBe('Ayer');
    expect(whenText(new Date(2026, 8, 14, 9, 0).toISOString(), now)).toBe('14 sept');
    expect(whenText(new Date(2025, 11, 31, 9, 0).toISOString(), now)).toBe('31 dic 2025');
  });
});

describe('agoText (MOB-003-S06)', () => {
  const now = new Date('2026-12-03T15:00:00Z');
  it('says how long ago', () => {
    expect(agoText('2026-12-03T14:59:30Z', now)).toBe('hace un momento');
    expect(agoText('2026-12-03T14:55:00Z', now)).toBe('hace 5 min');
    expect(agoText('2026-12-03T12:00:00Z', now)).toBe('hace 3 h');
    expect(agoText('2026-12-02T12:00:00Z', now)).toBe('hace 1 día');
    expect(agoText('2026-11-29T12:00:00Z', now)).toBe('hace 4 días');
  });
});
