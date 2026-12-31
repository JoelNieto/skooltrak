import { apiError } from '@/auth/errors';
import { BadRequestException } from '@nestjs/common';


/** The horario de atención as stored: trimmed, at most 120 characters, empty clears it (COM-004 FR .6). */
export function normalizeOfficeHours(value: string | null | undefined): string | null {
  const hours = (value ?? '').trim();
  if (hours.length > 120) throw new BadRequestException(apiError('communication.officeHoursLength', { max: 120 }));
  return hours || null;
}
