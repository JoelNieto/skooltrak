import { HttpErrorResponse } from '@angular/common/http';
import { OFFLINE_ACTION } from '../core/connectivity';

/**
 * The request may have reached the API even so: no connection, or a proxy that gave up waiting. What it asked for
 * could be done or not.
 */
export function noAnswer(error: unknown): boolean {
  return error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
}

/** What to say when a change fails: a refusal in the API's own words, else `fallback`. */
export function storeErrorText(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return OFFLINE_ACTION;
  if (error.status < 400 || error.status >= 500) return fallback;
  const message = (error.error as { message?: unknown } | null)?.message;
  const text = Array.isArray(message) ? message[0] : message;
  return typeof text === 'string' && text.trim() ? text : fallback;
}
