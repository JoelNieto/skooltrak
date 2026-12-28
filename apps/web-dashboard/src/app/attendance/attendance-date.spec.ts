import { attendanceDateText } from './attendance-date';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

describe('attendanceDateText', () => {
  it('writes the day in Spanish', () => {
    expect(attendanceDateText('2026-12-04T00:00:00.000Z', es)).toBe('viernes, 4 de diciembre de 2026');
  });

  it('does not shift a midnight-UTC date by the time zone', () => {
    expect(attendanceDateText('2026-01-01T00:00:00.000Z', es)).toBe('jueves, 1 de enero de 2026');
  });
});
