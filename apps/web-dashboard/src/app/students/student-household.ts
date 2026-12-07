/**
 * The household of a student (PPL-002 FR .9, BR .4): the family address and home phone, shared by the siblings
 * of the organization. Plain functions and types, apart from the components, like the other student-form parts.
 */

/** The message of the API's `400` for a student without a household. */
export const HOUSEHOLD_MISSING_MESSAGE = 'Asigna un hogar al estudiante.';
export const REVIEW_ADDRESS_LABEL = 'Revisar dirección';
export const NEW_HOUSEHOLD_INCOMPLETE = 'El hogar necesita un nombre y una dirección.';

/** A student of the household the caller may open (name, school and group). */
export interface HouseholdSibling {
  id: string;
  name: string;
  school: { id: string; name: string };
  group: { id: string; name: string } | null;
}

/** `household` in `GET /api/v1/students/:id`: present for rows with the household section. */
export interface ProfileHousehold {
  id: string;
  name: string;
  address: string;
  phone: string;
  /** *Revisar dirección*; only sent to the rows that may edit the household. */
  addressNeedsReview?: boolean;
  siblings: HouseholdSibling[];
}

/** A row of `GET /api/v1/households?search=`. */
export interface HouseholdOption {
  id: string;
  name: string;
  address: string;
  phone: string;
  addressNeedsReview: boolean;
  students: { id: string; name: string }[];
  guardians: { id: string; name: string; relationship: string }[];
}

/** A guardian as the profile and the link endpoints list them. */
export interface LinkedGuardian {
  id: string;
  name: string;
  relationship: string;
  phone?: string;
  email?: string;
  hasAccount: boolean;
}

/** The part of the saved household an admin edits on the form. */
export interface HouseholdDraft {
  address: string;
  phone: string;
}

export interface NewHouseholdDraft {
  name: string;
  address: string;
  phone: string;
}

/** What the picker chose: an existing household, or a new one to create with the save. */
export type HouseholdChoice = { kind: 'existing'; household: HouseholdOption } | { kind: 'new'; draft: NewHouseholdDraft };

export const EMPTY_NEW_HOUSEHOLD: NewHouseholdDraft = { name: '', address: '', phone: '' };

export function householdDraft(household: Pick<ProfileHousehold, 'address' | 'phone'> | null | undefined): HouseholdDraft {
  return { address: household?.address ?? '', phone: household?.phone ?? '' };
}

/** How many of the household's fields differ from what is saved (each counts as an unsaved change). */
export function householdChanges(saved: HouseholdDraft, draft: HouseholdDraft): number {
  return (saved.address.trim() !== draft.address.trim() ? 1 : 0) + (saved.phone.trim() !== draft.phone.trim() ? 1 : 0);
}

/**
 * The `PUT /households/:id` body: only the fields that changed. Saving the address clears *Revisar dirección*,
 * so an admin who has checked it can confirm it by saving the same address once more (`confirmAddress`).
 */
export function householdRequest(saved: HouseholdDraft, draft: HouseholdDraft, confirmAddress = false): { address?: string; phone?: string } {
  const request: { address?: string; phone?: string } = {};
  if (confirmAddress || saved.address.trim() !== draft.address.trim()) request.address = draft.address.trim();
  if (saved.phone.trim() !== draft.phone.trim()) request.phone = draft.phone.trim();
  return request;
}

/** *"Familia Castillo Pérez"*: the name suggested for a new household from the student's surnames. */
export function suggestHouseholdName(fatherName: string, motherName: string): string {
  const surnames = [fatherName.trim(), motherName.trim()].filter(Boolean);
  return surnames.length ? `Familia ${surnames.join(' ')}` : '';
}

/** What a new household still lacks (a name and an address are required). */
export function newHouseholdIssues(draft: NewHouseholdDraft): { name?: string; address?: string } {
  const issues: { name?: string; address?: string } = {};
  if (!draft.name.trim()) issues.name = 'Escribe el nombre del hogar';
  if (!draft.address.trim()) issues.address = 'Escribe la dirección';
  return issues;
}

/** Whether the choice can be saved: an existing household always, a new one once it has a name and an address. */
export function choiceIsComplete(choice: HouseholdChoice | null): boolean {
  if (!choice) return false;
  return choice.kind === 'existing' || Object.keys(newHouseholdIssues(choice.draft)).length === 0;
}

/**
 * The household part of the create request: the chosen id, or the new household inline. Nothing for an
 * incomplete choice, so the API answers *"Asigna un hogar al estudiante."* if the page ever lets it through.
 */
export function createHouseholdRequest(choice: HouseholdChoice | null): { householdId?: string; household?: NewHouseholdDraft } {
  if (!choice || !choiceIsComplete(choice)) return {};
  if (choice.kind === 'existing') return { householdId: choice.household.id };
  const { name, address, phone } = choice.draft;
  return { household: { name: name.trim(), address: address.trim(), phone: phone.trim() } };
}

/** The line under a sibling: school and group. */
export function siblingSubtitle(sibling: Pick<HouseholdSibling, 'school' | 'group'>): string {
  return `${sibling.school.name} · ${sibling.group?.name ?? 'Sin grupo'}`;
}

/** A result of the picker in a line: address, then the students that live there. */
export function optionSummary(option: HouseholdOption): string {
  const students = option.students.map((s) => s.name).join(', ');
  return [option.address, students].filter(Boolean).join(' · ');
}

/** The guardians of a picker result, to tell two families with the same surname apart. */
export function optionGuardians(option: HouseholdOption): string {
  return option.guardians.map((g) => g.name).join(', ');
}

/**
 * The household of a student whose link just changed: replaces the list with what the server answered (the
 * form keeps every unsaved edit, so it doesn't reload the profile).
 */
export function guardiansAfter(response: readonly LinkedGuardian[] | null | undefined): LinkedGuardian[] {
  return [...(response ?? [])];
}

/** Guardians of the organization not yet linked to the student, for *Vincular acudiente existente*. */
export function linkableGuardians<T extends { id: string }>(results: readonly T[], linked: readonly { id: string }[]): T[] {
  const taken = new Set(linked.map((g) => g.id));
  return results.filter((g) => !taken.has(g.id));
}

/**
 * What the picker adds to the form's unsaved-change count. An existing household is counted by the form's own
 * `householdId` field (it differs from the saved one); a new household to create is one change of its own.
 */
export function choiceChanges(choice: HouseholdChoice | null): number {
  return choice?.kind === 'new' ? 1 : 0;
}
