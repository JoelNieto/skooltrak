/**
 * The state rules of the teacher form (PPL-003-S03 FR .9, BR .1 to .4), kept apart from the component so they
 * are plain functions: the sections and their menu states, the limits, what is missing, the unsaved-change
 * count, the education rows and how a server error lands on the fields. Mirrors `student-form-state.ts`.
 */

/** The sections of the form. Datos privados (6) is saved through its own endpoint, like the education list. */
export type TeacherSectionId = 'photo' | 'identity' | 'profile' | 'communication' | 'access' | 'private';

export interface TeacherFormSection {
  id: TeacherSectionId;
  /** Shown as "N · Label" on the card and in the menu. */
  number: number;
  label: string;
  title: string;
  description: string;
}

export const TEACHER_FORM_SECTIONS: readonly TeacherFormSection[] = [
  {
    id: 'photo',
    number: 1,
    label: 'Foto',
    title: 'Foto de perfil',
    description: 'La gestiona la docente. Administración puede retirarla si no cumple las normas.',
  },
  { id: 'identity', number: 2, label: 'Identidad', title: 'Identidad', description: 'Nombres como aparecen en la cédula.' },
  { id: 'profile', number: 3, label: 'Perfil público', title: 'Perfil público', description: 'Lo que ven familias, estudiantes y colegas.' },
  {
    id: 'communication',
    number: 4,
    label: 'Comunicación',
    title: 'Comunicación',
    description: 'Cómo y cuándo pueden contactarla las familias.',
  },
  {
    id: 'access',
    number: 5,
    label: 'Asignación y acceso',
    title: 'Asignación y acceso',
    description: 'Solo Administración. La docente no ve esta sección.',
  },
  { id: 'private', number: 6, label: 'Datos privados', title: 'Datos privados', description: 'Nunca se muestran a familias ni a colegas.' },
];

/**
 * The sections the caller sees, numbered in order: the teacher editing themself has no *Asignación y acceso*
 * (FR .10), so their form runs 1 to 5.
 */
export function visibleSections(options: { self: boolean }): TeacherFormSection[] {
  return TEACHER_FORM_SECTIONS.filter((section) => !(options.self && section.id === 'access')).map((section, index) => ({
    ...section,
    number: index + 1,
  }));
}

/** FR .1: how the teacher is addressed. */
export const TEACHER_TITLES = ['Prof.', 'Lic.', 'Mgtr.', 'Dr.', 'Dra.'] as const;

/** BR .1 */
export const BIO_MAX = 280;
export const OFFICE_HOURS_MAX = 120;
export const EMPLOYEE_CODE_MAX = 40;

/** What the form edits. Dates are `YYYY-MM-DD`, the year and the numbers are text until saved. */
export interface TeacherFormModel {
  title: string;
  firstName: string;
  middleName: string;
  fatherName: string;
  motherName: string;
  gender: string;
  teacherSince: string;
  bio: string;
  officeHours: string;
  acceptsParentMessages: boolean;
  /** The work email: the login. Only typed on create; it can't be changed here afterwards. */
  email: string;
  employeeCode: string;
  hiredAt: string;
  /** The account's role (BR .4); empty on create means the seeded `TEACHER`. */
  roleId: string;
  documentId: string;
  birthDate: string;
  phoneNumber: string;
  personalEmail: string;
  address: string;
  /** *Mostrar mi cumpleaños a mis colegas*: the teacher's own switch, never sent by anyone else (BR .6). */
  shareBirthday: boolean;
}

export type TeacherField = keyof TeacherFormModel;

export const EMPTY_TEACHER_FORM: TeacherFormModel = {
  title: '',
  firstName: '',
  middleName: '',
  fatherName: '',
  motherName: '',
  gender: '',
  teacherSince: '',
  bio: '',
  officeHours: '',
  acceptsParentMessages: true,
  email: '',
  employeeCode: '',
  hiredAt: '',
  roleId: '',
  documentId: '',
  birthDate: '',
  phoneNumber: '',
  personalEmail: '',
  address: '',
  shareBirthday: false,
};

/** Which section holds each field, in the order the form shows them (the first invalid one takes the focus). */
export const FIELD_SECTIONS: Record<TeacherField, TeacherSectionId> = {
  title: 'identity',
  firstName: 'identity',
  middleName: 'identity',
  fatherName: 'identity',
  motherName: 'identity',
  gender: 'identity',
  teacherSince: 'profile',
  bio: 'profile',
  officeHours: 'communication',
  acceptsParentMessages: 'communication',
  email: 'access',
  employeeCode: 'access',
  hiredAt: 'access',
  roleId: 'access',
  documentId: 'private',
  birthDate: 'private',
  phoneNumber: 'private',
  personalEmail: 'private',
  address: 'private',
  shareBirthday: 'private',
};

