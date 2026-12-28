import {
  absentFields,
  addEducation,
  bioCounter,
  blockingRequired,
  changedFields,
  createRequest,
  educationBlocksSubmit,
  educationChanges,
  educationDrafts,
  educationIssues,
  educationRequest,
  EMPTY_TEACHER_FORM,
  firstInvalidField,
  limitErrors,
  mapSaveError,
  missingRequired,
  patchRequest,
  privateRequest,
  removeEducation,
  roleDescription,
  roleChoiceLabel,
  selfPatchRequest,
  SELF_BAR_NOTE,
  ME_PATCH_FIELDS,
  roleOptionLabel,
  ROLE_UNASSIGNABLE,
  sectionStates,
  TEACHER_FORM_SECTIONS,
  TeacherFormModel,
  unsavedLabel,
  visibleSections,
  MAX_EDUCATION_ROWS,
} from './teacher-form-state';

const model = (over: Partial<TeacherFormModel> = {}): TeacherFormModel => ({
  ...EMPTY_TEACHER_FORM,
  firstName: 'Ana',
  fatherName: 'Pérez',
  gender: 'FEMALE',
  email: 'ana@school.test',
  documentId: '8-1-1',
  birthDate: '1990-01-02',
  ...over,
});

const admin = { creating: false, self: false, canReadPrivate: true, canChangeRole: true };
const self = { creating: false, self: true, canReadPrivate: true, canChangeRole: false };

