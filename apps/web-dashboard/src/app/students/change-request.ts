import { BadgeTone } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Injectable, Signal, signal } from '@angular/core';
import { ContactDraft, contactChanges, contactDrafts, contactsRequest, SavedContact } from './student-emergency-contacts';
import { HealthDraft, healthChanges, healthDraft, healthRequest, SavedHealth } from './student-health-editor';
import { householdChanges, HouseholdDraft, householdDraft, householdRequest, ProfileHousehold } from './student-household';
import { StudentProfile } from './student-layout';
import { LanguageFormats } from '@/shared';

/**
 * Guardian change requests (PPL-002 FR .13, BR .6) as plain types and functions, like the other student-form parts:
 * the drafts a request form starts from, the payload each section sends, the status line and the current → proposed
 * diff the review queue draws. The components only hold signals. The API is typed here because the generated client
 * types these responses loosely.
 */
export type ChangeSection = 'PERSONAL' | 'HOUSEHOLD' | 'EMERGENCY_CONTACTS' | 'HEALTH';
export type RequestStatus = 'OPEN' | 'APPLIED' | 'REJECTED' | 'REPLACED';

export const CHANGE_SECTIONS: readonly ChangeSection[] = ['PERSONAL', 'HOUSEHOLD', 'EMERGENCY_CONTACTS', 'HEALTH'];
export const SECTION_LABELS: Record<ChangeSection, string> = {
  PERSONAL: 'Datos personales',
  HOUSEHOLD: 'Dirección y teléfono de la casa',
  EMERGENCY_CONTACTS: 'Contactos de emergencia',
  HEALTH: 'Salud',
};

export const NOTE_MAX = 500;
export const REASON_MAX = 500;
export const NO_CHANGES_MESSAGE = 'No hay cambios que solicitar.';
export const REVIEWED_MESSAGE = 'Esta solicitud ya fue revisada.';
export const REPLACE_NOTICE = 'Ya tienes una solicitud en revisión para esta sección. Si envías esta, la reemplaza.';
export const HOUSEHOLD_WARNING = 'Este cambio se aplica a todos los hermanos que comparten el hogar.';

/** A request as `GET /students/:id/change-requests` and the review queue return it. */
export interface ChangeRequest {
  id: string;
  studentId: string;
  section: ChangeSection;
  status: RequestStatus;
  payload: Record<string, unknown>;
  note: string | null;
  reason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** One row of `GET /change-requests`: what was proposed against what the record holds now. */
export interface ReviewItem extends ChangeRequest {
  student: { id: string; name: string };
  guardian: { id: string; name: string };
  snapshot: Record<string, unknown>;
  current: Record<string, unknown>;
  staleFields: string[];
  household: { name: string; students: { id: string; name: string }[] } | null;
}

// ── The guardian's status ────────────────────────────────────────────────

export interface RequestState {
  label: string;
  tone: BadgeTone;
  /** The rejection reason, shown under the badge. */
  detail: string | null;
}

/** *Enviada*, *Aplicada* or *Rechazada* with its reason; a replaced request is history, not a status. */
export function requestState(request: Pick<ChangeRequest, 'status' | 'reason'> | null | undefined): RequestState | null {
  switch (request?.status) {
    case 'OPEN':
      return { label: 'Enviada', tone: 'warning', detail: null };
    case 'APPLIED':
      return { label: 'Aplicada', tone: 'success', detail: null };
    case 'REJECTED':
      return { label: 'Rechazada', tone: 'danger', detail: request.reason?.trim() || null };
    default:
      return null;
  }
}

/** The request a section shows: its open one, else the latest reviewed (the list is newest first). Never a replaced one. */
export function requestFor(requests: readonly ChangeRequest[] | null | undefined, section: ChangeSection): ChangeRequest | null {
  const mine = (requests ?? []).filter((r) => r.section === section && r.status !== 'REPLACED');
  return mine.find((r) => r.status === 'OPEN') ?? mine[0] ?? null;
}

/** The guardian's history of a section: every request, replaced ones included. */
export const historyFor = (requests: readonly ChangeRequest[] | null | undefined, section: ChangeSection): ChangeRequest[] =>
  (requests ?? []).filter((r) => r.section === section);

// ── Drafts and payloads (the form) ───────────────────────────────────────

export const PERSONAL_FIELDS = ['firstName', 'middleName', 'fatherName', 'motherName', 'preferredName', 'documentId', 'birthDate', 'gender', 'phone'] as const;
export type PersonalField = (typeof PERSONAL_FIELDS)[number];
export type PersonalDraft = Record<PersonalField, string>;

export const GENDER_LABELS: Record<string, string> = { FEMALE: 'Femenino', MALE: 'Masculino' };

/** The form's start: the profile's current values (what the guardian already sees). */
export function personalDraft(student: Partial<Pick<StudentProfile, PersonalField>>): PersonalDraft {
  return {
    firstName: student.firstName ?? '',
    middleName: student.middleName ?? '',
    fatherName: student.fatherName ?? '',
    motherName: student.motherName ?? '',
    preferredName: student.preferredName ?? '',
    documentId: student.documentId ?? '',
    birthDate: (student.birthDate ?? '').slice(0, 10),
    gender: student.gender ?? '',
    phone: student.phone ?? '',
  };
}

const REQUIRED_PERSONAL: readonly PersonalField[] = ['firstName', 'fatherName', 'documentId', 'birthDate', 'gender'];
export const PERSONAL_LABELS: Record<PersonalField, string> = {
  firstName: 'Nombre',
  middleName: 'Segundo nombre',
  fatherName: 'Apellido paterno',
  motherName: 'Apellido materno',
  preferredName: 'Nombre preferido',
  documentId: 'Cédula',
  birthDate: 'Fecha de nacimiento',
  gender: 'Género',
  phone: 'Teléfono del estudiante',
};

/** The required fields the form leaves empty, by label, so the guardian sees what is missing before sending. */
export function personalIssues(draft: PersonalDraft): Partial<Record<PersonalField, string>> {
  const issues: Partial<Record<PersonalField, string>> = {};
  for (const field of REQUIRED_PERSONAL) if (!draft[field].trim()) issues[field] = `Escribe ${PERSONAL_LABELS[field].toLowerCase()}`;
  return issues;
}

/** Only the fields that differ from the saved values, trimmed (the server stores the same shape). */
export function personalPayload(saved: PersonalDraft, draft: PersonalDraft): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const field of PERSONAL_FIELDS) if (saved[field].trim() !== draft[field].trim()) payload[field] = draft[field].trim();
  return payload;
}

