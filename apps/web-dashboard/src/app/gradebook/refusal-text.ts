import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../core/api-error-message';

/** The API's reason for a refused action (4xx), else our own plain words (LOC-001-S15). */
export function refusalText(error: unknown, fallback: string): string {
  const refused = error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500;
  return refused ? apiErrorMessage(error, fallback) : fallback;
}
