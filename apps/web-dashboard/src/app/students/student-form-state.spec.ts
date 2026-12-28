import {
  blockingRequired,
  changedFields,
  EMPTY_STUDENT_FORM,
  firstInvalidField,
  FIELD_SECTIONS,
  FORM_SECTIONS,
  isPkPlan,
  mapSaveError,
  missingRequired,
  PROFILE_SECTION_FIELDS,
  REQUIRED_MESSAGES,
  sectionStates,
  studentArticle,
  studentRequest,
  StudentFormModel,
  unsavedLabel,
} from './student-form-state';

const COMPLETE: StudentFormModel = {
  ...EMPTY_STUDENT_FORM,
  firstName: 'Ana',
  fatherName: 'Pérez',
  documentId: '8-123-4567',
  birthDate: '2015-05-01',
  gender: 'FEMALE',
  studyPlanId: 'P1',
  classGroupId: 'G1',
  householdId: 'H1',
};

describe('missing required fields (BR .2)', () => {
  it('lists every empty required field in form order', () => {
    expect(missingRequired(EMPTY_STUDENT_FORM)).toEqual(['firstName', 'fatherName', 'documentId', 'birthDate', 'gender', 'studyPlanId', 'classGroupId', 'householdId']);
  });

  it('is empty for a complete record', () => {
    expect(missingRequired(COMPLETE)).toEqual([]);
  });

  it('counts blanks as empty', () => {
    expect(missingRequired({ ...COMPLETE, firstName: '   ' })).toEqual(['firstName']);
  });

  it('does not ask a candidate for a plan or a group', () => {
    expect(missingRequired({ ...COMPLETE, studyPlanId: '', classGroupId: '', enrollmentStatus: 'CANDIDATE' })).toEqual([]);
    expect(missingRequired({ ...COMPLETE, classGroupId: '', enrollmentStatus: 'RETIRED' })).toEqual(['classGroupId']);
  });

  it('does not ask for what the caller cannot read', () => {
    const absent = new Set(['documentId', 'birthDate']);
    expect(missingRequired({ ...COMPLETE, documentId: '', birthDate: '' }, { absent })).toEqual([]);
  });

  it('asks for the email once the access is checked', () => {
    expect(missingRequired({ ...COMPLETE, createAccess: true })).toEqual(['accessEmail']);
    expect(missingRequired({ ...COMPLETE, createAccess: true }, { accessChecked: false })).toEqual([]);
    expect(missingRequired({ ...COMPLETE, createAccess: true, accessEmail: 'a@x.com' })).toEqual([]);
  });
});

describe('what blocks a save (BR .2)', () => {
  const legacy: StudentFormModel = { ...COMPLETE, documentId: '', birthDate: '', classGroupId: '', studyPlanId: '' };

  it('asks a new record for every required field', () => {
    expect(blockingRequired(EMPTY_STUDENT_FORM, null)).toEqual(missingRequired(EMPTY_STUDENT_FORM));
  });

  it('lets an incomplete legacy record save when other fields change, while still listing what it lacks', () => {
    const edited = { ...legacy, phone: '6000-0000', firstName: 'Ana M' };
    expect(missingRequired(edited)).toEqual(['documentId', 'birthDate', 'studyPlanId', 'classGroupId']);
    expect(blockingRequired(edited, legacy)).toEqual([]);
  });

  it('blocks a required field the user cleared, and not one that was already empty', () => {
    expect(blockingRequired({ ...COMPLETE, documentId: '' }, COMPLETE)).toEqual(['documentId']);
    expect(blockingRequired({ ...COMPLETE, firstName: ' ' }, COMPLETE)).toEqual(['firstName']);
    expect(blockingRequired(legacy, legacy)).toEqual([]);
  });

  it('asks for the group when the status or the group changes, unless the student is a candidate', () => {
    expect(blockingRequired({ ...legacy, enrollmentStatus: 'RETIRED' }, { ...legacy, enrollmentStatus: 'CANDIDATE' })).toEqual(['studyPlanId', 'classGroupId']);
    expect(blockingRequired({ ...legacy, enrollmentStatus: 'CANDIDATE' }, { ...legacy, enrollmentStatus: 'ACTIVE' })).toEqual([]);
    expect(blockingRequired({ ...COMPLETE, classGroupId: '' }, COMPLETE)).toEqual(['classGroupId']);
  });

  it('keeps asking for the access email once the checkbox is on', () => {
    expect(blockingRequired({ ...legacy, createAccess: true }, legacy)).toEqual(['accessEmail']);
  });
});

