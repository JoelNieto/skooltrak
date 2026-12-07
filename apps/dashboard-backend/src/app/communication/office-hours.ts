import { BadRequestException } from '@nestjs/common';

export const OFFICE_HOURS_LENGTH = 'El horario de atención debe tener hasta 120 caracteres';

/** The horario de atención as stored: trimmed, at most 120 characters, empty clears it (COM-004 FR .6). */
export function normalizeOfficeHours(value: string | null | undefined): string | null {
  const hours = (value ?? '').trim();
  if (hours.length > 120) throw new BadRequestException(OFFICE_HOURS_LENGTH);
  return hours || null;
}
