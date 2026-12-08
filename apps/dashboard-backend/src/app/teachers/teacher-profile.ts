import { Perm } from '@/auth';
import type { AuthUserContext } from '@/auth';

/**
 * Who a caller is to a teacher, and what that caller's row of the teacher matrix may read
 * (PPL-001 §2, FR .3 / .5, BR .1 / .3). The server decides here; the UI renders from `sections`.
 */
export type TeacherRow = 'admin' | 'self' | 'colleague' | 'family';

/** The `sections` capability map returned with a teacher profile. */
export interface TeacherSections {
  /** `edit` = may upload, replace and remove the photo: the teacher, admins and `MANAGE_PROFILE_PHOTOS` holders. */
  photo: 'edit' | 'view';
  /** Document, birth date, address, phone, personal email and the birthday switch: the `TeacherPrivate` record. */
  private: 'full' | 'none';
  /**
   * The birthday (FR .6): `full` = the whole birth date, inside `private`; `dayMonth` = a colleague whose
   * teacher shares it gets `birthday: { day, month }` and nothing else of the record; `none` = absent.
   */
  birthday: 'full' | 'dayMonth' | 'none';
  /** The institutional email (`user.email`). */
  workEmail: boolean;
  /** `family` = only the courses, subjects and groups linked to the caller's children (or the caller). */
  courses: 'all' | 'family';
  /**
   * What the caller may write: `full` (everything they can read), `self` (the teacher's own editable
   * fields, `TEACHER_SELF_FIELDS`) or `none`. The UI renders the form from this, not from roles.
   */
  edit: 'full' | 'self' | 'none';
  /** The load stats row (PPL-003-S05): admins, `MANAGE_TEACHERS` holders and the teacher themself; never family. */
  stats: boolean;
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);
const FAMILY_ROLES = new Set(['PARENT', 'STUDENT']);

/**
 * The sections of a row. A colleague reads private details only with `VIEW_STAFF_PRIVATE`; without
 * it they get the birthday's day and month when the teacher shares it (`shareBirthday`, BR .6).
 * Family never gets a birthday.
 */
export function teacherSectionsFor(row: TeacherRow, permissions: readonly string[] = [], shareBirthday = false): TeacherSections {
  // Whoever holds MANAGE_TEACHERS edits (what they can read); the teacher alone edits their own subset.
  const manages = row === 'admin' || permissions.includes(Perm.MANAGE_TEACHERS);
  switch (row) {
    case 'admin':
      return { photo: 'edit', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'full', stats: true };
    case 'self':
      return { photo: 'edit', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: manages ? 'full' : 'self', stats: true };
    case 'colleague': {
      const reads = permissions.includes(Perm.VIEW_STAFF_PRIVATE);
      return {
        photo: permissions.includes(Perm.MANAGE_PROFILE_PHOTOS) ? 'edit' : 'view',
        private: reads ? 'full' : 'none',
        birthday: reads ? 'full' : shareBirthday ? 'dayMonth' : 'none',
        workEmail: true,
        courses: 'all',
        edit: manages ? 'full' : 'none',
        stats: manages,
      };
    }
    case 'family':
      return { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: manages ? 'full' : 'none', stats: false };
  }
}

/** Parents and students: they read teachers only through the relationship check of BR .3. */
export function isFamilyRole(user: AuthUserContext): boolean {
  return FAMILY_ROLES.has(user.role?.toUpperCase() ?? '');
}

/** The teacher facts the row is decided from. */
export interface TeacherAccessFacts {
  organizationId: string;
  userId: string | null;
}

/**
 * The first row of the matrix that matches, or `null` for another organization. A `family` result is
 * a candidate: it still needs the relationship check (BR .3).
 */
export function matchTeacherRow(user: AuthUserContext, teacher: TeacherAccessFacts): TeacherRow | null {
  if (!user.organizationId || teacher.organizationId !== user.organizationId) return null;
  const role = user.role?.toUpperCase() ?? '';
  if (ADMIN_ROLES.has(role)) return 'admin';
  if (teacher.userId && teacher.userId === user.userId) return 'self';
  if (FAMILY_ROLES.has(role)) return 'family';
  return 'colleague';
}

/** The `TeacherPrivate` fields; `update` drops them for a caller who can't read them, so a form can't blank them. */
export const TEACHER_PRIVATE_FIELDS = ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail', 'shareBirthday'] as const;
export type TeacherPrivateField = (typeof TEACHER_PRIVATE_FIELDS)[number];

/** What the teacher may change in their own private record (BR .2). Everything else in it is HR's. */
export const TEACHER_SELF_PRIVATE_FIELDS = ['address', 'phoneNumber', 'personalEmail', 'shareBirthday'] as const;

/** Refusal of a self-update that touches a field only Administración changes (BR .2). */
export const TEACHER_LOCKED_FIELD = 'Este dato lo cambia Administración.';

/**
 * `PATCH /teachers/me` (PPL-003-S04) takes these five and nothing else; any other key is refused with `TEACHER_LOCKED_FIELD`.
 * The rest of BR .2 has its own endpoints: the private record (`PUT …/private`), education (`PUT …/education`) and the photo.
 */
export const TEACHER_ME_FIELDS = ['title', 'bio', 'teacherSince', 'officeHours', 'acceptsParentMessages'] as const;