describe('section states (FR .6)', () => {
  const none = new Set<never>();

  it('marks sections without required fields Opcional and the others Completo', () => {
    expect(sectionStates({ missing: [], restricted: none })).toEqual({
      photo: 'optional',
      identity: 'complete',
      enrollment: 'complete',
      family: 'complete',
      emergency: 'complete',
      health: 'optional',
      supports: 'optional',
    });
  });

  it('marks Contactos de emergencia Falta while the list is empty or incomplete, and Restringido when locked', () => {
    expect(sectionStates({ missing: [], restricted: none, contactsMissing: true }).emergency).toBe('missing');
    expect(sectionStates({ missing: [], restricted: new Set(['emergency'] as const), contactsMissing: true }).emergency).toBe('restricted');
  });

  it('marks a section Falta when a required field of it is empty', () => {
    const states = sectionStates({ missing: ['documentId', 'classGroupId'], restricted: none });
    expect(states.identity).toBe('missing');
    expect(states.enrollment).toBe('missing');
    expect(states.family).toBe('complete');
  });

  it('marks Familia Falta while the student has no household (BR .4)', () => {
    expect(sectionStates({ missing: ['householdId'], restricted: none }).family).toBe('missing');
  });

  it('puts the access email under Matrícula', () => {
    expect(sectionStates({ missing: ['accessEmail'], restricted: none }).enrollment).toBe('missing');
  });

  it('marks a restricted section Restringido, even with nothing to fill', () => {
    const states = sectionStates({ missing: [], restricted: new Set(['health', 'photo'] as const) });
    expect(states.health).toBe('restricted');
    expect(states.photo).toBe('restricted');
    expect(states.identity).toBe('complete');
  });

  it('follows the form: filling a field turns Falta into Completo', () => {
    const before = sectionStates({ missing: missingRequired({ ...COMPLETE, documentId: '' }), restricted: none });
    const after = sectionStates({ missing: missingRequired(COMPLETE), restricted: none });
    expect([before.identity, after.identity]).toEqual(['missing', 'complete']);
  });
});

describe('learning supports section (FR .12)', () => {
  it('is section 7, optional, with the helper text', () => {
    const supports = FORM_SECTIONS.find((s) => s.id === 'supports');
    expect(supports).toMatchObject({ number: 7, title: 'Apoyos de aprendizaje', description: 'Escribe acciones concretas, no diagnósticos.' });
    expect(sectionStates({ missing: [], restricted: new Set<never>() }).supports).toBe('optional');
  });

  it('is Restringido when the caller lacks edit', () => {
    expect(sectionStates({ missing: [], restricted: new Set(['supports'] as const) }).supports).toBe('restricted');
  });

  it('counts as a changed field and never blocks a save', () => {
    expect(changedFields(COMPLETE, { ...COMPLETE, accommodations: 'x' })).toEqual(['accommodations']);
    expect(missingRequired(COMPLETE)).toEqual([]);
    expect(PROFILE_SECTION_FIELDS).toContain('accommodations');
  });
});

describe('unsaved changes', () => {
  it('counts the fields that differ from the saved ones', () => {
    expect(changedFields(COMPLETE, COMPLETE)).toEqual([]);
    const edited = { ...COMPLETE, firstName: 'Ana M', preferredName: 'Anita', phone: '6000-0000' };
    expect(changedFields(COMPLETE, edited)).toEqual(['firstName', 'preferredName', 'phone']);
  });

  it('stops counting a field that goes back to its saved value', () => {
    expect(changedFields(COMPLETE, { ...COMPLETE, firstName: 'X' })).toHaveLength(1);
    expect(changedFields(COMPLETE, { ...COMPLETE, firstName: 'Ana' })).toHaveLength(0);
  });

  it('counts the access checkbox as one change', () => {
    expect(changedFields(COMPLETE, { ...COMPLETE, createAccess: true })).toEqual(['createAccess']);
  });

  it('words the bar: nothing, one, many', () => {
    expect(unsavedLabel(0)).toBe('');
    expect(unsavedLabel(1)).toBe('1 cambio sin guardar');
    expect(unsavedLabel(3)).toBe('3 cambios sin guardar');
  });
});

