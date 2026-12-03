import { whenText } from './app-notifications';

describe('whenText (MOB-003-S05)', () => {
  const now = new Date(2026, 11, 3, 15, 0);

  it('says the time today, "Ayer", the day this year, and the year before', () => {
    expect(whenText(new Date(2026, 11, 3, 8, 40).toISOString(), now)).toBe('8:40 a. m.');
    expect(whenText(new Date(2026, 11, 2, 23, 0).toISOString(), now)).toBe('Ayer');
    expect(whenText(new Date(2026, 8, 14, 9, 0).toISOString(), now)).toBe('14 sept');
    expect(whenText(new Date(2025, 11, 31, 9, 0).toISOString(), now)).toBe('31 dic 2025');
  });
});