export const TEACHER_FIELD_ORDER = Object.keys(FIELD_SECTIONS) as TeacherField[];

/** The fields of `TeacherPrivate`: saved with `PUT /teachers/:id/private`, and only by a caller who can read them. */
export const PRIVATE_FIELDS = ['documentId', 'birthDate', 'phoneNumber', 'personalEmail', 'address', 'shareBirthday'] as const satisfies readonly TeacherField[];
const isPrivate = (field: string) => (PRIVATE_FIELDS as readonly string[]).includes(field);

/** *"Pide el cambio a RR. HH."*: shown on the fields only Administración changes, in the teacher's own form. */
export const LOCKED_HINT = 'Pide el cambio a RR. HH.';

/** What the form knows about the caller: from the server's `sections`, never from roles. */
export interface FormContext {
  creating: boolean;
  /** The teacher editing themself (`sections.edit === 'self'`). */
  self: boolean;
  /** `sections.private === 'full'`; always true on create (the admin types them). */
  canReadPrivate: boolean;
  /** `sections.edit === 'full'` (admins and MANAGE_TEACHERS): may set the role. */
  canChangeRole: boolean;
  /** Editing one's own record (`viewer === 'self'`): nobody changes their own role, so the role is read-only and never sent. */
  ownRecord?: boolean;
}

/** Fields that are not part of the form for this caller: neither shown nor sent. */
export function absentFields(context: FormContext): Set<TeacherField> {
  const absent = new Set<TeacherField>();
  if (!context.canReadPrivate) for (const field of PRIVATE_FIELDS) absent.add(field);
  // The birthday switch is the teacher's alone (BR .6): the admin form never sends it.
  if (!context.self) absent.add('shareBirthday');
  if (context.self) for (const field of ['email', 'employeeCode', 'hiredAt', 'roleId'] as const) absent.add(field);
  else if (!context.canChangeRole || (context.ownRecord && !context.creating)) absent.add('roleId');
  // Office hours and the parent-messages switch exist on create too: they are sent after the teacher exists.
  return absent;
}

export const REQUIRED_MESSAGES: Partial<Record<TeacherField, string>> = {
  firstName: 'Primer nombre es requerido',
  fatherName: 'Apellido paterno es requerido',
  gender: 'Género es requerido',
  email: 'Correo electrónico es requerido',
  documentId: 'Nro. documento es requerido',
  birthDate: 'Fecha de nacimiento es requerida',
};

const REQUIRED_FIELDS = ['firstName', 'fatherName', 'gender', 'email', 'documentId', 'birthDate'] as const satisfies readonly TeacherField[];

function isBlank(value: string | boolean): boolean {
  return typeof value === 'string' ? value.trim() === '' : !value;
}

/** The required fields still empty, in form order; fields that are absent for the caller aren't asked. */
export function missingRequired(model: TeacherFormModel, options: { absent?: ReadonlySet<string>; creating?: boolean } = {}): TeacherField[] {
  return TEACHER_FIELD_ORDER.filter((field) => {
    if (!(REQUIRED_FIELDS as readonly string[]).includes(field) || options.absent?.has(field)) return false;
    // The login is typed once, on create.
    if (field === 'email' && !options.creating) return false;
    return isBlank(model[field]);
  });
}

/**
 * What stops a save: a new record needs every required field; an edit checks only what the user changed or
 * cleared, so a legacy record with a gap still saves other changes.
 */
export function blockingRequired(
  model: TeacherFormModel,
  saved: TeacherFormModel | null,
  options: { absent?: ReadonlySet<string> } = {},
): TeacherField[] {
  if (!saved) return missingRequired(model, { ...options, creating: true });
  const changed = new Set(changedFields(saved, model));
  return missingRequired(model, options).filter((field) => changed.has(field));
}

/** The counter under the bio: *"12 / 280"*, in `danger` over the limit (BR .1). */
export function bioCounter(bio: string): { text: string; over: boolean; tone: 'danger' | 'muted' } {
  const over = bio.length > BIO_MAX;
  return { text: `${bio.length} / ${BIO_MAX}`, over, tone: over ? 'danger' : 'muted' };
}

export const BIO_LIMIT_MESSAGE = `La bio admite hasta ${BIO_MAX} caracteres.`;
export const OFFICE_HOURS_LIMIT_MESSAGE = `El horario admite hasta ${OFFICE_HOURS_MAX} caracteres.`;

