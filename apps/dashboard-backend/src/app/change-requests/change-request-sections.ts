import type { AuthUserContext } from '@/auth';
import { Perm } from '@/auth';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateHouseholdInput } from '../households/dto/household.input';
import { normalizeEmergencyContacts } from '../students/emergency-contacts';
import { normalizeHealth } from '../students/student-health';
import { missingOnUpdate, throwIfMissing } from '../students/student-required';

/**
 * What a guardian can ask to change and how each section is validated, read and written (PPL-002 FR .13, BR .6).
 * A request stores `payload` (the proposed values) and `snapshot` (the current values of the same fields when it
 * was sent); both are plain JSON keyed by the section's fields. Validation reuses the direct endpoints' rules.
 */
export const CHANGE_SECTIONS = ['PERSONAL', 'HOUSEHOLD', 'EMERGENCY_CONTACTS', 'HEALTH'] as const;
export type ChangeSection = (typeof CHANGE_SECTIONS)[number];
export type ChangeValues = Record<string, unknown>;

export const NOTE_MAX = 500;
export const REASON_MAX = 500;

export const SECTION_INVALID = 'La sección no es válida.';
export const PAYLOAD_INVALID = 'La solicitud no es válida.';
export const NOTE_INVALID = `La nota no puede superar los ${NOTE_MAX} caracteres.`;
export const REASON_REQUIRED = 'Escribe el motivo del rechazo.';
export const REASON_INVALID = `El motivo no puede superar los ${REASON_MAX} caracteres.`;
export const NO_CHANGES = 'No hay cambios que solicitar.';

/** The section as a phrase for a notification ("datos personales de Ana"). */
export const SECTION_LABELS: Record<ChangeSection, string> = {
  PERSONAL: 'los datos personales',
  HOUSEHOLD: 'la dirección y el teléfono del hogar',
  EMERGENCY_CONTACTS: 'los contactos de emergencia',
  HEALTH: 'la salud',
};

export const PERSONAL_FIELDS = ['firstName', 'middleName', 'fatherName', 'motherName', 'preferredName', 'documentId', 'birthDate', 'gender', 'phone'] as const;
const PERSONAL_REQUIRED = new Set<string>(['firstName', 'fatherName', 'documentId', 'birthDate', 'gender']);
const PERSONAL_MAX: Record<string, number> = { documentId: 40, phone: 40 };
const NAME_MAX = 120;
export const HOUSEHOLD_FIELDS = ['address', 'phone'] as const;
export const EMERGENCY_FIELDS = ['emergencyContacts'] as const;
export const HEALTH_FIELDS = ['bloodType', 'medications', 'items'] as const;

export const FIELDS: Record<ChangeSection, readonly string[]> = {
  PERSONAL: PERSONAL_FIELDS,
  HOUSEHOLD: HOUSEHOLD_FIELDS,
  EMERGENCY_CONTACTS: EMERGENCY_FIELDS,
  HEALTH: HEALTH_FIELDS,
};

export function isSection(value: unknown): value is ChangeSection {
  return typeof value === 'string' && (CHANGE_SECTIONS as readonly string[]).includes(value);
}

/** `400` for a note over 500 characters; blank means none. */
export function normalizeNote(note: unknown): string | null {
  if (note === undefined || note === null) return null;
  if (typeof note !== 'string' || note.trim().length > NOTE_MAX) throw new BadRequestException(NOTE_INVALID);
  return note.trim() || null;
}

/** The rejection reason: required, at most 500 characters. */
export function normalizeReason(reason: unknown): string {
  if (typeof reason !== 'string' || !reason.trim()) throw new BadRequestException(REASON_REQUIRED);
  if (reason.trim().length > REASON_MAX) throw new BadRequestException(REASON_INVALID);
  return reason.trim();
}

// ── Reviewers ────────────────────────────────────────────────────────────

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);
/** Roles with their own row of the student matrix; any other role reaches the `staff` row through its permissions. */
const FIXED_ROLES = new Set(['TEACHER', 'STUDENT', 'PARENT']);

export const isAdminRole = (user: Pick<AuthUserContext, 'role'> | undefined) => ADMIN_ROLES.has(user?.role?.toUpperCase() ?? '');

/**
 * The sections the caller may review (PPL-002 FR .13): admins every one; staff in a custom role emergency contacts
 * with `MANAGE_STUDENTS` and health with `VIEW_STUDENT_HEALTH`; the seeded teacher, student and guardian roles none.
 * Applying still goes through the direct-save access checks of the student (`resolveAccess`).
 */
