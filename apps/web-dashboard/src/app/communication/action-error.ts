import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage, ShownError } from '../core/api-error-message';
import type { I18n, Language } from '../core/i18n/i18n';

/**
 * LOC-001-S12: a refused action of the communication screens, for a line that stays on screen; write it with
 * `shownError(error, i18n)`. `language` is the one the request was sent in.
 */
export function actionError(error: unknown, language: Language): ShownError {
  return { key: 'communication.somethingWrong', apiText: apiErrorMessage(error, ''), language };
}

/** A load that was refused or found nothing (said without telling which), not one that failed. */
export function isRefusal(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 403 || error.status === 404);
}

/** The same for a toast, which is written once: the API's reason, or our own "something went wrong". */
export function actionErrorText(error: unknown, i18n: I18n): string {
  return apiErrorMessage(error, i18n.t('communication.somethingWrong'));
}