/** BR .1: the fields over their limit, each with its message. The form disables saving while there is any. */
export function limitErrors(model: Pick<TeacherFormModel, 'bio' | 'officeHours' | 'employeeCode'>): Partial<Record<TeacherField, string>> {
  const errors: Partial<Record<TeacherField, string>> = {};
  if (model.bio.length > BIO_MAX) errors.bio = BIO_LIMIT_MESSAGE;
  if (model.officeHours.length > OFFICE_HOURS_MAX) errors.officeHours = OFFICE_HOURS_LIMIT_MESSAGE;
  if (model.employeeCode.length > EMPLOYEE_CODE_MAX) errors.employeeCode = `El código admite hasta ${EMPLOYEE_CODE_MAX} caracteres.`;
  return errors;
}

export type SectionState = 'complete' | 'missing' | 'restricted' | 'optional';

export const SECTION_STATE_LABELS: Record<SectionState, string> = {
  complete: 'Completo',
  missing: 'Falta',
  restricted: 'Restringido',
  optional: 'Opcional',
};

/** Sections that hold a required field. */
const REQUIRED_SECTIONS: ReadonlySet<TeacherSectionId> = new Set<TeacherSectionId>(['identity', 'access', 'private']);

/**
 * The menu state of each section, from the form and not from roles: *Restringido* when the caller can't edit
 * it, *Falta* when a required field is empty or a value is over its limit or refused, *Completo* when it has
 * required fields and all are filled, else *Opcional*.
 */
export function sectionStates(input: {
  missing: readonly TeacherField[];
  restricted: ReadonlySet<TeacherSectionId>;
  /** Sections with a value to fix: over a limit, a bad education row, a refusal from the server. */
  invalid?: ReadonlySet<TeacherSectionId>;
}): Record<TeacherSectionId, SectionState> {
  const withMissing = new Set(input.missing.map((field) => FIELD_SECTIONS[field]));
  for (const id of input.invalid ?? []) withMissing.add(id);
  const states = {} as Record<TeacherSectionId, SectionState>;
  for (const { id } of TEACHER_FORM_SECTIONS) {
    states[id] = input.restricted.has(id) ? 'restricted' : withMissing.has(id) ? 'missing' : REQUIRED_SECTIONS.has(id) ? 'complete' : 'optional';
  }
  return states;
}

/** The fields whose value differs from the saved one. */
export function changedFields(saved: TeacherFormModel, current: TeacherFormModel): TeacherField[] {
  return TEACHER_FIELD_ORDER.filter((field) => saved[field] !== current[field]);
}

/** "3 cambios sin guardar"; empty when there are none (the bar hides it). */
export function unsavedLabel(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? '1 cambio sin guardar' : `${count} cambios sin guardar`;
}

// ── Education (FR .4, .9) ───────────────────────────────────────────────────────────────────────────

/** A row of the education list as the form edits it; `key` only identifies it in the list. */
export interface EducationDraft {
  key: number;
  degree: string;
  institution: string;
  /** Four digits, or empty. */
  year: string;
}

export interface SavedEducation {
  degree: string;
  institution?: string | null;
  year?: number | null;
}

export const MAX_EDUCATION_ROWS = 20;
export const DEGREE_REQUIRED = 'Escribe el título';
export const YEAR_FORMAT = 'El año debe tener cuatro dígitos';
export const YEAR_FUTURE = 'El año no puede ser futuro';

let nextKey = 1;

export function educationDrafts(rows: readonly SavedEducation[] | null | undefined): EducationDraft[] {
  return (rows ?? []).map((row) => ({ key: nextKey++, degree: row.degree, institution: row.institution ?? '', year: row.year ? String(row.year) : '' }));
}

export function canAddEducation(rows: readonly EducationDraft[]): boolean {
  return rows.length < MAX_EDUCATION_ROWS;
}

export function addEducation(rows: readonly EducationDraft[]): EducationDraft[] {
  return canAddEducation(rows) ? [...rows, { key: nextKey++, degree: '', institution: '', year: '' }] : [...rows];
}

export function removeEducation(rows: readonly EducationDraft[], key: number): EducationDraft[] {
  return rows.filter((row) => row.key !== key);
}

const isEmptyRow = (row: EducationDraft) => !row.degree.trim() && !row.institution.trim() && !row.year.trim();

/** The rows with something typed: a row left empty is ignored, not an error. */
function filled(rows: readonly EducationDraft[]): EducationDraft[] {
  return rows.filter((row) => !isEmptyRow(row));
}

export interface EducationIssue {
  key: number;
  degree?: string;
  year?: string;
}