export function reviewableSections(user: Pick<AuthUserContext, 'role' | 'permissions'> | undefined): ChangeSection[] {
  if (!user) return [];
  if (isAdminRole(user)) return [...CHANGE_SECTIONS];
  if (FIXED_ROLES.has(user.role?.toUpperCase() ?? '')) return [];
  const sections: ChangeSection[] = [];
  if (user.permissions?.includes(Perm.MANAGE_STUDENTS)) sections.push('EMERGENCY_CONTACTS');
  if (user.permissions?.includes(Perm.VIEW_STUDENT_HEALTH)) sections.push('HEALTH');
  return sections;
}

/** Who is told when a request of this section arrives: admins, plus custom roles holding the permission of the section. */
export function reviewerPermission(section: ChangeSection): Perm | null {
  if (section === 'EMERGENCY_CONTACTS') return Perm.MANAGE_STUDENTS;
  if (section === 'HEALTH') return Perm.VIEW_STUDENT_HEALTH;
  return null;
}

// ── Values ───────────────────────────────────────────────────────────────

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** `2015-03-02` of a stored birth date (noon UTC) or of a date string; `null` when it isn't a real date. */
export function dateOnly(value: unknown): string | null {
  const isDate = Object.prototype.toString.call(value) === '[object Date]';
  const date = isDate ? (value as Date) : typeof value === 'string' ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00.000Z` : value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

/** The date a stored `payload.birthDate` writes, as `TransformDateToNoon` would. */
export const noonUtc = (isoDate: string): Date => new Date(`${isoDate}T12:00:00.000Z`);

/** Deep equality of two JSON values, ignoring key order. */
export function sameValue(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([x], [y]) => x.localeCompare(y));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The fields of `values` whose value differs between `current` and `proposed`: `{ field: { current, proposed } }`. */
export function differences(current: ChangeValues, proposed: ChangeValues): Record<string, { current: unknown; proposed: unknown }> {
  const result: Record<string, { current: unknown; proposed: unknown }> = {};
  for (const field of Object.keys(proposed)) {
    if (!sameValue(current[field], proposed[field])) result[field] = { current: current[field] ?? null, proposed: proposed[field] };
  }
  return result;
}

/** The fields of `snapshot` that no longer hold their value in `current`, with both. */
export function staleFields(snapshot: ChangeValues, current: ChangeValues, proposed: ChangeValues): Record<string, { current: unknown; proposed: unknown }> {
  const result: Record<string, { current: unknown; proposed: unknown }> = {};
  for (const field of Object.keys(snapshot)) {
    if (!sameValue(snapshot[field], current[field])) result[field] = { current: current[field] ?? null, proposed: proposed[field] ?? null };
  }
  return result;
}

// ── Validation (the same rules as the direct saves) ──────────────────────

function asRecord(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new BadRequestException(PAYLOAD_INVALID);
  return payload as Record<string, unknown>;
}

/** Rejects fields the section doesn't offer (a guardian can't smuggle `classGroupId` or a health plan in). */
function assertKnownFields(body: Record<string, unknown>, section: ChangeSection): void {
  const unknown = Object.keys(body).filter((key) => !FIELDS[section].includes(key));
  if (unknown.length) throw new BadRequestException(`${PAYLOAD_INVALID} Campos no permitidos: ${unknown.join(', ')}.`);
}

/**
 * The proposed values of a section, validated and normalised like a direct save: `PERSONAL` and `HOUSEHOLD` carry only
 * the fields to change; `EMERGENCY_CONTACTS` and `HEALTH` replace the whole list or record (a field left out of a
 * health request keeps its `current` value). Throws `400` with the same Spanish messages the direct endpoints use.
 */
export async function normalizePayload(section: ChangeSection, payload: unknown, current: ChangeValues): Promise<ChangeValues> {
  const body = asRecord(payload);
  assertKnownFields(body, section);
  switch (section) {
    case 'PERSONAL':
      return normalizePersonal(body);
    case 'HOUSEHOLD':
      return normalizeHousehold(body);
    case 'EMERGENCY_CONTACTS':
      return { emergencyContacts: normalizeEmergencyContacts(body['emergencyContacts']).map(({ name, relationship, phone }) => ({ name, relationship, phone })) };
    case 'HEALTH': {
      // The plan file is not requestable: `emergencyPlan` is an unknown field, so `normalizeHealth` never sees one.
      const merged = { ...current, ...body };
      const health = normalizeHealth(merged, '');
      return { bloodType: health.bloodType, medications: health.medications, items: health.items.map(({ kind, name, severity, showInClassroom }) => ({ kind, name, severity, showInClassroom })) };
    }
  }
}

async function normalizePersonal(body: Record<string, unknown>): Promise<ChangeValues> {
  const fields = Object.keys(body);
  if (!fields.length) throw new BadRequestException(PAYLOAD_INVALID);
  const values: ChangeValues = {};
  for (const field of fields) {
    const raw = body[field];
    if (field === 'birthDate') {
      const date = typeof raw === 'string' && raw.trim() ? dateOnly(raw.trim()) : null;
      if (raw !== undefined && raw !== null && raw !== '' && (!date || noonUtc(date).getTime() > Date.now())) {
        throw new BadRequestException('La fecha de nacimiento no es válida.');
      }
      values[field] = date ?? '';
      continue;
    }
    if (raw !== undefined && raw !== null && typeof raw !== 'string') throw new BadRequestException(PAYLOAD_INVALID);
    const value = text(raw);
    if (field === 'gender' && value && value !== 'FEMALE' && value !== 'MALE') throw new BadRequestException('El género no es válido.');
    if (value.length > (PERSONAL_MAX[field] ?? NAME_MAX)) throw new BadRequestException(`${PAYLOAD_INVALID} El campo ${field} es demasiado largo.`);
    values[field] = value;
  }
  // The same blank-field rule as a direct save (BR .2): a required field can't be sent empty.
  throwIfMissing(
    await missingOnUpdate(
      Object.fromEntries(Object.entries(values).filter(([field]) => PERSONAL_REQUIRED.has(field))),
      async () => ({}),
    ),
  );
  return values;
}

async function normalizeHousehold(body: Record<string, unknown>): Promise<ChangeValues> {
  if (!Object.keys(body).length) throw new BadRequestException(PAYLOAD_INVALID);
  const input = plainToInstance(UpdateHouseholdInput, body);
  const problems = await validate(input, { whitelist: true, forbidUnknownValues: false });
  if (problems.length) throw new BadRequestException(PAYLOAD_INVALID);
  const values: ChangeValues = {};
  if (input.address !== undefined) {
    if (!input.address.trim()) throw new BadRequestException('Escribe la dirección.');
    values['address'] = input.address.trim();
  }
  if (input.phone !== undefined) values['phone'] = input.phone.trim();
  return values;
}

/** What a stored payload writes through the direct save of its section. */
export function toStudentUpdate(payload: ChangeValues): Record<string, unknown> {
  const { birthDate, ...rest } = payload;
  return { ...rest, ...(typeof birthDate === 'string' && birthDate ? { birthDate: noonUtc(birthDate) } : {}) };
}

// ── Current values ───────────────────────────────────────────────────────

/** The minimal reads of the current values (`PrismaService` or a transaction client). */
export interface ValuesDb {
  student: { findUnique(args: any): Promise<any> };
  emergencyContact: { findMany(args: any): Promise<any[]> };
  studentHealth: { findUnique(args: any): Promise<any> };
}

/** The current values of `fields` of a section, in the shape a payload uses. */
export async function currentValues(db: ValuesDb, section: ChangeSection, studentId: string, fields: readonly string[]): Promise<ChangeValues> {
  const pick = (all: ChangeValues): ChangeValues => Object.fromEntries(fields.filter((f) => f in all).map((f) => [f, all[f]]));
  switch (section) {
    case 'PERSONAL': {
      const s = await db.student.findUnique({
        where: { id: studentId },
        select: { firstName: true, middleName: true, fatherName: true, motherName: true, preferredName: true, documentId: true, birthDate: true, gender: true, phone: true },
      });
      return pick({
        firstName: s?.firstName ?? '',
        middleName: s?.middleName ?? '',
        fatherName: s?.fatherName ?? '',
        motherName: s?.motherName ?? '',
        preferredName: s?.preferredName ?? '',
        documentId: s?.documentId ?? '',
        birthDate: dateOnly(s?.birthDate) ?? '',
        gender: s?.gender ?? '',
        phone: s?.phone ?? '',
      });
    }
    case 'HOUSEHOLD': {
      const s = await db.student.findUnique({ where: { id: studentId }, select: { household: { select: { address: true, phone: true } } } });
      return pick({ address: s?.household?.address ?? '', phone: s?.household?.phone ?? '' });
    }
    case 'EMERGENCY_CONTACTS': {
      const rows = await db.emergencyContact.findMany({
        where: { studentId },
        select: { name: true, relationship: true, phone: true },
        orderBy: { priority: 'asc' },
      });
      return { emergencyContacts: rows.map(({ name, relationship, phone }) => ({ name, relationship, phone })) };
    }
    case 'HEALTH': {
      const h = await db.studentHealth.findUnique({
        where: { studentId },
        select: { bloodType: true, medications: true, items: { select: { kind: true, name: true, severity: true, showInClassroom: true }, orderBy: { position: 'asc' } } },
      });
      return pick({
        bloodType: h?.bloodType ?? '',
        medications: h?.medications ?? '',
        items: (h?.items ?? []).map(({ kind, name, severity, showInClassroom }: Record<string, unknown>) => ({ kind, name, severity, showInClassroom: showInClassroom === true })),
      });
    }
  }
}
