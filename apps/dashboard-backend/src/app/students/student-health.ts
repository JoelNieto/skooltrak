import { BadRequestException } from '@nestjs/common';

/** PPL-002 FR .11 / BR .7: the structured health record, its validation and the classroom-alert filter. */
export type HealthKind = 'ALLERGY' | 'CONDITION';
export type HealthSeverity = 'LEVE' | 'MODERADA' | 'SEVERA';

export const HEALTH_KINDS: readonly HealthKind[] = ['ALLERGY', 'CONDITION'];
export const HEALTH_SEVERITIES: readonly HealthSeverity[] = ['LEVE', 'MODERADA', 'SEVERA'];
export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export const MAX_HEALTH_ITEMS = 30;
const MAX_NAME = 120;
const MAX_BLOOD_TYPE = 12;
const MAX_MEDICATIONS = 2000;
const MAX_PLAN_NAME = 160;

/** The emergency plan: PDF, JPG or PNG of at most 10 MB. */
export const PLAN_MAX_BYTES = 10 * 1024 * 1024;
export const PLAN_INVALID = 'El plan de emergencia debe ser PDF, JPG o PNG de hasta 10 MB.';
export const PLAN_KEY_INVALID = 'El plan de emergencia no es válido';
export const PLAN_MISSING = 'El estudiante no tiene plan de emergencia';
export const HEALTH_DENIED = 'No tienes permiso para ver ni editar la salud del estudiante.';
const PLAN_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const PLAN_MIME_BY_EXTENSION: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };

/** Where the plans of a student live; the organization is part of the prefix, like the photos' scoping. */
export const healthPlanPrefix = (organizationId: string, studentId: string) => `student-health/${organizationId}/${studentId}/`;

/** One item as it is stored, in list order. */
export interface HealthItemRow {
  kind: HealthKind;
  name: string;
  severity: HealthSeverity;
  showInClassroom: boolean;
  position: number;
}

/** A plan reference in `PUT /students/:id/health`: `undefined` keeps it, `null` removes it. */
export interface PlanChange {
  storageKey: string;
  name: string;
}