/** What is wrong in each row (BR of the spec): the degree is required; the year is four digits and not in the future. */
export function educationIssues(rows: readonly EducationDraft[], now: Date = new Date()): EducationIssue[] {
  const issues: EducationIssue[] = [];
  for (const row of filled(rows)) {
    const issue: EducationIssue = { key: row.key };
    if (!row.degree.trim()) issue.degree = DEGREE_REQUIRED;
    const year = row.year.trim();
    if (year) {
      if (!/^\d{4}$/.test(year)) issue.year = YEAR_FORMAT;
      else if (Number(year) > now.getFullYear()) issue.year = YEAR_FUTURE;
    }
    if (issue.degree || issue.year) issues.push(issue);
  }
  return issues;
}

/** Whether the education list stops the save. */
export function educationBlocksSubmit(rows: readonly EducationDraft[], now: Date = new Date()): boolean {
  return educationIssues(rows, now).length > 0;
}

/** The body of `PUT /teachers/:id/education`: the filled rows, in order. */
export function educationRequest(rows: readonly EducationDraft[]): { degree: string; institution: string; year: number | null }[] {
  return filled(rows).map((row) => ({ degree: row.degree.trim(), institution: row.institution.trim(), year: row.year.trim() ? Number(row.year.trim()) : null }));
}

/** How many rows differ from the saved list (added, removed or edited), for the unsaved count. */
export function educationChanges(saved: readonly SavedEducation[] | null | undefined, rows: readonly EducationDraft[]): number {
  const before = (saved ?? []).map((row) => ({ degree: row.degree.trim(), institution: (row.institution ?? '').trim(), year: row.year ?? null }));
  const after = educationRequest(rows);
  let changes = Math.abs(before.length - after.length);
  for (let i = 0; i < Math.min(before.length, after.length); i++) {
    if (before[i].degree !== after[i].degree || before[i].institution !== after[i].institution || before[i].year !== after[i].year) changes++;
  }
  return changes;
}

// ── Roles (BR .4) ───────────────────────────────────────────────────────────────────────────────────

/** An option of the *Rol* select, as `GET /teachers/roles` returns it. */
export interface RoleOption {
  id: string;
  name: string;
  description: string;
  custom: boolean;
  /** What the role adds over `TEACHER`. */
  extraPermissions: string[];
  /** Whether the caller may assign it; false when it holds a permission the caller doesn't. */
  assignable: boolean;
  /** Why not, when `assignable` is false. */
  reason?: string;
}

/** Shown on an option the caller may not assign when the server gives no reason. */
export const ROLE_UNASSIGNABLE = 'Tiene permisos que tú no tienes.';
/** Shown instead of the select on one's own record. */
export const ROLE_SELF_CHANGE = 'No puedes cambiar tu propio rol.';

/** The option's line in the select: *"Coordinación · +3 permisos"*. */
export function roleOptionLabel(role: RoleOption): string {
  const n = role.extraPermissions.length;
  return n ? `${role.name} · +${n} ${n === 1 ? 'permiso' : 'permisos'}` : role.name;
}

/** The option as the select shows it: its line, and the short reason when the caller can't assign it. */
export function roleChoiceLabel(role: RoleOption): string {
  return role.assignable === false ? `${roleOptionLabel(role)} · ${role.reason || ROLE_UNASSIGNABLE}` : roleOptionLabel(role);
}

/** The description under the select for the chosen role: what it is and what it adds over *Docente*. */
export function roleDescription(role: RoleOption | null | undefined): string {
  if (!role) return '';
  const adds = role.extraPermissions.length
    ? `Añade a Docente: ${role.extraPermissions.join(', ')}.`
    : 'No añade permisos a Docente.';
  return [role.description, adds].filter(Boolean).join(' ');
}

// ── Saving ──────────────────────────────────────────────────────────────────────────────────────────

export interface SaveErrors {
  /** Messages per field, shown beside it. */
  fields: Partial<Record<TeacherField, string>>;
  /** What can't be put on a field (a network failure, a refusal with no field). */
  message: string | null;
}

const GENERIC_ERROR = 'Error al guardar el docente';
export const EMPLOYEE_CODE_IN_USE = 'Ese código ya está en uso.';

/** Maps a failed save onto the form: a taken employee code (409) belongs to its field (BR .3); anything else is a message. */
export function mapSaveError(error: unknown): SaveErrors {
  const response = error as { status?: number; error?: { message?: string | string[] } } | null;
  const body = response?.error?.message;
  const text = Array.isArray(body) ? body.join('. ') : body;
  if (response?.status === 409 && text === EMPLOYEE_CODE_IN_USE) return { fields: { employeeCode: text }, message: null };
  return { fields: {}, message: text || (error instanceof Error ? error.message : null) || GENERIC_ERROR };
}

