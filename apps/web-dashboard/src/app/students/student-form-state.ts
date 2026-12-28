/**
 * The state rules of the student form (PPL-002 FR .6 to .8, BR .2, .3), kept apart from the component so
 * they are plain functions: the sections and their menu states, what is missing, the unsaved-change
 * count and how a server error lands on the fields.
 */

import { CONTACTS_REQUIRED_MESSAGE } from './student-emergency-contacts';
import { HOUSEHOLD_MISSING_MESSAGE } from './student-household';

/** The sections of the form. Salud (6) is saved through its own endpoint, like the contacts. */
export type FormSectionId = 'photo' | 'identity' | 'enrollment' | 'family' | 'emergency' | 'health' | 'supports';

export interface FormSection {
  id: FormSectionId;
  /** Shown as "N · Label" on the card and in the menu. */
  number: number;
  label: string;
  title: string;
  description: string;
}

export const FORM_SECTIONS: readonly FormSection[] = [
  {
    id: 'photo',
    number: 1,
    label: 'Foto',
    title: 'Foto oficial y consentimiento',
    description: 'La foto la gestiona la escuela. Sin consentimiento del acudiente, Skooltrak muestra iniciales.',
  },
  {
    id: 'identity',
    number: 2,
    label: 'Identidad',
    title: 'Identidad',
    description: 'Nombres como aparecen en la cédula o el certificado de nacimiento.',
  },
  {
    id: 'enrollment',
    number: 3,
    label: 'Matrícula',
    title: 'Matrícula',
    description: 'Dónde estudia este año y cómo entra a Skooltrak.',
  },
  { id: 'family', number: 4, label: 'Familia', title: 'Familia', description: 'El hogar con la dirección de la familia, y los acudientes del estudiante.' },
  {
    id: 'emergency',
    number: 5,
    label: 'Emergencia',
    title: 'Contactos de emergencia',
    description: 'En orden de llamada. Los docentes del estudiante los ven en salidas y emergencias.',
  },
  { id: 'health', number: 6, label: 'Salud', title: 'Salud', description: 'Alergias y condiciones, medicamentos y plan de emergencia. Lo que marques «Mostrar en el aula» lo ven los docentes.' },
  {
    id: 'supports',
    number: 7,
    label: 'Apoyos',
    title: 'Apoyos de aprendizaje',
    description: 'Escribe acciones concretas, no diagnósticos.',
  },
];

/** What the form edits. Dates are `YYYY-MM-DD`. `accessEmail` is only for the "Crear acceso" checkbox. */
export interface StudentFormModel {
  firstName: string;
  middleName: string;
  fatherName: string;
  motherName: string;
  preferredName: string;
  documentId: string;
  birthDate: string;
  gender: string;
  /** The group's study plan: it filters the groups and is saved through the group. */
  studyPlanId: string;
  classGroupId: string;
  enrolledAt: string;
  phone: string;
  enrollmentStatus: string;
  createAccess: boolean;
  accessEmail: string;
  /** The household the student belongs to (BR .4); empty on create until one is chosen, or a new one is created with the save. */
  householdId: string;
  /** Learning supports (FR .12); only an admin writes it, so it is never sent otherwise. */
  accommodations: string;
}

export type FormField = keyof StudentFormModel;

export const EMPTY_STUDENT_FORM: StudentFormModel = {
  firstName: '',
  middleName: '',
  fatherName: '',
  motherName: '',
  preferredName: '',
  documentId: '',
  birthDate: '',
  gender: '',
  studyPlanId: '',
  classGroupId: '',
  enrolledAt: '',
  phone: '',
  enrollmentStatus: 'ACTIVE',
  createAccess: false,
  accessEmail: '',
  householdId: '',
  accommodations: '',
};

/** Which section holds each field, in the order the form shows them (the first invalid one takes the focus). */
export const FIELD_SECTIONS: Record<FormField, FormSectionId> = {
  firstName: 'identity',
  middleName: 'identity',
  fatherName: 'identity',
  motherName: 'identity',
  preferredName: 'identity',
  documentId: 'identity',
  birthDate: 'identity',
  gender: 'identity',
  enrolledAt: 'enrollment',
  studyPlanId: 'enrollment',
  classGroupId: 'enrollment',
  phone: 'enrollment',
  enrollmentStatus: 'enrollment',
  createAccess: 'enrollment',
  accessEmail: 'enrollment',
  householdId: 'family',
  accommodations: 'supports',
};

export const FORM_FIELD_ORDER = Object.keys(FIELD_SECTIONS) as FormField[];

/** Fields of the role-dependent sections: the profile omits them when the caller can't read them. */
export const PROFILE_SECTION_FIELDS = [
  'documentId',
  'birthDate',
  'phone',
  'accommodations',
  // The contact list is held apart from the model (see `student-emergency-contacts.ts`).
  'emergencyContacts',
] as const satisfies readonly (FormField | 'emergencyContacts')[];