/** The private fields only the teacher changes (BR-PPL-003.6): nobody else writes them, whatever their role or permissions. */
export const TEACHER_ONLY_FIELDS = ['shareBirthday'] as const;

/** Refusal of a write to `TEACHER_ONLY_FIELDS` by a caller who is not the teacher (BR .6). */
export const TEACHER_ONLY_FIELD_DENIED = 'Solo la docente puede cambiar esta opción.';

/** Whether the caller *is* the teacher: their user is the teacher's user, whatever row they match (an admin-teacher matches `admin`). */
export function isTheTeacher(user: AuthUserContext | undefined, teacher: { userId: string | null }): boolean {
  return !!user?.userId && !!teacher.userId && teacher.userId === user.userId;
}

/** Whether a body sets a `TEACHER_ONLY_FIELDS` key (a key sent as `undefined` is not sent). */
export function sendsTeacherOnlyField(body: Record<string, unknown> | null | undefined): boolean {
  return TEACHER_ONLY_FIELDS.some((field) => body?.[field] !== undefined);
}

export function unreadableTeacherFields(sections: TeacherSections): string[] {
  return sections.private === 'full' ? [] : [...TEACHER_PRIVATE_FIELDS];
}

/**
 * What a teacher may change on their own profile (BR .2): `title`, `bio`, `education`, `teacherSince`, office
 * hours, parent messages, and in the private record `TEACHER_SELF_PRIVATE_FIELDS` (the photo has its own
 * endpoints). Names, gender, document, birth date, employee code, hire date, role, subjects, groups and courses
 * are Administración's. `education` is saved through `PUT /teachers/:id/education`, so `PATCH` ignores it.
 */
export const TEACHER_SELF_FIELDS = ['title', 'bio', 'education', 'teacherSince', 'officeHours', 'acceptsParentMessages', ...TEACHER_SELF_PRIVATE_FIELDS] as const;

/**
 * The part of an update body the caller may write. `self` keeps only `TEACHER_SELF_FIELDS`; `full`
 * drops the private columns the caller can't read. Anything else is dropped silently, like the
 * unreadable private fields, so a form built from a partial read can't blank or change data.
 */
export function writableTeacherData(body: Record<string, unknown>, sections: TeacherSections): Record<string, unknown> {
  if (sections.edit === 'self') {
    return Object.fromEntries(TEACHER_SELF_FIELDS.filter((f) => f in body).map((f) => [f, body[f]]));
  }
  const data = { ...body };
  for (const field of unreadableTeacherFields(sections)) delete data[field];
  return data;
}

/** An update body split in what goes to `Teacher` and what goes to its `TeacherPrivate` record. */
export function splitTeacherData(data: Record<string, unknown>): { teacher: Record<string, unknown>; private: Record<string, unknown> } {
  const priv: Record<string, unknown> = {};
  const teacher: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if ((TEACHER_PRIVATE_FIELDS as readonly string[]).includes(key)) priv[key] = value;
    else teacher[key] = value;
  }
  return { teacher, private: priv };
}

/** `birthday: { day, month }` of a stored birth date (noon UTC, so the UTC parts are the calendar day); never the year. */
export function birthdayOf(birthDate: Date): { day: number; month: number } {
  return { day: birthDate.getUTCDate(), month: birthDate.getUTCMonth() + 1 };
}

/** A value of `PUT /teachers/:id/private` that doesn't fit its field. */
export class TeacherPrivateValueError extends Error {}

const MAX = { documentId: 40, address: 300, phoneNumber: 40, personalEmail: 254 } as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The checked, storable values of a private-record input (only the fields present). Strings are trimmed;
 * `birthDate` is kept at noon UTC like every date-only value. Throws `TeacherPrivateValueError`.
 */
export function parseTeacherPrivate(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const text = (key: keyof typeof MAX, required = false) => {
    const value = input[key];
    if (typeof value !== 'string') throw new TeacherPrivateValueError(`${key} debe ser texto`);
    const trimmed = value.trim();
    if (required && !trimmed) throw new TeacherPrivateValueError(`${key} es obligatorio`);
    if (trimmed.length > MAX[key]) throw new TeacherPrivateValueError(`${key} admite hasta ${MAX[key]} caracteres`);
    out[key] = trimmed;
    return trimmed;
  };
  if ('documentId' in input) text('documentId', true);
  if ('address' in input) text('address');
  if ('phoneNumber' in input) text('phoneNumber');
  if ('personalEmail' in input && text('personalEmail') && !EMAIL.test(out['personalEmail'] as string)) {
    throw new TeacherPrivateValueError('El correo personal no es válido');
  }
  if ('birthDate' in input) {
    const raw = input['birthDate'];
    const date = raw instanceof Date ? raw : typeof raw === 'string' ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00.000Z` : raw) : null;
    if (!date || Number.isNaN(date.getTime())) throw new TeacherPrivateValueError('La fecha de nacimiento no es válida');
    out['birthDate'] = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12));
  }
  if ('shareBirthday' in input) {
    if (typeof input['shareBirthday'] !== 'boolean') throw new TeacherPrivateValueError('shareBirthday debe ser verdadero o falso');
    out['shareBirthday'] = input['shareBirthday'];
  }
  return out;
}