/** The first field, in form order, that has an error: it takes the focus after a failed save. */
export function firstInvalidField(fields: Iterable<TeacherField>): TeacherField | null {
  const invalid = new Set(fields);
  return TEACHER_FIELD_ORDER.find((field) => invalid.has(field)) ?? null;
}

const blankToNull = (value: string) => (value.trim() === '' ? null : value.trim());

/** The value of one field as the API takes it. */
function requestValue(field: TeacherField, model: TeacherFormModel): unknown {
  switch (field) {
    case 'title':
    case 'middleName':
    case 'motherName':
    case 'employeeCode':
    case 'roleId':
      return blankToNull(model[field]);
    case 'teacherSince':
      return model.teacherSince.trim() ? Number.parseInt(model.teacherSince, 10) : null;
    case 'hiredAt':
      return model.hiredAt || null;
    case 'birthDate':
      return model.birthDate ? new Date(model.birthDate) : undefined;
    default:
      return model[field];
  }
}

/**
 * The body of `POST /teachers` (the admin typing a new record): every field present for the caller, the private
 * ones flat as the create endpoint expects. A new teacher's role is the seeded `TEACHER` unless one is chosen.
 * Office hours and the parent-messages switch are sent after the teacher exists, so they stay out.
 */
export function createRequest(model: TeacherFormModel, absent: ReadonlySet<string>): Record<string, unknown> {
  const request: Record<string, unknown> = {};
  for (const field of TEACHER_FIELD_ORDER) {
    if (absent.has(field) || field === 'officeHours' || field === 'acceptsParentMessages' || field === 'shareBirthday') continue;
    if (field === 'roleId' && !model.roleId) continue;
    const value = field === 'email' ? model.email.trim() : requestValue(field, model);
    if (value !== undefined) request[field] = value;
  }
  return request;
}

/** The body of `PATCH /teachers` on an edit: `id` and only the changed fields that aren't private (those go to `PUT …/private`). */
export function patchRequest(
  id: string,
  saved: TeacherFormModel,
  model: TeacherFormModel,
  absent: ReadonlySet<string>,
  locked: ReadonlySet<string> = new Set(),
): Record<string, unknown> | null {
  const request: Record<string, unknown> = {};
  for (const field of changedFields(saved, model)) {
    // The work email can't be changed from this form: it is the login.
    if (absent.has(field) || locked.has(field) || isPrivate(field) || field === 'email') continue;
    request[field] = requestValue(field, model);
  }
  return Object.keys(request).length ? { id, ...request } : null;
}

/** *"Los campos en gris los cambia RR. HH."*: the bottom bar's note in the teacher's own form (PPL-003-S04). */
export const SELF_BAR_NOTE = 'Los campos en gris los cambia RR. HH.';

/** The only fields `PATCH /teachers/me` takes (BR .2); the server refuses any other key with 403. */
export const ME_PATCH_FIELDS = ['title', 'bio', 'teacherSince', 'officeHours', 'acceptsParentMessages'] as const satisfies readonly TeacherField[];

/**
 * The body of `PATCH /teachers/me`: only the changed fields of `ME_PATCH_FIELDS`, or `null` when none changed. Nothing
 * else is ever put in it, so the server's 403 for a locked field can't be tripped by the form.
 */
export function selfPatchRequest(saved: TeacherFormModel, model: TeacherFormModel): Record<string, unknown> | null {
  const request: Record<string, unknown> = {};
  for (const field of changedFields(saved, model)) {
    if ((ME_PATCH_FIELDS as readonly string[]).includes(field)) request[field] = requestValue(field, model);
  }
  return Object.keys(request).length ? request : null;
}

/**
 * The body of `PUT /teachers/:id/private`: only the changed private fields, and only those the caller may write
 * (the teacher: phone, personal email, address and the birthday switch; Administración: the rest, never the switch).
 */
export function privateRequest(
  saved: TeacherFormModel,
  model: TeacherFormModel,
  absent: ReadonlySet<string>,
  locked: ReadonlySet<string> = new Set(),
): Record<string, unknown> | null {
  const request: Record<string, unknown> = {};
  for (const field of changedFields(saved, model)) {
    if (!isPrivate(field) || absent.has(field) || locked.has(field)) continue;
    request[field] = requestValue(field, model);
  }
  return Object.keys(request).length ? request : null;
}

/** The text of a date as the form holds it (`YYYY-MM-DD`). */
export function dateValue(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
}
