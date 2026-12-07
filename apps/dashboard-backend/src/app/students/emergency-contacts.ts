import { BadRequestException } from '@nestjs/common';
import type { EmergencyContactInput } from './dto/emergency-contact.input';

/** BR-PPL-002.5: a student has 1 to 5 emergency contacts. */
export const MIN_EMERGENCY_CONTACTS = 1;
export const MAX_EMERGENCY_CONTACTS = 5;

export const EMERGENCY_CONTACTS_MIN_MESSAGE = 'Agrega al menos un contacto de emergencia.';
export const EMERGENCY_CONTACTS_MAX_MESSAGE = `Solo puedes registrar hasta ${MAX_EMERGENCY_CONTACTS} contactos de emergencia.`;

const MAX_NAME = 120;
const MAX_RELATIONSHIP = 60;
const MAX_PHONE = 30;
/** Loose on purpose: digits, spaces, `-` and `+`, with at least one digit. */
const PHONE_PATTERN = /^(?=.*\d)[\d\s+-]+$/;

/** A contact as it is stored: trimmed, with its call order. */
export interface EmergencyContactRow {
  name: string;
  relationship: string;
  phone: string;
  priority: number;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Validates an ordered list (BR .5) and returns the rows to store: values trimmed, priority = position + 1.
 * Throws `400` with a Spanish message that names the contact (`Contacto 2: …`) for a row problem.
 */
export function normalizeEmergencyContacts(input: unknown): EmergencyContactRow[] {
  const list = Array.isArray(input) ? (input as Partial<EmergencyContactInput>[]) : [];
  if (list.length < MIN_EMERGENCY_CONTACTS) throw new BadRequestException(EMERGENCY_CONTACTS_MIN_MESSAGE);
  if (list.length > MAX_EMERGENCY_CONTACTS) throw new BadRequestException(EMERGENCY_CONTACTS_MAX_MESSAGE);
  return list.map((item, index) => {
    const label = `Contacto ${index + 1}`;
    const name = text(item?.name);
    const relationship = text(item?.relationship);
    const phone = text(item?.phone);
    if (!name) throw new BadRequestException(`${label}: escribe el nombre.`);
    if (!phone) throw new BadRequestException(`${label}: escribe el teléfono.`);
    if (!PHONE_PATTERN.test(phone)) {
      throw new BadRequestException(`${label}: el teléfono solo puede tener números, espacios, + y -.`);
    }
    if (name.length > MAX_NAME) throw new BadRequestException(`${label}: el nombre es demasiado largo.`);
    if (relationship.length > MAX_RELATIONSHIP) throw new BadRequestException(`${label}: el parentesco es demasiado largo.`);
    if (phone.length > MAX_PHONE) throw new BadRequestException(`${label}: el teléfono es demasiado largo.`);
    return { name, relationship, phone, priority: index + 1 };
  });
}

/**
 * The first contact from the single-contact columns of a CSV import (`emergencyContactName`,
 * `emergencyContactPhone`); `null` when both are blank. The import keeps its own validation, so a lone
 * name or phone is kept as is.
 */
export function importedEmergencyContact(row: Record<string, unknown>): EmergencyContactRow | null {
  const name = text(row['emergencyContactName']);
  const phone = text(row['emergencyContactPhone']);
  return name || phone ? { name, relationship: '', phone, priority: 1 } : null;
}