export function noteError(note: string): string | null {
  return note.trim().length > NOTE_MAX ? `La nota no puede superar los ${NOTE_MAX} caracteres.` : null;
}

/** The rejection reason is required. */
export function reasonError(reason: string): string | null {
  if (!reason.trim()) return 'Escribe el motivo del rechazo';
  return reason.trim().length > REASON_MAX ? `El motivo no puede superar los ${REASON_MAX} caracteres.` : null;
}

/** The `POST /change-requests/:id/reject` body. */
export const rejectBody = (reason: string): { reason: string } => ({ reason: reason.trim() });

/** The state of the open form per section: the drafts and, from them, what would be sent. */
export interface RequestDrafts {
  personal: PersonalDraft;
  household: HouseholdDraft;
  contacts: ContactDraft[];
  health: HealthDraft;
}

export function initialDrafts(student: StudentProfile): RequestDrafts {
  return {
    personal: personalDraft(student),
    household: householdDraft(student.household),
    // A guardian who sees no contact yet starts from one empty row, like the student form.
    contacts: contactDrafts(student.emergencyContacts as SavedContact[] | undefined),
    health: healthDraft(student.health as SavedHealth | undefined),
  };
}

/** The payload a section sends: only what changed for personal data and the household, the whole list or record otherwise. */
export function sectionPayload(section: ChangeSection, student: StudentProfile, drafts: RequestDrafts): Record<string, unknown> {
  switch (section) {
    case 'PERSONAL':
      return personalPayload(personalDraft(student), drafts.personal);
    case 'HOUSEHOLD':
      return householdRequest(householdDraft(student.household), drafts.household);
    case 'EMERGENCY_CONTACTS':
      return { emergencyContacts: contactsRequest(drafts.contacts) };
    case 'HEALTH': {
      const { bloodType, medications, items } = healthRequest(drafts.health, { kind: 'keep' });
      return { bloodType, medications, items };
    }
  }
}

/** How many things the guardian changed, for the form's count and its disabled *Enviar*. */
export function draftChanges(section: ChangeSection, student: StudentProfile, drafts: RequestDrafts): number {
  switch (section) {
    case 'PERSONAL':
      return Object.keys(personalPayload(personalDraft(student), drafts.personal)).length;
    case 'HOUSEHOLD':
      return householdChanges(householdDraft(student.household as ProfileHousehold | undefined), drafts.household);
    case 'EMERGENCY_CONTACTS':
      return contactChanges(student.emergencyContacts as SavedContact[] | undefined, drafts.contacts);
    case 'HEALTH':
      return healthChanges(student.health as SavedHealth | undefined, drafts.health);
  }
}

/** The `POST /students/:id/change-requests` body; the note only when there is one. */
export function createBody(section: ChangeSection, payload: Record<string, unknown>, note: string): { section: ChangeSection; payload: Record<string, unknown>; note?: string } {
  const trimmed = note.trim();
  return { section, payload, ...(trimmed ? { note: trimmed } : {}) };
}

// ── The diff (review queue and stale confirmation) ───────────────────────

export const FIELD_LABELS: Record<string, string> = {
  ...PERSONAL_LABELS,
  address: 'Dirección',
  phone: 'Teléfono',
  emergencyContacts: 'Contactos de emergencia',
  bloodType: 'Tipo de sangre',
  medications: 'Medicamentos',
  items: 'Alergias y condiciones',
};

/** The label of a field in a section: the household's phone is the home phone, the student's is their own. */
export function fieldLabel(section: ChangeSection, field: string): string {
  if (section === 'HOUSEHOLD' && field === 'phone') return 'Teléfono de la casa';
  return FIELD_LABELS[field] ?? field;
}