/** Fields that exist only in the form: they are not part of the student record. */
const FORM_ONLY_FIELDS = ['studyPlanId', 'createAccess', 'accessEmail'] as const satisfies readonly FormField[];

export const REQUIRED_MESSAGES: Partial<Record<FormField, string>> = {
  firstName: 'Primer nombre es requerido',
  fatherName: 'Apellido paterno es requerido',
  documentId: 'La cédula es requerida',
  birthDate: 'Fecha de nacimiento es requerida',
  gender: 'Género es requerido',
  studyPlanId: 'Elige un plan de estudios',
  classGroupId: 'Elige un grupo, o marca al estudiante como candidato',
  accessEmail: 'Escribe el correo del estudiante',
  householdId: HOUSEHOLD_MISSING_MESSAGE,
};

const REQUIRED_FIELDS = ['firstName', 'fatherName', 'documentId', 'birthDate', 'gender', 'studyPlanId', 'classGroupId', 'householdId'] as const;

/**
 * The required fields (BR .2) the form still has empty, in form order. The plan and the group aren't
 * required for a candidate. Fields the caller can't read (`absent`) aren't asked: the server keeps what it
 * holds. The access email is required once "Crear acceso" is checked. The household is asked until one is
 * chosen, unless the form holds a new one to create with the save (`householdPending`, BR .4).
 */
export function missingRequired(
  model: Pick<StudentFormModel, FormField>,
  options: { absent?: ReadonlySet<string>; accessChecked?: boolean; householdPending?: boolean } = {},
): FormField[] {
  const candidate = model.enrollmentStatus === 'CANDIDATE';
  const wanted: FormField[] = REQUIRED_FIELDS.filter((field) => {
    if (options.absent?.has(field)) return false;
    if (field === 'householdId' && options.householdPending) return false;
    return !(candidate && (field === 'studyPlanId' || field === 'classGroupId'));
  });
  if (options.accessChecked ?? model.createAccess) wanted.push('accessEmail');
  return FORM_FIELD_ORDER.filter((field) => wanted.includes(field) && isBlank(model[field]));
}

/**
 * What stops a save (BR .2). A new record needs every required field. An edit checks only what the user
 * changed or cleared, so an incomplete legacy record still saves when other fields change (`missingRequired`
 * still lists what it lacks, as a warning). The plan and the group go with the status: changing any of the
 * three asks for them, unless the student is a candidate. The access email is checked whenever it applies.
 * This mirrors the server, which checks the fields the request carries (`missingOnUpdate`).
 */
export function blockingRequired(
  model: Pick<StudentFormModel, FormField>,
  saved: Pick<StudentFormModel, FormField> | null,
  options: { absent?: ReadonlySet<string>; accessChecked?: boolean; householdPending?: boolean } = {},
): FormField[] {
  const missing = missingRequired(model, options);
  if (!saved) return missing;
  const changed = new Set(changedFields(saved as StudentFormModel, model as StudentFormModel));
  const enrollmentTouched = changed.has('classGroupId') || changed.has('studyPlanId') || changed.has('enrollmentStatus');
  return missing.filter((field) => {
    if (field === 'accessEmail') return true;
    if (field === 'studyPlanId' || field === 'classGroupId') return enrollmentTouched;
    return changed.has(field);
  });
}

function isBlank(value: string | boolean): boolean {
  return typeof value === 'string' ? value.trim() === '' : !value;
}

export type SectionState = 'complete' | 'missing' | 'restricted' | 'optional';

export const SECTION_STATE_LABELS: Record<SectionState, string> = {
  complete: 'Completo',
  missing: 'Falta',
  restricted: 'Restringido',
  optional: 'Opcional',
};

/**
 * The menu state of each section, from the form and not from roles: *Restringido* when the caller can't
 * edit it, *Falta* when a required field of it is empty or refused by the server, *Completo* when it has
 * required fields and all are filled, else *Opcional*.
 */
export function sectionStates(input: {
  missing: readonly FormField[];
  restricted: ReadonlySet<FormSectionId>;
  /** Sections that hold a required field. */
  required?: ReadonlySet<FormSectionId>;
  /** The emergency list is empty or has an incomplete row (BR .2, .5). */
  contactsMissing?: boolean;
}): Record<FormSectionId, SectionState> {
  const required = input.required ?? new Set<FormSectionId>(['identity', 'enrollment', 'family', 'emergency']);
  const withMissing = new Set(input.missing.map((field) => FIELD_SECTIONS[field]));
  if (input.contactsMissing) withMissing.add('emergency');
  const states = {} as Record<FormSectionId, SectionState>;
  for (const { id } of FORM_SECTIONS) {
    states[id] = input.restricted.has(id)
      ? 'restricted'
      : withMissing.has(id)
        ? 'missing'
        : required.has(id)
          ? 'complete'
          : 'optional';
  }
  return states;
}

/** The fields whose value differs from the saved one. */
export function changedFields(saved: StudentFormModel, current: StudentFormModel): FormField[] {
  return FORM_FIELD_ORDER.filter((field) => saved[field] !== current[field]);
}

