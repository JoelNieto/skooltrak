import { hasPermissionBypass } from '@/auth';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

/**
 * The rules of the teacher admin form (PPL-003-S03): the title list, the limits of BR .1, the employee code
 * of BR .3, the education rows and the role check of BR .4. Pure functions, so the service stays a thin
 * caller and the rules are tested without a database.
 */

/** FR .1: how the teacher is addressed; shown before the name. */
export const TEACHER_TITLES = ['Prof.', 'Lic.', 'Mgtr.', 'Dr.', 'Dra.'] as const;
export const TITLE_INVALID = 'El título debe ser Prof., Lic., Mgtr., Dr. o Dra.';

/** BR .1: the bio's limit. Office hours (120) are checked by `normalizeOfficeHours` (COM-004 FR .6). */
export const BIO_MAX_LENGTH = 280;
export const BIO_LENGTH = 'La bio debe tener hasta 280 caracteres';

export const EMPLOYEE_CODE_MAX_LENGTH = 40;
export const EMPLOYEE_CODE_LENGTH = 'El código de empleado debe tener hasta 40 caracteres';
/** BR .3: another teacher of the organization has the code. */
export const EMPLOYEE_CODE_IN_USE = 'Ese código ya está en uso.';

export const ROLE_INVALID = 'El rol no es válido para esta organización';
export const ROLE_CHANGE_DENIED = 'Solo Administración puede cambiar el rol.';
/** No escalation: the role holds a permission the caller doesn't. */
export const ROLE_ESCALATION = 'No puedes asignar un rol con más permisos que los tuyos.';
/** Nobody changes their own role, admins included. */
export const ROLE_SELF_CHANGE = 'No puedes cambiar tu propio rol.';

/** The bio as stored: at most 280 characters as typed (the form's counter), then trimmed; empty or `null` clears it. */
export function normalizeBio(value: string | null | undefined): string {
  const typed = value ?? '';
  if (typed.length > BIO_MAX_LENGTH) throw new BadRequestException(BIO_LENGTH);
  return typed.trim();
}

/** The title as stored: one of `TEACHER_TITLES`, or `null` when empty. */
export function normalizeTitle(value: string | null | undefined): string | null {
  const title = (value ?? '').trim();
  if (!title) return null;
  if (!(TEACHER_TITLES as readonly string[]).includes(title)) throw new BadRequestException(TITLE_INVALID);
  return title;
}

export const TEACHER_SINCE_INVALID = 'Enseña desde debe ser un año de cuatro dígitos que no sea futuro';

/** *Enseña desde* as stored: a four-digit year not in the future, or `null` to clear it. */
export function parseTeacherSince(value: unknown, now: Date = new Date()): number | null {
  if (value === null || value === '') return null;
  const year = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 1000 || year > now.getUTCFullYear()) {
    throw new BadRequestException(TEACHER_SINCE_INVALID);
  }
  return year;
}

/** The employee code as stored: trimmed, at most 40 characters; empty clears it (several teachers may have none). */
export function normalizeEmployeeCode(value: string | null | undefined): string | null {
  const code = (value ?? '').trim();
  if (code.length > EMPLOYEE_CODE_MAX_LENGTH) throw new BadRequestException(EMPLOYEE_CODE_LENGTH);
  return code || null;
}

/**
 * Whether a database error is the unique violation of (organizationId, employeeCode). The adapter reports the
 * constraint in `meta` (and the message); when it reports nothing, a violation of a write that set a code is that one,
 * since the teacher's other unique column (`userId`) is checked before the write.
 */
export function isEmployeeCodeConflict(error: unknown, sentCode: boolean): boolean {
  const failure = error as { code?: string; message?: string; meta?: unknown } | null;
  if (failure?.code !== 'P2002') return false;
  const detail = `${JSON.stringify(failure.meta ?? {})} ${failure.message ?? ''}`;
  if (detail.includes('employeeCode')) return true;
  if (detail.includes('userId')) return false;
  return sentCode;
}

/** A row of the education list as the API takes it. */
export interface EducationInputRow {
  degree?: unknown;
  institution?: unknown;
  year?: unknown;
}

/** A row as stored. */
export interface EducationRow {
  degree: string;
  institution: string;
  year: number | null;
  position: number;
}

export const EDUCATION_MAX_ROWS = 20;
const EDUCATION_TEXT_MAX = 120;

/** A value of `PUT /teachers/:id/education` that doesn't fit. */
export class TeacherEducationValueError extends Error {}

