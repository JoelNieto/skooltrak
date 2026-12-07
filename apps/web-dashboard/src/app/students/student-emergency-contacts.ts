/**
 * The emergency-contact list editor of the student form (PPL-002 FR .10, BR .5), as plain functions: adding,
 * removing and moving rows within the 1 to 5 limits, copying a guardian, the section state and the
 * unsaved-change count. The component only holds the signals.
 */

export const MIN_CONTACTS = 1;
export const MAX_CONTACTS = 5;

/** A row of the editor. `key` only identifies it while editing (reordering keeps the inputs with their row). */
export interface ContactDraft {
  key: number;
  name: string;
  relationship: string;
  phone: string;
}

/** A contact as the server returns it. */
export interface SavedContact {
  id?: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
}

/** A linked guardian the list can copy; `phone` is absent when the caller can't read guardian contacts. */
export interface GuardianOption {
  id: string;
  name: string;
  relationship: string;
  phone?: string | null;
}

export interface ContactIssues {
  name?: string;
  phone?: string;
}

export const CONTACTS_REQUIRED_MESSAGE = 'Agrega al menos un contacto de emergencia.';
const PHONE_PATTERN = /^(?=.*\d)[\d\s+-]+$/;

let nextKey = 1;

export function blankContact(values: Partial<Omit<ContactDraft, 'key'>> = {}): ContactDraft {
  return { key: nextKey++, name: '', relationship: '', phone: '', ...values };
}

/** The editor's rows for the saved list: one empty row when there is none, so the section is never blank. */
export function contactDrafts(saved: readonly SavedContact[] | null | undefined): ContactDraft[] {
  const rows = [...(saved ?? [])].sort((a, b) => a.priority - b.priority);
  return rows.length ? rows.map((c) => blankContact({ name: c.name, relationship: c.relationship ?? '', phone: c.phone })) : [blankContact()];
}

export const canAddContact = (list: readonly ContactDraft[]): boolean => list.length < MAX_CONTACTS;
export const canRemoveContact = (list: readonly ContactDraft[]): boolean => list.length > MIN_CONTACTS;

/** Appends a row (ignored at 5). */
export function addContact(list: readonly ContactDraft[], values: Partial<Omit<ContactDraft, 'key'>> = {}): ContactDraft[] {
  return canAddContact(list) ? [...list, blankContact(values)] : [...list];
}

/** Removes a row (ignored when it is the only one). */
export function removeContact(list: readonly ContactDraft[], index: number): ContactDraft[] {
  if (!canRemoveContact(list) || index < 0 || index >= list.length) return [...list];
  return list.filter((_, i) => i !== index);
}

/** Moves a row one step up (`-1`) or down (`1`); the first can't go up and the last can't go down. */
export function moveContact(list: readonly ContactDraft[], index: number, step: -1 | 1): ContactDraft[] {
  const target = index + step;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const moved = [...list];
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}

/** "Copiar de un acudiente": appends the guardian as a contact (ignored at 5). */
export function copyGuardian(list: readonly ContactDraft[], guardian: GuardianOption): ContactDraft[] {
  return addContact(list, { name: guardian.name, relationship: guardian.relationship ?? '', phone: guardian.phone ?? '' });
}

/** What a row still lacks: a name, and a phone made of digits, spaces, `-` and `+`. */
export function contactIssues(contact: ContactDraft): ContactIssues {
  const issues: ContactIssues = {};
  if (!contact.name.trim()) issues.name = 'Escribe el nombre';
  const phone = contact.phone.trim();
  if (!phone) issues.phone = 'Escribe el teléfono';
  else if (!PHONE_PATTERN.test(phone)) issues.phone = 'Solo números, espacios, + y -';
  return issues;
}

/** The section is *Falta* when the list is empty or any row is incomplete or invalid. */
export function contactsMissing(list: readonly ContactDraft[]): boolean {
  return list.length < MIN_CONTACTS || list.some((c) => Object.keys(contactIssues(c)).length > 0);
}

const isBlank = (c: ContactDraft) => !c.name.trim() && !c.relationship.trim() && !c.phone.trim();
const trimmed = (c: Pick<ContactDraft, 'name' | 'relationship' | 'phone'>) => ({ name: c.name.trim(), relationship: c.relationship.trim(), phone: c.phone.trim() });

/** The body of `PUT .../emergency-contacts` (and of the create): trimmed, in call order. */
export function contactsRequest(list: readonly ContactDraft[]): { name: string; relationship: string; phone: string }[] {
  return list.filter((c) => !isBlank(c)).map(trimmed);
}

/**
 * How many rows differ from the saved list, counted by position: an edited, moved, added or removed row is one
 * change. Empty rows aren't counted, so the placeholder row of a student without contacts is not a change.
 */
export function contactChanges(saved: readonly SavedContact[] | null | undefined, list: readonly ContactDraft[]): number {
  const before = [...(saved ?? [])].sort((a, b) => a.priority - b.priority).map(trimmed);
  const after = contactsRequest(list);
  let changes = 0;
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const a = before[i];
    const b = after[i];
    if (!a || !b || a.name !== b.name || a.relationship !== b.relationship || a.phone !== b.phone) changes++;
  }
  return changes;
}

/**
 * Whether an incomplete contact list stops the submit. On create the list is required; on edit only a list the
 * user changed is validated, so a legacy student with an empty or incomplete list still saves other fields.
 */
export function contactsBlockSubmit(
  isEdit: boolean,
  saved: readonly SavedContact[] | null | undefined,
  list: readonly ContactDraft[],
): boolean {
  if (!contactsMissing(list)) return false;
  return !isEdit || contactChanges(saved, list) > 0;
}

/** The toast when the record saved and the contacts did not (the contacts are saved after the record). */
export function contactsFailedMessage(reason: string | null): string {
  return `Los datos del estudiante se guardaron, pero no los contactos de emergencia${reason ? `: ${reason}` : '.'}`;
}