export interface NormalizedHealth {
  bloodType: string;
  medications: string;
  items: HealthItemRow[];
  /** `undefined` = unchanged, `null` = remove, otherwise replace with this (already validated) key. */
  plan: PlanChange | null | undefined;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Validates the whole record the PUT replaces and returns the rows to store: values trimmed, position =
 * index. Throws `400` with a Spanish message that names the item (`Elemento 2: …`).
 */
export function normalizeHealth(input: unknown, planPrefix: string): NormalizedHealth {
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const bloodType = text(body['bloodType']);
  // The form offers BLOOD_TYPES, but imported and migrated records may hold other text, which must still save.
  if (bloodType.length > MAX_BLOOD_TYPE) throw new BadRequestException('El tipo de sangre no es válido.');
  const medications = text(body['medications']);
  if (medications.length > MAX_MEDICATIONS) throw new BadRequestException('Los medicamentos son demasiado largos.');

  const rawItems = body['items'] ?? [];
  if (!Array.isArray(rawItems)) throw new BadRequestException('La lista de alergias y condiciones no es válida.');
  if (rawItems.length > MAX_HEALTH_ITEMS) {
    throw new BadRequestException(`Solo puedes registrar hasta ${MAX_HEALTH_ITEMS} alergias y condiciones.`);
  }
  const items = rawItems.map((raw, index): HealthItemRow => {
    const label = `Elemento ${index + 1}`;
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const name = text(item['name']);
    if (!name) throw new BadRequestException(`${label}: escribe el nombre.`);
    if (name.length > MAX_NAME) throw new BadRequestException(`${label}: el nombre es demasiado largo.`);
    if (!(HEALTH_KINDS as readonly unknown[]).includes(item['kind'])) {
      throw new BadRequestException(`${label}: elige si es alergia o condición.`);
    }
    if (!(HEALTH_SEVERITIES as readonly unknown[]).includes(item['severity'])) {
      throw new BadRequestException(`${label}: elige la severidad (leve, moderada o severa).`);
    }
    const show = item['showInClassroom'];
    if (show !== undefined && typeof show !== 'boolean') {
      throw new BadRequestException(`${label}: «Mostrar en el aula» debe ser sí o no.`);
    }
    return {
      kind: item['kind'] as HealthKind,
      name,
      severity: item['severity'] as HealthSeverity,
      showInClassroom: show === true,
      position: index,
    };
  });

  return { bloodType, medications, items, plan: normalizePlanChange(body['emergencyPlan'], planPrefix) };
}

function normalizePlanChange(raw: unknown, planPrefix: string): PlanChange | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const plan = (typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const storageKey = plan['storageKey'];
  assertValidPlanKey(planPrefix, storageKey);
  const name = text(plan['name']);
  if (!name || name.length > MAX_PLAN_NAME) throw new BadRequestException(PLAN_KEY_INVALID);
  return { storageKey, name };
}

/** 400 unless `key` is a plan object directly under `prefix` (the one the upload-url call issues). */
export function assertValidPlanKey(prefix: string, key: unknown): asserts key is string {
  if (
    typeof key !== 'string' ||
    !key.startsWith(prefix) ||
    key.slice(prefix.length).includes('/') ||
    key.includes('..') ||
    !/\.(pdf|jpg|png)$/.test(key)
  ) {
    throw new BadRequestException(PLAN_KEY_INVALID);
  }
}

/** 400 unless the plan is a PDF, JPG or PNG of at most 10 MB (`size` is the declared byte length); returns the extension. */
export function assertValidPlanUpload(mimeType: unknown, size: unknown): string {
  const extension = typeof mimeType === 'string' ? PLAN_TYPES[mimeType] : undefined;
  if (!extension || typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > PLAN_MAX_BYTES) {
    throw new BadRequestException(PLAN_INVALID);
  }
  return extension;
}

/** The mime type a stored plan key implies (the upload signed the same type). */
export function planMimeType(key: string): string {
  return PLAN_MIME_BY_EXTENSION[key.slice(key.lastIndexOf('.') + 1)] ?? 'application/octet-stream';
}

/** One classroom alert: what teachers and the student receive of an item, and nothing else. */
export interface HealthAlert {
  kind: HealthKind;
  name: string;
  severity: HealthSeverity;
}

/** BR .7: only the items with *Mostrar en el aula*, as kind, name and severity. */
export function healthAlerts(items: readonly { kind: HealthKind; name: string; severity: HealthSeverity; showInClassroom: boolean }[]): HealthAlert[] {
  return items.filter((i) => i.showInClassroom).map(({ kind, name, severity }) => ({ kind, name, severity }));
}

/**
 * The health record of a CSV row from its old columns (as the migration does): the blood type, the
 * allergies as one *Alergia* item (Moderada, shown in the classroom) and the medical notes as one
 * *Condición* item (Moderada, hidden). `null` when all three are blank.
 */
export function importedHealth(row: Record<string, unknown>) {
  const bloodType = text(row['bloodType']);
  const allergies = text(row['allergies']);
  const medicalNotes = text(row['medicalNotes']);
  if (!bloodType && !allergies && !medicalNotes) return null;
  const items: Omit<HealthItemRow, 'position'>[] = [];
  if (allergies) items.push({ kind: 'ALLERGY', name: allergies, severity: 'MODERADA', showInClassroom: true });
  if (medicalNotes) items.push({ kind: 'CONDITION', name: medicalNotes, severity: 'MODERADA', showInClassroom: false });
  return { bloodType, items: items.map((item, position) => ({ ...item, position })) };
}

/** The `StudentHealth` columns the profile reads (never the storage key, which stays server-side). */
export interface RawProfileHealth {
  bloodType?: string;
  medications?: string;
  emergencyPlanKey: string | null;
  emergencyPlanName?: string | null;
  emergencyPlanMime?: string | null;
  items: { id?: string; kind: HealthKind; name: string; severity: HealthSeverity; showInClassroom?: boolean }[];
}

/**
 * The `health` section of a profile for a row that may read it. `full` adds the record; `alerts` is only
 * the classroom alerts and whether a plan exists (BR .7): the query already selected nothing else, and
 * this picks fields again so a widened select can't leak. `showPlan` is false for the student, who
 * doesn't open the plan (*decided 2026-12-07*).
 */
export function profileHealth(level: 'full' | 'alerts', showPlan: boolean, raw: RawProfileHealth | null) {
  const items = raw?.items ?? [];
  const alerts =
    level === 'full'
      ? healthAlerts(items.map((i) => ({ ...i, showInClassroom: i.showInClassroom === true })))
      : items.map(({ kind, name, severity }): HealthAlert => ({ kind, name, severity }));
  const hasPlan = !!raw?.emergencyPlanKey;
  return {
    alerts,
    ...(showPlan ? { hasEmergencyPlan: hasPlan } : {}),
    ...(level === 'full' ? { ...healthRecord(raw) } : {}),
  };
}

/** The full record as `GET /students/:id/health` returns it (empty when none was saved yet). */
export function healthRecord(raw: RawProfileHealth | null) {
  return {
    bloodType: raw?.bloodType ?? '',
    medications: raw?.medications ?? '',
    items: (raw?.items ?? []).map((i) => ({
      id: i.id as string,
      kind: i.kind,
      name: i.name,
      severity: i.severity,
      showInClassroom: i.showInClassroom === true,
    })),
    emergencyPlan:
      raw?.emergencyPlanKey && raw.emergencyPlanName
        ? { name: raw.emergencyPlanName, mimeType: raw.emergencyPlanMime || planMimeType(raw.emergencyPlanKey) }
        : null,
  };
}
