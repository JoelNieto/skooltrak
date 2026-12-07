import { consentBadge, consentDateValue, consentError, consentRequest } from './photo-consent';

describe('consentBadge', () => {
  it('flags a pending or denied consent only when the photo is shown', () => {
    expect(consentBadge(true, { status: 'PENDING' })).toEqual({ label: 'Consentimiento pendiente', tone: 'warning' });
    expect(consentBadge(true, { status: 'DENIED' })).toEqual({ label: 'Sin autorización', tone: 'danger' });
    expect(consentBadge(true, { status: 'GRANTED' })).toBeNull();
    expect(consentBadge(false, { status: 'PENDING' })).toBeNull();
  });

  it('shows nothing to a caller the server gave no consent section', () => {
    expect(consentBadge(true, undefined)).toBeNull();
  });
});

describe('consentRequest', () => {
  it('sends the guardian and the date for an answer', () => {
    expect(consentRequest('GRANTED', 'p1', '2026-12-01')).toEqual({ status: 'GRANTED', grantedByParentId: 'p1', grantedAt: '2026-12-01' });
    expect(consentRequest('DENIED', 'p1', '')).toEqual({ status: 'DENIED', grantedByParentId: 'p1' });
  });

  it('sends only the status for PENDING', () => {
    expect(consentRequest('PENDING', 'p1', '2026-12-01')).toEqual({ status: 'PENDING' });
  });
});

describe('consentError', () => {
  it('asks for the guardian of an answer and refuses a future date', () => {
    expect(consentError('GRANTED', '', '2026-12-01', '2026-12-10')).toBe('Elige el acudiente que dio la respuesta.');
    expect(consentError('DENIED', 'p1', '2026-12-11', '2026-12-10')).toBe('La fecha no puede ser futura.');
    expect(consentError('GRANTED', 'p1', '2026-12-10', '2026-12-10')).toBeNull();
    expect(consentError('PENDING', '', '', '2026-12-10')).toBeNull();
  });
});

describe('consentDateValue', () => {
  it('reads the date of the stored timestamp', () => {
    expect(consentDateValue('2026-12-01T00:00:00.000Z')).toBe('2026-12-01');
    expect(consentDateValue(null)).toBe('');
  });
});