describe('mapping a failed save onto the form', () => {
  it('puts each missing field on its field', () => {
    const errors = mapSaveError({ status: 400, error: { message: 'Faltan campos', missingFields: ['documentId', 'birthDate'] } });
    expect(Object.keys(errors.fields)).toEqual(['documentId', 'birthDate']);
    expect(errors.fields.documentId).toBe('La cédula es requerida');
    expect(errors.message).toBeNull();
  });

  it('puts a missing emergency list on the contacts section', () => {
    const errors = mapSaveError({ status: 400, error: { message: 'Faltan campos', missingFields: ['emergencyContacts'] } });
    expect(errors.contacts).toBe('Agrega al menos un contacto de emergencia.');
    expect(errors.fields).toEqual({});
    expect(errors.message).toBeNull();
  });

  it('puts the PK refusal on the access checkbox', () => {
    const message = 'PK students do not get their own access.';
    expect(mapSaveError({ status: 400, error: { message, code: 'PK_NO_ACCESS' } })).toEqual({ fields: { createAccess: message }, contacts: null, message: null });
  });

  it('puts a taken email on the access email', () => {
    const errors = mapSaveError({ status: 409, error: { message: 'Ya existe un usuario con ese correo' } });
    expect(errors.fields.accessEmail).toBe('Ya existe un usuario con ese correo');
  });

  it('ignores field names it does not know and keeps other errors as a message', () => {
    expect(mapSaveError({ status: 400, error: { message: ['a', 'b'] } })).toEqual({ fields: {}, contacts: null, message: 'a. b' });
    expect(mapSaveError({ status: 500, error: {} }).message).toBe('Error al guardar el alumno');
    expect(mapSaveError(new Error('sin red')).message).toBe('sin red');
  });

  it('picks the first invalid field in form order for the focus', () => {
    expect(firstInvalidField(['classGroupId', 'documentId', 'accessEmail'])).toBe('documentId');
    expect(firstInvalidField([])).toBeNull();
  });
});

describe('student request', () => {
  const options = { absent: new Set<string>() };

  it('leaves the form-only fields out and sends the group as null when empty', () => {
    const request = studentRequest({ ...COMPLETE, classGroupId: '', createAccess: true, accessEmail: 'a@x.com' }, options);
    expect(request).not.toHaveProperty('studyPlanId');
    expect(request).not.toHaveProperty('createAccess');
    expect(request).not.toHaveProperty('accessEmail');
    expect(request).not.toHaveProperty('studentCode');
    expect(request['classGroupId']).toBeNull();
  });

  it('sends the dates as dates, and no birth date when empty', () => {
    const request = studentRequest({ ...COMPLETE, enrolledAt: '2026-03-02' }, options);
    expect(request['birthDate']).toEqual(new Date('2015-05-01'));
    expect(request['enrolledAt']).toEqual(new Date('2026-03-02'));
    expect(studentRequest({ ...COMPLETE, birthDate: '' }, options)['birthDate']).toBeUndefined();
  });

  it('on update sends only the changed fields', () => {
    const request = studentRequest({ ...COMPLETE, phone: '6000-0000' }, { ...options, only: new Set(['phone']) });
    expect(request).toEqual({ phone: '6000-0000' });
    const cleared = studentRequest({ ...COMPLETE, classGroupId: '' }, { ...options, only: new Set(['classGroupId']) });
    expect(cleared).toEqual({ classGroupId: null });
  });

  it('never sends fields the caller could not read, nor the old health columns (health has its own endpoint)', () => {
    const request = studentRequest(COMPLETE, { absent: new Set(['documentId', 'phone']) });
    for (const field of ['documentId', 'phone', 'bloodType', 'allergies', 'medicalNotes']) expect(request).not.toHaveProperty(field);
    expect(request).toHaveProperty('firstName');
  });

  it('sends the learning supports like any field, and leaves them out when restricted (FR .12)', () => {
    const model = { ...COMPLETE, accommodations: 'Sentarla cerca de la pizarra' };
    expect(studentRequest(model, options)['accommodations']).toBe('Sentarla cerca de la pizarra');
    expect(studentRequest(model, { absent: new Set(['accommodations']) })).not.toHaveProperty('accommodations');
    expect(studentRequest(model, { ...options, only: new Set(['accommodations']) })).toEqual({ accommodations: 'Sentarla cerca de la pizarra' });
  });
});

