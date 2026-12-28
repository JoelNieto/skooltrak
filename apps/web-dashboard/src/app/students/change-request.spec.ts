import {
  applyConflict,
  ChangeRequest,
  createBody,
  dateText,
  diffRows,
  draftChanges,
  errorMessage,
  historyFor,
  householdWarning,
  initialDrafts,
  noteError,
  NOTE_MAX,
  personalDraft,
  personalIssues,
  personalPayload,
  reasonError,
  REASON_MAX,
  rejectBody,
  requestFor,
  requestState,
  sectionPayload,
  staleMessage,
  valueLines,
} from './change-request';
import { StudentProfile } from './student-layout';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const request = (over: Partial<ChangeRequest>): ChangeRequest => ({
  id: 'r',
  studentId: 's1',
  section: 'HOUSEHOLD',
  status: 'OPEN',
  payload: {},
  note: null,
  reason: null,
  createdAt: '2026-12-07T10:00:00Z',
  reviewedAt: null,
  ...over,
});

const student = {
  id: 's1',
  firstName: 'Ana',
  middleName: null,
  fatherName: 'Méndez',
  motherName: null,
  preferredName: 'Anita',
  documentId: '8-100-200',
  birthDate: '2015-03-02T12:00:00.000Z',
  gender: 'FEMALE',
  phone: null,
  household: { id: 'h1', name: 'Familia Méndez', address: 'Calle 2', phone: '6000-0000', siblings: [{ id: 's2', name: 'Bob Méndez' }] },
  emergencyContacts: [{ name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102', priority: 1 }],
  health: { bloodType: 'O+', medications: 'Ibuprofeno', items: [{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true }] },
} as unknown as StudentProfile;

describe('the guardian’s status line', () => {
  it('reads Enviada, Aplicada and Rechazada with its reason', () => {
    expect(requestState(request({ status: 'OPEN' }))).toEqual({ label: 'Enviada', tone: 'warning', detail: null });
    expect(requestState(request({ status: 'APPLIED' }))).toEqual({ label: 'Aplicada', tone: 'success', detail: null });
    expect(requestState(request({ status: 'REJECTED', reason: ' Falta un comprobante ' }))).toEqual({ label: 'Rechazada', tone: 'danger', detail: 'Falta un comprobante' });
  });

  it('shows nothing before a request, and never a replaced one', () => {
    expect(requestState(null)).toBeNull();
    expect(requestState(request({ status: 'REPLACED' }))).toBeNull();
  });

  it('shows the open request of a section, else the latest reviewed, never a replaced one or another section’s', () => {
    const list = [
      request({ id: 'a', status: 'APPLIED' }),
      request({ id: 'b', status: 'OPEN' }),
      request({ id: 'c', status: 'REPLACED' }),
      request({ id: 'd', section: 'HEALTH', status: 'REJECTED' }),
    ];
    expect(requestFor(list, 'HOUSEHOLD')?.id).toBe('b');
    expect(requestFor(list.filter((r) => r.id !== 'b'), 'HOUSEHOLD')?.id).toBe('a');
    expect(requestFor(list, 'HEALTH')?.id).toBe('d');
    expect(requestFor(list, 'PERSONAL')).toBeNull();
    expect(requestFor(undefined, 'PERSONAL')).toBeNull();
    expect(historyFor(list, 'HOUSEHOLD').map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('the form starts from the current values', () => {
  it('prefills the personal data from the profile', () => {
    expect(personalDraft(student)).toEqual({
      firstName: 'Ana',
      middleName: '',
      fatherName: 'Méndez',
      motherName: '',
      preferredName: 'Anita',
      documentId: '8-100-200',
      birthDate: '2015-03-02',
      gender: 'FEMALE',
      phone: '',
    });
  });

  it('has nothing to send until something changes', () => {
    const drafts = initialDrafts(student);
    for (const section of ['PERSONAL', 'HOUSEHOLD', 'EMERGENCY_CONTACTS', 'HEALTH'] as const) expect(draftChanges(section, student, drafts)).toBe(0);
  });

  it('sends only the personal fields that changed, trimmed', () => {
    const saved = personalDraft(student);
    expect(personalPayload(saved, { ...saved, firstName: ' Anita ', phone: '6000-1111', gender: 'FEMALE' })).toEqual({ firstName: 'Anita', phone: '6000-1111' });
    expect(personalPayload(saved, { ...saved, preferredName: '' })).toEqual({ preferredName: '' });
  });

  it('flags the required personal fields left empty', () => {
    const saved = personalDraft(student);
    expect(Object.keys(personalIssues({ ...saved, firstName: ' ', birthDate: '' }))).toEqual(['firstName', 'birthDate']);
    expect(personalIssues(saved)).toEqual({});
  });

  it('sends only the household fields that changed', () => {
    const drafts = initialDrafts(student);
    expect(sectionPayload('HOUSEHOLD', student, { ...drafts, household: { address: ' Calle 50, Casa 12 ', phone: '6000-0000' } })).toEqual({ address: 'Calle 50, Casa 12' });
    expect(draftChanges('HOUSEHOLD', student, { ...drafts, household: { address: 'Calle 50', phone: '1' } })).toBe(2);
  });

  it('sends the whole contact list and the whole health record, without a plan', () => {
    const drafts = initialDrafts(student);
    expect(sectionPayload('EMERGENCY_CONTACTS', student, drafts)).toEqual({ emergencyContacts: [{ name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102' }] });
    const payload = sectionPayload('HEALTH', student, { ...drafts, health: { ...drafts.health, bloodType: 'A+' } });
    expect(payload).toEqual({ bloodType: 'A+', medications: 'Ibuprofeno', items: [{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true }] });
    expect(payload).not.toHaveProperty('emergencyPlan');
  });

  it('counts a changed contact', () => {
    const drafts = initialDrafts(student);
    const contacts = drafts.contacts.map((c) => ({ ...c, phone: '999' }));
    expect(draftChanges('EMERGENCY_CONTACTS', student, { ...drafts, contacts })).toBe(1);
  });

  it('adds the note only when there is one', () => {
    expect(createBody('HOUSEHOLD', { address: 'x' }, '  Nos mudamos ')).toEqual({ section: 'HOUSEHOLD', payload: { address: 'x' }, note: 'Nos mudamos' });
    expect(createBody('HOUSEHOLD', { address: 'x' }, '   ')).toEqual({ section: 'HOUSEHOLD', payload: { address: 'x' } });
  });

  it('limits the note to 500 characters', () => {
    expect(noteError('x'.repeat(NOTE_MAX))).toBeNull();
    expect(noteError('x'.repeat(NOTE_MAX + 1))).toBe('La nota no puede superar los 500 caracteres.');
  });
});

describe('rejecting', () => {
  it('requires a reason of at most 500 characters', () => {
    expect(reasonError('')).toBe('Escribe el motivo del rechazo');
    expect(reasonError('   ')).toBe('Escribe el motivo del rechazo');
    expect(reasonError('x'.repeat(REASON_MAX))).toBeNull();
    expect(reasonError('x'.repeat(REASON_MAX + 1))).toBe('El motivo no puede superar los 500 caracteres.');
  });

  it('sends the reason trimmed', () => {
    expect(rejectBody('  Falta comprobante ')).toEqual({ reason: 'Falta comprobante' });
  });
});

describe('the current → proposed diff', () => {
  it('writes values the way a reviewer reads them', () => {
    expect(valueLines('birthDate', '2015-03-02', es)).toEqual(['2 mar 2015']);
    expect(dateText('2015-03-02', es)).toBe('2 mar 2015');
    expect(valueLines('gender', 'FEMALE', es)).toEqual(['Femenino']);
    expect(valueLines('address', '', es)).toEqual(['—']);
    expect(valueLines('address', null, es)).toEqual(['—']);
    expect(valueLines('emergencyContacts', [{ name: 'Tía Rosa', relationship: 'Tía', phone: '555' }, { name: 'Luis', phone: '666' }], es)).toEqual(['1. Tía Rosa · Tía · 555', '2. Luis · 666']);
    expect(valueLines('items', [{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true }], es)).toEqual(['Maní · Alergia · Severa · en el aula']);
    expect(valueLines('items', [], es)).toEqual(['Ninguna']);
  });

  it('has one row per requested field, marking the ones that changed since it was sent', () => {
    const rows = diffRows({
      section: 'HOUSEHOLD',
      payload: { address: 'Calle 50, Casa 12', phone: '6000-9999' },
      current: { address: 'Calle 3', phone: '6000-0000' },
      staleFields: ['address'],
    }, es);
    expect(rows).toEqual([
      { field: 'address', label: 'Dirección', current: ['Calle 3'], proposed: ['Calle 50, Casa 12'], stale: true },
      { field: 'phone', label: 'Teléfono de la casa', current: ['6000-0000'], proposed: ['6000-9999'], stale: false },
    ]);
  });

  it('warns that a household change reaches every sibling, naming them', () => {
    expect(householdWarning(null)).toBeNull();
    expect(householdWarning({ name: 'Familia Méndez', students: [{ id: 'a', name: 'Ana Méndez' }, { id: 'b', name: 'Bob Méndez' }] })).toBe(
      'Este cambio se aplica a todos los hermanos que comparten el hogar. Se actualizará para Ana Méndez, Bob Méndez.',
    );
  });
});

describe('the 409 of an apply', () => {
  it('reads a stale request as both values per field, to confirm', () => {
    const error = { status: 409, error: { code: 'STALE_REQUEST', fields: { address: { current: 'Calle 3', proposed: 'Calle 50' } } } };
    const conflict = applyConflict(error, es);
    expect(conflict).toEqual({ kind: 'stale', rows: [{ field: 'address', current: ['Calle 3'], proposed: ['Calle 50'] }] });
    expect(staleMessage('HOUSEHOLD', (conflict as { rows: never[] }).rows)).toBe(
      'Estos datos cambiaron desde que se envió la solicitud. Dirección: ahora «Calle 3», solicitado «Calle 50». ¿Aplicar de todos modos?',
    );
  });

  it('reads any other 409 as already reviewed, and other errors as none', () => {
    expect(applyConflict({ status: 409, error: { message: 'Esta solicitud ya fue revisada.' } }, es)).toEqual({ kind: 'reviewed' });
    expect(applyConflict({ status: 403 }, es)).toBeNull();
    expect(applyConflict(undefined, es)).toBeNull();
  });

  it('shows the server’s message, or a fallback', () => {
    expect(errorMessage({ error: { message: 'No hay cambios que solicitar.' } }, 'x')).toBe('No hay cambios que solicitar.');
    expect(errorMessage({ error: { message: ['uno', 'dos'] } }, 'x')).toBe('uno');
    expect(errorMessage(new Error('boom'), 'Falló')).toBe('Falló');
  });
});
