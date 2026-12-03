import { HttpErrorResponse } from '@angular/common/http';

export const SEND_FAILED = 'No se pudo enviar. Intenta de nuevo.';

/**
 * BR-MOB-003.9: what to say when a send fails. A refusal from the server (4xx) is shown in its own
 * words ("Esta conversación está cerrada", "Este docente no recibe mensajes nuevos de acudientes"…);
 * anything else (no connection, a server error) asks to try again.
 */
export function sendErrorText(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) {
    const message = (error.error as { message?: unknown } | null)?.message;
    const text = Array.isArray(message) ? message[0] : message;
    if (typeof text === 'string' && text.trim()) return text;
  }
  return SEND_FAILED;
}