const KIND_TEXT: Record<string, string> = { ALLERGY: 'Alergia', CONDITION: 'Condición' };
const SEVERITY_TEXT: Record<string, string> = { LEVE: 'Leve', MODERADA: 'Moderada', SEVERA: 'Severa' };

/** A `2015-03-02` calendar day (or a timestamp that starts with one) as the reader writes dates. */
export function dateText(isoDate: string, formats: LanguageFormats): string {
  return formats.date(isoDate.slice(0, 10)) || isoDate;
}

/** A value as the lines a reviewer reads; `—` for nothing. Lists give one line per contact or item. */
export function valueLines(field: string, value: unknown, formats: LanguageFormats): string[] {
  if (value === null || value === undefined || value === '') return ['—'];
  if (field === 'birthDate') return [dateText(String(value), formats)];
  if (field === 'gender') return [GENDER_LABELS[String(value)] ?? String(value)];
  if (field === 'emergencyContacts' && Array.isArray(value)) {
    return value.length
      ? value.map((c: { name?: string; relationship?: string; phone?: string }, i) => `${i + 1}. ${[c.name, c.relationship, c.phone].filter(Boolean).join(' · ')}`)
      : ['—'];
  }
  if (field === 'items' && Array.isArray(value)) {
    return value.length
      ? value.map((i: { kind?: string; name?: string; severity?: string; showInClassroom?: boolean }) =>
          [i.name, KIND_TEXT[i.kind ?? ''] ?? i.kind, SEVERITY_TEXT[i.severity ?? ''] ?? i.severity, i.showInClassroom ? 'en el aula' : null].filter(Boolean).join(' · '),
        )
      : ['Ninguna'];
  }
  return [String(value)];
}

export interface DiffRow {
  field: string;
  label: string;
  current: string[];
  proposed: string[];
  /** The record changed since the request was sent. */
  stale: boolean;
}

/** One row per requested field: the value now → the proposed one. */
export function diffRows(
  item: Pick<ReviewItem, 'section' | 'payload' | 'current' | 'staleFields'>,
  formats: LanguageFormats,
): DiffRow[] {
  return Object.keys(item.payload).map((field) => ({
    field,
    label: fieldLabel(item.section, field),
    current: valueLines(field, item.current[field], formats),
    proposed: valueLines(field, item.payload[field], formats),
    stale: item.staleFields.includes(field),
  }));
}

/** The `409` of an apply: `STALE_REQUEST` carries `{ current, proposed }` per field; any other `409` is a review done. */
export type ApplyConflict = { kind: 'stale'; rows: { field: string; current: string[]; proposed: string[] }[] } | { kind: 'reviewed' };

export function applyConflict(error: unknown, formats: LanguageFormats): ApplyConflict | null {
  const failure = error as { status?: number; error?: { code?: string; fields?: Record<string, { current: unknown; proposed: unknown }> } };
  if (failure?.status !== 409) return null;
  const fields = failure.error?.fields;
  if (failure.error?.code !== 'STALE_REQUEST' || !fields) return { kind: 'reviewed' };
  return { kind: 'stale', rows: Object.entries(fields).map(([field, v]) => ({ field, current: valueLines(field, v.current, formats), proposed: valueLines(field, v.proposed, formats) })) };
}

/** The confirmation text of a stale apply, one line per field. */
export function staleMessage(section: ChangeSection, rows: { field: string; current: string[]; proposed: string[] }[]): string {
  const lines = rows.map((r) => `${fieldLabel(section, r.field)}: ahora «${r.current.join('; ')}», solicitado «${r.proposed.join('; ')}»`);
  return `Estos datos cambiaron desde que se envió la solicitud. ${lines.join('. ')}. ¿Aplicar de todos modos?`;
}

/** The sentence of the household warning with the students it reaches. */
export function householdWarning(household: ReviewItem['household']): string | null {
  if (!household) return null;
  const names = household.students.map((s) => s.name);
  return names.length ? `${HOUSEHOLD_WARNING} Se actualizará para ${names.join(', ')}.` : HOUSEHOLD_WARNING;
}

/** The server's message of a failed request, or `fallback`. */
export function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { error?: { message?: unknown } })?.error?.message;
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return fallback;
}

/**
 * The guardian's requests for the child shown on the profile: one fetch shared by the four sections. The profile page
 * provides it and binds it to the child once the profile says the viewer is their guardian; anyone else never fetches.
 */
@Injectable()
export class ChangeRequestsStore {
  private readonly source = signal<Signal<string | null> | null>(null);
  readonly requests = httpResource<{ requests: ChangeRequest[] }>(() => {
    const id = this.source()?.();
    return id ? `/api/v1/students/${id}/change-requests` : undefined;
  });

  /** `studentId` is the child's id for a guardian, `null` for every other viewer. */
  connect(studentId: Signal<string | null>): void {
    this.source.set(studentId);
  }

  list(): ChangeRequest[] {
    return this.requests.hasValue() ? this.requests.value().requests : [];
  }

  reload(): void {
    this.requests.reload();
  }
}