describe('PK and wording', () => {
  it('recognises PK plans by plan and degree names', () => {
    expect(isPkPlan({ name: 'Pre-Kínder' })).toBe(true);
    expect(isPkPlan({ name: 'Nivel 1', degree: { shortName: 'PK' } })).toBe(true);
    expect(isPkPlan({ name: 'Kínder' })).toBe(true);
    expect(isPkPlan({ name: 'Kinder' })).toBe(true);
    expect(isPkPlan({ name: 'KINDER 2' })).toBe(true);
    expect(isPkPlan({ name: 'Nivel 1', degree: { name: 'Kínder' } })).toBe(true);
    // K + i + a combining accent + nder (decomposed form).
    expect(isPkPlan({ name: 'K\u0069\u0301nder' })).toBe(true);
    // A longer word that only starts with it is not the level.
    expect(isPkPlan({ name: 'Kinderland Academy' })).toBe(false);
    expect(isPkPlan({ name: '3° Primaria', degree: { name: 'Primaria' } })).toBe(false);
    expect(isPkPlan(null)).toBe(false);
  });

  it('says la or el for the access checkbox', () => {
    expect(studentArticle('FEMALE')).toBe('la');
    expect(studentArticle('MALE')).toBe('el');
    expect(studentArticle('')).toBe('el/la');
  });
});

describe('household field (PPL-002 BR .4)', () => {
  it('asks a new record for a household, until one is chosen or a new one is drafted', () => {
    expect(missingRequired({ ...COMPLETE, householdId: '' })).toEqual(['householdId']);
    expect(missingRequired({ ...COMPLETE, householdId: '' }, { householdPending: true })).toEqual([]);
    expect(blockingRequired({ ...COMPLETE, householdId: '' }, null)).toEqual(['householdId']);
  });

  it('is part of the Familia section and is not a field of the profile', () => {
    expect(FIELD_SECTIONS.householdId).toBe('family');
    expect(PROFILE_SECTION_FIELDS).not.toContain('address');
    expect(REQUIRED_MESSAGES.householdId).toBe('Asigna un hogar al estudiante.');
  });

  it('blocks an edit only when the household was changed to nothing, like the other fields', () => {
    expect(blockingRequired({ ...COMPLETE, householdId: '' }, COMPLETE)).toEqual(['householdId']);
    expect(blockingRequired({ ...COMPLETE, firstName: 'Ana M' }, COMPLETE)).toEqual([]);
    // An incomplete legacy record without a household still saves other changes.
    const legacy = { ...COMPLETE, householdId: '' };
    expect(blockingRequired({ ...legacy, firstName: 'Ana M' }, legacy)).toEqual([]);
  });

  it('counts a move to another household as one change, and sends only the id', () => {
    expect(changedFields(COMPLETE, { ...COMPLETE, householdId: 'H2' })).toEqual(['householdId']);
    const request = studentRequest({ ...COMPLETE, householdId: 'H2' }, { absent: new Set(), only: new Set(['householdId']) });
    expect(request).toEqual({ householdId: 'H2' });
  });

  it('leaves the id out of a create that carries a new household inline, and never sends the address', () => {
    const request = studentRequest({ ...COMPLETE, householdId: '' }, { absent: new Set() });
    expect(request).not.toHaveProperty('householdId');
    expect(request).not.toHaveProperty('address');
  });

  it('never sends a household the caller cannot change', () => {
    expect(studentRequest(COMPLETE, { absent: new Set(['householdId']) })).not.toHaveProperty('householdId');
  });

  it('puts the API refusal "Asigna un hogar al estudiante." on the household', () => {
    const error = { status: 400, error: { message: 'Asigna un hogar al estudiante.', missingFields: ['householdId'] } };
    expect(mapSaveError(error)).toEqual({ fields: { householdId: 'Asigna un hogar al estudiante.' }, contacts: null, message: null });
  });
});