describe('sections', () => {
  it('are the six of FR .9, numbered in order', () => {
    expect(TEACHER_FORM_SECTIONS.map((s) => `${s.number} ${s.label}`)).toEqual([
      '1 Foto',
      '2 Identidad',
      '3 Perfil público',
      '4 Comunicación',
      '5 Asignación y acceso',
      '6 Datos privados',
    ]);
  });

  it("drop Asignación y acceso from the teacher's own form and renumber to five", () => {
    expect(visibleSections({ self: false })).toHaveLength(6);
    const own = visibleSections({ self: true });
    expect(own.map((s) => s.id)).toEqual(['photo', 'identity', 'profile', 'communication', 'private']);
    expect(own.map((s) => s.number)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('menu states', () => {
  const states = (over: Partial<Parameters<typeof sectionStates>[0]> = {}) =>
    sectionStates({ missing: [], restricted: new Set(), ...over });

  it('marks the sections with required fields Completo, the others Opcional', () => {
    expect(states()).toEqual({
      photo: 'optional',
      identity: 'complete',
      profile: 'optional',
      communication: 'optional',
      access: 'complete',
      private: 'complete',
    });
  });

  it('marks a section with a required field empty Falta, and a restricted one Restringido over everything', () => {
    expect(states({ missing: ['firstName'] }).identity).toBe('missing');
    expect(states({ missing: ['documentId'], restricted: new Set(['private']) }).private).toBe('restricted');
  });

  it('marks a section with a value to fix (over a limit, a bad education row) Falta', () => {
    expect(states({ invalid: new Set(['profile']) }).profile).toBe('missing');
  });
});

describe('required fields', () => {
  it('asks for the names, gender, login, cédula and birth date on a new record', () => {
    expect(missingRequired(EMPTY_TEACHER_FORM, { creating: true })).toEqual(['firstName', 'fatherName', 'gender', 'email', 'documentId', 'birthDate']);
  });

  it('does not ask for the login on an edit, nor for what the caller cannot read', () => {
    expect(missingRequired(EMPTY_TEACHER_FORM, { absent: absentFields({ ...admin, canReadPrivate: false }) })).toEqual(['firstName', 'fatherName', 'gender']);
  });

  it('blocks an edit only on what was changed or cleared, so a legacy gap still saves other changes', () => {
    const saved = model({ gender: '' });
    expect(blockingRequired(model({ gender: '', bio: 'Hola' }), saved)).toEqual([]);
    expect(blockingRequired(model({ firstName: '' }), model())).toEqual(['firstName']);
    expect(blockingRequired(EMPTY_TEACHER_FORM, null)).toContain('email');
  });
});

describe('limits (BR .1)', () => {
  it('turns the counter danger past 280 and not at 280', () => {
    expect(bioCounter('x'.repeat(280))).toEqual({ text: '280 / 280', over: false, tone: 'muted' });
    expect(bioCounter('x'.repeat(281))).toEqual({ text: '281 / 280', over: true, tone: 'danger' });
    expect(bioCounter('')).toMatchObject({ text: '0 / 280', over: false });
  });

  it('flags a bio of 281, office hours of 121 and a code over 40, and nothing at the limits', () => {
    expect(Object.keys(limitErrors(model({ bio: 'x'.repeat(281), officeHours: 'y'.repeat(121), employeeCode: 'z'.repeat(41) })))).toEqual(['bio', 'officeHours', 'employeeCode']);
    expect(limitErrors(model({ bio: 'x'.repeat(280), officeHours: 'y'.repeat(120), employeeCode: 'z'.repeat(40) }))).toEqual({});
  });
});

describe('unsaved changes', () => {
  it('counts the fields that differ from the saved record', () => {
    const saved = model();
    expect(changedFields(saved, saved)).toEqual([]);
    expect(changedFields(saved, model({ bio: 'Hola', title: 'Dra.', acceptsParentMessages: false }))).toEqual(['title', 'bio', 'acceptsParentMessages']);
  });

  it('words the count', () => {
    expect(unsavedLabel(0)).toBe('');
    expect(unsavedLabel(1)).toBe('1 cambio sin guardar');
    expect(unsavedLabel(3)).toBe('3 cambios sin guardar');
  });
});

describe('education rows', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  const rows = (...items: { degree: string; institution?: string; year?: number }[]) => educationDrafts(items);

  it('adds a blank row and removes one by key, never past the maximum', () => {
    let list = educationDrafts([]);
    list = addEducation(list);
    expect(list).toHaveLength(1);
    expect(removeEducation(list, list[0].key)).toEqual([]);
    for (let i = 0; i < MAX_EDUCATION_ROWS + 5; i++) list = addEducation(list);
    expect(list).toHaveLength(MAX_EDUCATION_ROWS);
  });

  it('requires a degree; the year is four digits and not in the future', () => {
    const [row] = rows({ degree: '', institution: 'UP', year: 2015 });
    expect(educationIssues([row], now)).toEqual([{ key: row.key, degree: 'Escribe el título' }]);
    const [short] = educationDrafts([{ degree: 'x', year: 999 }]);
    expect(educationIssues([short], now)[0].year).toBe('El año debe tener cuatro dígitos');
    const [future] = educationDrafts([{ degree: 'x', year: 2027 }]);
    expect(educationIssues([future], now)[0].year).toBe('El año no puede ser futuro');
    const [ok] = educationDrafts([{ degree: 'x', year: 2026 }]);
    expect(educationIssues([ok], now)).toEqual([]);
  });

  it('ignores a row left completely empty, and blocks the save only for a bad one', () => {
    const empty = addEducation([]);
    expect(educationIssues(empty, now)).toEqual([]);
    expect(educationBlocksSubmit(empty, now)).toBe(false);
    const bad = rows({ degree: 'x', year: 20150 });
    expect(educationBlocksSubmit(bad, now)).toBe(true);
  });

  it('builds the request: trimmed, in order, empty rows dropped, year as a number or null', () => {
    const list = [...rows({ degree: '  Licenciatura  ', institution: ' UP ', year: 2015 }), ...addEducation([]).slice(0, 1), ...rows({ degree: 'Curso' })];
    expect(educationRequest(list)).toEqual([
      { degree: 'Licenciatura', institution: 'UP', year: 2015 },
      { degree: 'Curso', institution: '', year: null },
    ]);
  });

  it('counts added, removed and edited rows against the saved list', () => {
    const saved = [{ degree: 'A', institution: 'X', year: 2000 }, { degree: 'B' }];
    expect(educationChanges(saved, educationDrafts(saved))).toBe(0);
    expect(educationChanges(saved, educationDrafts([saved[0]]))).toBe(1);
    expect(educationChanges(saved, educationDrafts([{ ...saved[0], year: 2001 }, saved[1]]))).toBe(1);
    expect(educationChanges(saved, [...educationDrafts(saved), ...addEducation([])])).toBe(0); // a blank row is nothing yet
    expect(educationChanges([], educationDrafts(saved))).toBe(2);
    expect(educationChanges(null, [])).toBe(0);
  });
});

describe('role select', () => {
  const coord = { id: 'r1', name: 'Coordinación', description: 'Coordina el ciclo', custom: true, extraPermissions: ['MANAGE_GRADES', 'VIEW_STAFF_PRIVATE'], assignable: true };
  const plain = { id: 'r0', name: 'Docente', description: 'Rol base', custom: false, extraPermissions: [], assignable: true };

  it('labels each option with what it adds over Docente', () => {
    expect(roleOptionLabel(coord)).toBe('Coordinación · +2 permisos');
    expect(roleOptionLabel({ ...coord, extraPermissions: ['X'] })).toBe('Coordinación · +1 permiso');
    expect(roleOptionLabel(plain)).toBe('Docente');
  });

  it('adds a short reason to an option the caller cannot assign', () => {
    expect(roleChoiceLabel(coord)).toBe('Coordinación · +2 permisos');
    expect(roleChoiceLabel({ ...coord, assignable: false, reason: 'Tiene permisos que tú no tienes.' })).toBe(
      'Coordinación · +2 permisos · Tiene permisos que tú no tienes.',
    );
    expect(roleChoiceLabel({ ...plain, assignable: false })).toBe(`Docente · ${ROLE_UNASSIGNABLE}`);
  });

  it('describes the chosen role and its extras', () => {
    expect(roleDescription(coord)).toBe('Coordina el ciclo Añade a Docente: MANAGE_GRADES, VIEW_STAFF_PRIVATE.');
    expect(roleDescription(plain)).toBe('Rol base No añade permisos a Docente.');
    expect(roleDescription(null)).toBe('');
  });
});

describe('what is sent', () => {
  const saved = model({ roleId: 'r0' });

  it('hides from the teacher editing themself the access fields, and from a caller who cannot read the private ones', () => {
    expect([...absentFields(self)].sort()).toEqual(['email', 'employeeCode', 'hiredAt', 'roleId']);
    const noPrivate = absentFields({ ...admin, canReadPrivate: false });
    for (const field of ['documentId', 'birthDate', 'phoneNumber', 'personalEmail', 'address', 'shareBirthday']) expect(noPrivate.has(field as never)).toBe(true);
  });

  it('never sends the role on one\'s own record, and sends it only when it changed', () => {
    const own = { ...admin, ownRecord: true };
    expect(absentFields(own).has('roleId')).toBe(true);
    expect(patchRequest('T1', saved, model({ roleId: 'r1', bio: 'Hola' }), absentFields(own))).toEqual({ id: 'T1', bio: 'Hola' });
    // Someone else's record: an unchanged role is not sent, a changed one is.
    expect(absentFields(admin).has('roleId')).toBe(false);
    expect(patchRequest('T1', saved, model({ roleId: 'r0', bio: 'Hola' }), absentFields(admin))).toEqual({ id: 'T1', bio: 'Hola' });
    expect(patchRequest('T1', saved, model({ roleId: 'r0' }), absentFields(admin))).toBeNull();
    expect(patchRequest('T1', saved, model({ roleId: 'r1' }), absentFields(admin))).toEqual({ id: 'T1', roleId: 'r1' });
    // A new teacher is not "own record".
    expect(absentFields({ ...admin, creating: true, ownRecord: true }).has('roleId')).toBe(false);
  });

  it('never lets an admin send the birthday switch, and gives a caller without role rights no role', () => {
    expect(absentFields(admin).has('shareBirthday')).toBe(true);
    expect(absentFields({ ...admin, canChangeRole: false }).has('roleId')).toBe(true);
    expect(absentFields(self).has('shareBirthday')).toBe(false);
  });

  it('updates with the changed fields only, the private ones apart', () => {
    const absent = absentFields(admin);
    const changed = model({ roleId: 'r1', bio: 'Hola', title: 'Dra.', employeeCode: ' EMP-1 ', hiredAt: '2020-01-01', documentId: '9-9-9', phoneNumber: '555' });
    expect(patchRequest('T1', saved, changed, absent)).toEqual({ id: 'T1', title: 'Dra.', bio: 'Hola', employeeCode: 'EMP-1', hiredAt: '2020-01-01', roleId: 'r1' });
    expect(privateRequest(saved, changed, absent)).toEqual({ documentId: '9-9-9', phoneNumber: '555' });
    expect(patchRequest('T1', saved, saved, absent)).toBeNull();
    expect(privateRequest(saved, saved, absent)).toBeNull();
  });

  it('sends a cleared title, code and hire date as null, and teaching since as a number', () => {
    const before = model({ roleId: 'r0', title: 'Dr.', employeeCode: 'E', hiredAt: '2020-01-01', teacherSince: '2010' });
    const cleared = model({ roleId: 'r0', title: '', employeeCode: '', hiredAt: '', teacherSince: '2011' });
    expect(patchRequest('T1', before, cleared, absentFields(admin))).toEqual({ id: 'T1', title: null, employeeCode: null, hiredAt: null, teacherSince: 2011 });
  });

  it('sends nothing private for a caller who cannot read it, and never the work email', () => {
    const absent = absentFields({ ...admin, canReadPrivate: false });
    const changed = model({ roleId: 'r0', documentId: 'x', email: 'other@school.test', bio: 'Hola' });
    expect(privateRequest(saved, changed, absent)).toBeNull();
    expect(patchRequest('T1', saved, changed, absent)).toEqual({ id: 'T1', bio: 'Hola' });
  });

  it("sends the teacher's own private four, with the switch, and drops the locked ones", () => {
    const absent = absentFields(self);
    const locked = new Set(['firstName', 'documentId', 'birthDate', 'gender']);
    const changed = model({ address: 'Av. 1', shareBirthday: true, documentId: 'hack', firstName: 'Hack', bio: 'Hola' });
    expect(privateRequest(model(), changed, absent, locked)).toEqual({ address: 'Av. 1', shareBirthday: true });
    expect(patchRequest('T1', model(), changed, absent, locked)).toEqual({ id: 'T1', bio: 'Hola' });
  });

  it('creates with every field of the caller, flat, without office hours, the switch and an empty role', () => {
    const request = createRequest(model({ title: 'Prof.', officeHours: 'Lunes', employeeCode: 'EMP-1', birthDate: '1990-01-02' }), absentFields({ ...admin, creating: true }));
    expect(request).toMatchObject({ title: 'Prof.', firstName: 'Ana', email: 'ana@school.test', employeeCode: 'EMP-1', documentId: '8-1-1', middleName: null });
    expect(request['birthDate']).toEqual(new Date('1990-01-02'));
    for (const key of ['officeHours', 'acceptsParentMessages', 'shareBirthday', 'roleId']) expect(request).not.toHaveProperty(key);
    expect(createRequest(model({ roleId: 'r1' }), new Set())).toMatchObject({ roleId: 'r1' });
  });
});

describe('server errors', () => {
  it('@FR-LOC-001.9 puts a taken employee code on its field, whatever the language of its text', () => {
    const error = { message: 'That employee code is already in use.', code: 'EMPLOYEE_CODE_IN_USE' };
    expect(mapSaveError({ status: 409, error })).toEqual({ fields: { employeeCode: error.message }, message: null });
  });

  it('keeps any other refusal as a message, with a generic fallback', () => {
    expect(mapSaveError({ status: 400, error: { message: ['La bio debe tener hasta 280 caracteres', 'otro'] } }).message).toBe('La bio debe tener hasta 280 caracteres. otro');
    expect(mapSaveError({ status: 409, error: { message: 'Ese correo ya pertenece a una cuenta de otra organización' } }).fields).toEqual({});
    expect(mapSaveError(null).message).toBe('Error al guardar el docente');
  });

  it('focuses the first invalid field in form order', () => {
    expect(firstInvalidField(['documentId', 'bio', 'firstName'])).toBe('firstName');
    expect(firstInvalidField([])).toBeNull();
  });
});

describe('the self form state (PPL-003-S04)', () => {
  const saved = model({ bio: 'Hola', officeHours: '', acceptsParentMessages: true });

  it('names the five fields of PATCH /teachers/me, the BR .2 whitelist', () => {
    expect([...ME_PATCH_FIELDS]).toEqual(['title', 'bio', 'teacherSince', 'officeHours', 'acceptsParentMessages']);
  });

  it('sends only the changed whitelisted fields', () => {
    const changed = { ...saved, title: 'Dra.', bio: 'Nueva', teacherSince: '2012', officeHours: 'Lunes', acceptsParentMessages: false };
    expect(selfPatchRequest(saved, changed)).toEqual({ title: 'Dra.', bio: 'Nueva', teacherSince: 2012, officeHours: 'Lunes', acceptsParentMessages: false });
    expect(selfPatchRequest(saved, { ...saved, bio: 'Nueva' })).toEqual({ bio: 'Nueva' });
  });

  it('sends no id, no locked field, no private field and no education', () => {
    const changed = { ...saved, firstName: 'Hack', fatherName: 'Hack', gender: 'MALE', documentId: 'x', birthDate: '2000-01-01', phoneNumber: '1', address: 'a', personalEmail: 'a@b.c', shareBirthday: true, employeeCode: 'E', hiredAt: '2020-01-01', roleId: 'r', email: 'o@s.t', bio: 'Nueva' };
    const request = selfPatchRequest(saved, changed)!;
    expect(request).toEqual({ bio: 'Nueva' });
    expect(request).not.toHaveProperty('id');
    expect(selfPatchRequest(saved, { ...changed, bio: saved.bio })).toBeNull();
  });

  it('clears a title, the year and the office hours with null', () => {
    const before = { ...saved, title: 'Dr.', teacherSince: '2010', officeHours: 'Lunes' };
    expect(selfPatchRequest(before, { ...before, title: '', teacherSince: '', officeHours: '' })).toEqual({ title: null, teacherSince: null, officeHours: '' });
  });

  it('keeps the private four (with the switch) for PUT …/private, and the locked fields out of both', () => {
    const absent = absentFields(self);
    const locked = new Set(['firstName', 'documentId', 'birthDate', 'gender']);
    const changed = { ...saved, shareBirthday: true, phoneNumber: '555', bio: 'Nueva', documentId: 'hack' };
    expect(privateRequest(saved, changed, absent, locked)).toEqual({ phoneNumber: '555', shareBirthday: true });
  });

  it('runs five sections, counts the unsaved fields and notes what RR. HH. changes', () => {
    expect(visibleSections({ self: true }).map((s) => s.label)).toEqual(['Foto', 'Identidad', 'Perfil público', 'Comunicación', 'Datos privados']);
    expect(changedFields(saved, { ...saved, bio: 'x', shareBirthday: true })).toHaveLength(2);
    expect(unsavedLabel(2)).toBe('2 cambios sin guardar');
    expect(SELF_BAR_NOTE).toBe('Los campos en gris los cambia RR. HH.');
  });
});
