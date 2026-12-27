import { BadRequestException } from '@nestjs/common';

/** ASM-002-S02: the messages of closing and reopening a period (FR-ASM-002.7, .8). */
export const CLOSE_CURRENT_YEAR_ONLY = 'Solo se pueden cerrar periodos del año escolar actual';
export const REOPEN_REASON_INVALID = 'Indica el motivo (entre 3 y 300 caracteres)';
export const GRACE_DAYS_INVALID = 'Los días deben estar entre 0 y 60';

export const REASON_MIN = 3;
export const REASON_MAX = 300;

/** 409: closing a period that has not ended in the school's timezone. */
export const periodNotEndedMessage = (periodName: string) => `El periodo ${periodName} aún no ha terminado`;
/** 409: closing a period that is already closed. */
export const periodAlreadyClosedMessage = (periodName: string) => `El periodo ${periodName} ya está cerrado`;
/** 409: reopening a period that is not closed. */
export const periodNotClosedMessage = (periodName: string) => `El periodo ${periodName} no está cerrado`;

/** The trimmed reopen reason, or 400 when it is not 3–300 characters. */
export function validReopenReason(reason: unknown): string {
  const trimmed = typeof reason === 'string' ? reason.trim() : '';
  if (trimmed.length < REASON_MIN || trimmed.length > REASON_MAX) throw new BadRequestException(REOPEN_REASON_INVALID);
  return trimmed;
}
