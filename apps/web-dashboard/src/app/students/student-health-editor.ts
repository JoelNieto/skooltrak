import { LanguageFormats } from '@/shared';
/**
 * The Salud section of the student form (PPL-002 FR .11): the allergy and condition list, the free-text
 * fields and the emergency-plan file, as plain functions (adding and removing rows, validation, the unsaved
 * count and the request bodies). The component only holds the signals. The record has its own endpoint
 * (`PUT /students/:id/health`) and saves after the student, like the emergency contacts.
 */

export type HealthKind = 'ALLERGY' | 'CONDITION';
export type HealthSeverity = 'LEVE' | 'MODERADA' | 'SEVERA';

export const KIND_LABELS: Record<HealthKind, string> = { ALLERGY: 'Alergia', CONDITION: 'Condición' };
export const SEVERITY_LABELS: Record<HealthSeverity, string> = { LEVE: 'Leve', MODERADA: 'Moderada', SEVERA: 'Severa' };
export const HEALTH_KINDS: readonly HealthKind[] = ['ALLERGY', 'CONDITION'];
export const HEALTH_SEVERITIES: readonly HealthSeverity[] = ['LEVE', 'MODERADA', 'SEVERA'];
export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export const MAX_HEALTH_ITEMS = 30;
export const MAX_ITEM_NAME = 120;
export const MAX_MEDICATIONS = 2000;
/** The emergency plan: PDF, JPG or PNG of at most 10 MB (the server enforces the same). */
export const PLAN_MAX_BYTES = 10 * 1024 * 1024;
export const PLAN_ACCEPT = 'application/pdf,image/jpeg,image/png';
export const PLAN_TYPES: readonly string[] = ['application/pdf', 'image/jpeg', 'image/png'];
export const PLAN_FILE_INVALID = 'El plan debe ser PDF, JPG o PNG de hasta 10 MB.';

/** A row of the editor. `key` only identifies it while editing. */
export interface HealthItemDraft {
  key: number;
  kind: HealthKind;
  name: string;
  severity: HealthSeverity;
  showInClassroom: boolean;
}

export interface HealthDraft {
  bloodType: string;
  medications: string;
  items: HealthItemDraft[];
}

/** The record as `GET /students/:id/health` and the profile's `health` return it. */
export interface SavedHealth {
  bloodType?: string;
  medications?: string;
  items?: { id?: string; kind: HealthKind; name: string; severity: HealthSeverity; showInClassroom: boolean }[];
  emergencyPlan?: { name: string; mimeType: string } | null;
}

/** What the user did with the plan file: nothing, picked a new one, or removed the current one. */
export type PlanChange = { kind: 'keep' } | { kind: 'replace'; file: { name: string; type: string; size: number } } | { kind: 'remove' };

export const KEEP_PLAN: PlanChange = { kind: 'keep' };

let nextKey = 1;

export function blankHealthItem(values: Partial<Omit<HealthItemDraft, 'key'>> = {}): HealthItemDraft {
  return { key: nextKey++, kind: 'ALLERGY', name: '', severity: 'MODERADA', showInClassroom: false, ...values };
}

/** The editor's state for a saved record (none = an empty one). */
export function healthDraft(saved: SavedHealth | null | undefined): HealthDraft {
  return {
    bloodType: saved?.bloodType ?? '',
    medications: saved?.medications ?? '',
    items: (saved?.items ?? []).map((i) => blankHealthItem({ kind: i.kind, name: i.name, severity: i.severity, showInClassroom: i.showInClassroom })),
  };
}

export const canAddHealthItem = (items: readonly HealthItemDraft[]): boolean => items.length < MAX_HEALTH_ITEMS;

export function addHealthItem(items: readonly HealthItemDraft[], values: Partial<Omit<HealthItemDraft, 'key'>> = {}): HealthItemDraft[] {
  return canAddHealthItem(items) ? [...items, blankHealthItem(values)] : [...items];
}

export function removeHealthItem(items: readonly HealthItemDraft[], index: number): HealthItemDraft[] {
  return index < 0 || index >= items.length ? [...items] : items.filter((_, i) => i !== index);
}

/** What a row still lacks: a name. */
export function healthItemIssues(item: HealthItemDraft): { name?: string } {
  const name = item.name.trim();
  if (!name) return { name: 'Escribe el nombre' };
  if (name.length > MAX_ITEM_NAME) return { name: 'El nombre es demasiado largo' };
  return {};
}

/** Whether a row stops the save (the section is *Falta*). */
export function healthBlocksSubmit(draft: HealthDraft): boolean {
  return draft.items.some((i) => Object.keys(healthItemIssues(i)).length > 0) || draft.medications.length > MAX_MEDICATIONS;
}

/** 400 text for a file that can't be the plan, or `null` when it can. */
export function planFileProblem(file: { type: string; size: number }): string | null {
  return PLAN_TYPES.includes(file.type) && file.size > 0 && file.size <= PLAN_MAX_BYTES ? null : PLAN_FILE_INVALID;
}

const itemValues = (i: Pick<HealthItemDraft, 'kind' | 'name' | 'severity' | 'showInClassroom'>) => ({
  kind: i.kind,
  name: i.name.trim(),
  severity: i.severity,
  showInClassroom: i.showInClassroom,
});

/**
 * How many things differ from the saved record: blood type, medications and the plan are one each; the list is
 * counted by position, so an edited, moved, added or removed row is one change.
 */
export function healthChanges(saved: SavedHealth | null | undefined, draft: HealthDraft, plan: PlanChange = KEEP_PLAN): number {
  let changes = 0;
  if ((saved?.bloodType ?? '') !== draft.bloodType) changes++;
  if ((saved?.medications ?? '').trim() !== draft.medications.trim()) changes++;
  if (plan.kind !== 'keep') changes++;
  const before = (saved?.items ?? []).map(itemValues);
  const after = draft.items.map(itemValues);
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const a = before[i];
    const b = after[i];
    if (!a || !b || a.kind !== b.kind || a.name !== b.name || a.severity !== b.severity || a.showInClassroom !== b.showInClassroom) changes++;
  }
  return changes;
}

/**
 * The body of `PUT /students/:id/health`. `plan` is the uploaded file's key and name for a replacement; a
 * removal sends `null` and leaving it alone omits the field, so the server keeps the current plan.
 */
export function healthRequest(
  draft: HealthDraft,
  plan: PlanChange,
  uploaded?: { storageKey: string; name: string },
): Record<string, unknown> {
  const request: Record<string, unknown> = {
    bloodType: draft.bloodType,
    medications: draft.medications.trim(),
    items: draft.items.map(itemValues),
  };
  if (plan.kind === 'remove') request['emergencyPlan'] = null;
  if (plan.kind === 'replace' && uploaded) request['emergencyPlan'] = uploaded;
  return request;
}

/** The toast when the record saved and the health did not (health is saved after the record). */
export function healthFailedMessage(reason: string | null): string {
  return `Los datos del estudiante se guardaron, pero no la salud${reason ? `: ${reason}` : '.'}`;
}

/** "2.4 MB" / "340 KB", for the file under the plan field. */
export function fileSizeLabel(bytes: number, formats: LanguageFormats): string {
  if (bytes >= 1024 * 1024) {
    return `${formats.number(bytes / (1024 * 1024), { minFractionDigits: 1, maxFractionDigits: 1 })} MB`;
  }
  return `${formats.number(Math.max(1, Math.round(bytes / 1024)))} KB`;
}
