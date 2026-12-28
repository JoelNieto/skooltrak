import { assignmentTypeInfo, dueParts, dueState } from './assignment-meta';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const TZ = 'America/Panama';
// Monday 1 Dec 2025, 10:00 in Panama (UTC-5).
const NOW = new Date('2025-12-01T15:00:00Z');

describe('dueState', () => {
  it('flags work due later today', () => {
    expect(dueState('2025-12-01T22:00:00Z', TZ, es, NOW)).toEqual({ label: 'Vence hoy', tone: 'danger', past: false });
  });

  it('counts calendar days in the school timezone', () => {
    // 23:30 UTC on the 1st is still the 1st in Panama, 00:30 UTC on the 2nd is the evening of the 1st.
    expect(dueState('2025-12-02T00:30:00Z', TZ, es, NOW).label).toBe('Vence hoy');
    expect(dueState('2025-12-02T13:00:00Z', TZ, es, NOW)).toEqual({ label: 'Vence mañana', tone: 'warning', past: false });
    expect(dueState('2025-12-05T13:00:00Z', TZ, es, NOW)).toEqual({ label: 'Vence en 4 días', tone: 'warning', past: false });
    expect(dueState('2025-12-15T13:00:00Z', TZ, es, NOW).tone).toBe('info');
  });

  it('describes past dates', () => {
    expect(dueState('2025-12-01T13:00:00Z', TZ, es, NOW)).toEqual({ label: 'Venció hoy', tone: 'danger', past: true });
    expect(dueState('2025-11-30T13:00:00Z', TZ, es, NOW).label).toBe('Venció ayer');
    expect(dueState('2025-11-26T13:00:00Z', TZ, es, NOW)).toEqual({ label: 'Venció hace 5 días', tone: 'neutral', past: true });
  });
});

describe('dueParts', () => {
  it('formats in school time', () => {
    const parts = dueParts('2025-12-04T13:00:00Z', TZ, es);
    expect(parts.day).toContain('4 de diciembre');
    expect(parts.time).toMatch(/^8:00/);
  });
});

describe('assignmentTypeInfo', () => {
  it('falls back to a generic label', () => {
    expect(assignmentTypeInfo('EXAM').label).toBe('Examen');
    expect(assignmentTypeInfo('NEW').label).toBe('Asignación');
    expect(assignmentTypeInfo('UNKNOWN').label).toBe('Asignación');
  });
});