/**
 * The checked rows of an education list, in the order sent. Each row needs a degree; the institution is
 * optional; the year, when given, is four digits and not in the future. Throws `TeacherEducationValueError`
 * (a 400 in the service) naming the row.
 */
export function parseEducation(input: unknown, now: Date = new Date()): EducationRow[] {
  if (!Array.isArray(input)) throw new TeacherEducationValueError('La formación debe ser una lista');
  if (input.length > EDUCATION_MAX_ROWS) throw new TeacherEducationValueError(`La formación admite hasta ${EDUCATION_MAX_ROWS} títulos`);
  return input.map((raw, index) => {
    const row = (raw ?? {}) as EducationInputRow;
    const at = `Título ${index + 1}`;
    const degree = typeof row.degree === 'string' ? row.degree.trim() : '';
    if (!degree) throw new TeacherEducationValueError(`${at}: el título es obligatorio`);
    if (degree.length > EDUCATION_TEXT_MAX) throw new TeacherEducationValueError(`${at}: el título admite hasta ${EDUCATION_TEXT_MAX} caracteres`);
    if (row.institution !== undefined && row.institution !== null && typeof row.institution !== 'string') {
      throw new TeacherEducationValueError(`${at}: la institución debe ser texto`);
    }
    const institution = (row.institution ?? '').toString().trim();
    if (institution.length > EDUCATION_TEXT_MAX) {
      throw new TeacherEducationValueError(`${at}: la institución admite hasta ${EDUCATION_TEXT_MAX} caracteres`);
    }
    return { degree, institution, year: parseYear(row.year, at, now), position: index };
  });
}

function parseYear(value: unknown, at: string, now: Date): number | null {
  if (value === undefined || value === null || value === '') return null;
  const year = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new TeacherEducationValueError(`${at}: el año debe tener cuatro dígitos`);
  }
  if (year > now.getUTCFullYear()) throw new TeacherEducationValueError(`${at}: el año no puede ser futuro`);
  return year;
}

/** What the role check reads of a stored role. */
export interface RoleFacts {
  id: string;
  name: string;
  organizationId: string | null;
}

/**
 * BR .4: a teacher's role is the seeded `TEACHER` role or a custom role of the caller's organization. Another
 * organization's role, and the other seeded roles (`ORG_ADMIN`, `PARENT`, …), are refused.
 */
export function isSelectableTeacherRole(role: RoleFacts | null | undefined, organizationId: string): boolean {
  if (!role) return false;
  if (role.organizationId === null) return role.name === 'TEACHER';
  return role.organizationId === organizationId;
}

/** Throws 400 unless the role may be given to a teacher of this organization (BR .4). */
export function assertSelectableTeacherRole(role: RoleFacts | null | undefined, organizationId: string): void {
  if (!isSelectableTeacherRole(role, organizationId)) throw new BadRequestException(ROLE_INVALID);
}

/** The caller as the role check reads them: their role name (for the guard's bypass) and effective permissions. */
export interface RoleCaller {
  role?: string | null;
  permissions?: readonly string[];
}

/**
 * The permissions of the role the caller doesn't hold, sorted. The caller's set is their effective one
 * (`request.user.permissions`), as `PermissionsGuard` reads it; callers whose role gets the guard's bypass
 * (`hasPermissionBypass`) hold every permission, so stored-row lag never blocks them.
 */
export function missingPermissions(role: { permissions: { descriptiveId: string }[] }, caller: RoleCaller | null | undefined): string[] {
  if (hasPermissionBypass(caller?.role)) return [];
  const own = new Set(caller?.permissions ?? []);
  return role.permissions.map((p) => p.descriptiveId).filter((id) => !own.has(id)).sort();
}

/** Throws 403 unless every permission of the role is one the caller holds. */
export function assertCanAssignRole(role: { permissions: { descriptiveId: string }[] }, caller: RoleCaller | null | undefined): void {
  if (missingPermissions(role, caller).length) throw new ForbiddenException(ROLE_ESCALATION);
}

/** Throws 403 when the caller is the teacher's own account and the request moves it to another role. */
export function assertNotOwnRoleChange(
  callerUserId: string | undefined,
  teacherUserId: string | null,
  roleId: string,
  currentRoleId: string | null | undefined,
): void {
  if (callerUserId && teacherUserId === callerUserId && roleId !== currentRoleId) throw new ForbiddenException(ROLE_SELF_CHANGE);
}
