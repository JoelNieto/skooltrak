import {
  closedByText,
  closureActionIds,
  deadlineText,
  isValidGraceDays,
  isValidReopenReason,
  momentText,
  PERIOD_STATE,
} from './period-state';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

/** ASM-002-S02: how the period states and closing actions read on screen (FR-ASM-002.4, .5, .7, .8). */
describe('period state labels (BR-ASM-002.1)', () => {
  it('names the three states and gives them a status tone @FR-ASM-002.5', () => {
    expect(PERIOD_STATE.OPEN).toEqual({ label: 'Abierto', tone: 'success' });
    expect(PERIOD_STATE.IN_REVIEW).toEqual({ label: 'En revisión', tone: 'warning' });
    expect(PERIOD_STATE.CLOSED).toEqual({ label: 'Cerrado', tone: 'neutral' });
  });
});

describe('dates', () => {
  it('writes a calendar deadline in Spanish, whatever the viewer timezone @FR-ASM-002.5', () => {
    expect(deadlineText('2026-07-05', es)).toBe('5 de julio');
    expect(deadlineText('2027-01-01T00:00:00.000Z', es)).toBe('1 de enero');
  });

  it('writes the moment a period was closed as "{día} de {mes}"', () => {
    expect(momentText('2026-06-10T15:00:00.000Z', es)).toMatch(/^\d{1,2} de (junio|mayo)$/);
  });

  it('says who closed the period and when @FR-ASM-002.7', () => {
    const text = closedByText({ name: 'Ada Lovelace' }, '2026-06-10T15:00:00.000Z', es);
    expect(text).toMatch(/^Cerrado por Ada Lovelace el \d{1,2} de junio$/);
    expect(closedByText(null, '2026-06-10T15:00:00.000Z', es)).toMatch(/^Cerrado el \d{1,2} de junio$/);
  });
});

describe('reopen reason and grace days', () => {
  it('accepts 3–300 characters once trimmed @FR-ASM-002.8', () => {
    for (const ok of ['abc', '  Corrección de nota de Ana  ', 'x'.repeat(300)]) expect(isValidReopenReason(ok)).toBe(true);
    for (const bad of ['ok', '   ', '', null, undefined, 'x'.repeat(301)]) expect(isValidReopenReason(bad)).toBe(false);
  });

  it('accepts whole days from 0 to 60 @FR-ASM-002.4', () => {
    for (const ok of [0, 5, 60]) expect(isValidGraceDays(ok)).toBe(true);
    for (const bad of [-1, 61, 2.5, null, undefined, '5', NaN]) expect(isValidGraceDays(bad)).toBe(false);
  });
});

describe('closing actions', () => {
  it('offers close on a period that is not closed, reopen on a closed one, and the history on both @FR-ASM-002.7 @FR-ASM-002.8', () => {
    expect(closureActionIds('OPEN')).toEqual(['close', 'history']);
    expect(closureActionIds('IN_REVIEW')).toEqual(['close', 'history']);
    expect(closureActionIds('CLOSED')).toEqual(['reopen', 'history']);
  });
});