/** "3 cambios sin guardar"; empty when there are none (the bar hides it). */
export function unsavedLabel(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? '1 cambio sin guardar' : `${count} cambios sin guardar`;
}

/** The sentence under the student-code field. */
export const STUDENT_CODE_HINT = 'Se genera al crear el registro.';
export const STUDENT_CODE_PENDING = 'Se asigna al guardar';

/** BR .3: the API's refusal for a PK student; the checkbox sits next to it. */
export const PK_NO_ACCESS = 'Los estudiantes de PK no tienen acceso propio.';

/** `pk`, `pk4`, `pre-k`, `prek`, `pre kinder`, `Pre-Kínder`, `Kínder` / `Kinder` as a word (not `Kinderland`). Mirrors the server's rule. */
const PK_PATTERN = /\b(pk\d*|pre[\s-]?k(inder)?|kinder)\b/;

export interface PlanNames {
  name?: string | null;
  shortName?: string | null;
  degree?: { name?: string | null; shortName?: string | null } | null;
}

/**
 * Whether a study plan is a PK level, by the names of the plan and its degree (the schema has no level kind).
 * The checkbox is disabled for it; the API enforces the same rule (BR .3).
 */
export function isPkPlan(plan: PlanNames | null | undefined): boolean {
  if (!plan) return false;
  return [plan.name, plan.shortName, plan.degree?.name, plan.degree?.shortName].some(
    (name) => !!name && PK_PATTERN.test(name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()),
  );
}

/** "la" or "el", for "Crear acceso a Skooltrak para la estudiante". */
export function studentArticle(gender: string): string {
  return gender === 'FEMALE' ? 'la' : gender === 'MALE' ? 'el' : 'el/la';
}

export interface SaveErrors {
  /** Messages per field, to show beside it and to mark the section. */
  fields: Partial<Record<FormField, string>>;
  /** The emergency list was refused or is missing (`missingFields` names `emergencyContacts`). */
  contacts: string | null;
  /** What can't be put on a field (a network failure, a refusal with no field). */
  message: string | null;
}

const GENERIC_ERROR = 'Error al guardar el alumno';

/**
 * Maps a failed save onto the form: the API's `400` lists `missingFields` (BR .2), the PK refusal belongs to
 * the "Crear acceso" checkbox (BR .3) and a taken email to the access email. Anything else is a message.
 */
export function mapSaveError(error: unknown): SaveErrors {
  const response = error as { status?: number; error?: { message?: string | string[]; missingFields?: string[]; code?: string } } | null;
  const body = response?.error;
  const fields: SaveErrors['fields'] = {};
  const known = new Set<string>(FORM_FIELD_ORDER);
  const contacts = body?.missingFields?.includes('emergencyContacts') ? CONTACTS_REQUIRED_MESSAGE : null;
  const missing = (body?.missingFields ?? []).filter((field): field is FormField => known.has(field));
  for (const field of missing) fields[field] = REQUIRED_MESSAGES[field] ?? 'Revisa este campo';
  if (missing.length || contacts) return { fields, contacts, message: null };

  const text = Array.isArray(body?.message) ? body.message.join('. ') : body?.message;
  if (body?.code === 'PK_NO_ACCESS' && text) return { fields: { createAccess: text }, contacts: null, message: null };
  if (response?.status === 409 && text) return { fields: { accessEmail: text }, contacts: null, message: null };
  return { fields, contacts: null, message: text || (error instanceof Error ? error.message : null) || GENERIC_ERROR };
}

/** The first field, in form order, that has an error: it takes the focus after a failed save. */
export function firstInvalidField(fields: Iterable<FormField>): FormField | null {
  const invalid = new Set(fields);
  return FORM_FIELD_ORDER.find((field) => invalid.has(field)) ?? null;
}

/**
 * The request body of the record: the form-only fields stay out and hidden sections are never sent. An update
 * sends `only` the changed fields, so the server checks just those (BR .2).
 */
export function studentRequest(
  model: StudentFormModel,
  options: { absent: ReadonlySet<string>; /** On update: only these fields are sent. */ only?: ReadonlySet<string> },
): Record<string, unknown> {
  const request: Record<string, unknown> = {};
  for (const field of FORM_FIELD_ORDER) {
    if ((FORM_ONLY_FIELDS as readonly string[]).includes(field)) continue;
    if (options.absent.has(field)) continue;
    request[field] = model[field];
  }
  request['classGroupId'] = model.classGroupId || null;
  // A new household travels inline, not as an id (the form adds it).
  if (!model.householdId) delete request['householdId'];
  request['birthDate'] = model.birthDate ? new Date(model.birthDate) : undefined;
  request['enrolledAt'] = model.enrolledAt ? new Date(model.enrolledAt) : null;
  if (options.absent.has('birthDate')) delete request['birthDate'];
  if (options.only) {
    for (const key of Object.keys(request)) if (!options.only.has(key)) delete request[key];
  }
  return request;
}
