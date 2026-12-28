/**
 * The API's own text for a failed request (the first one of a validation list), or `fallback`. Never
 * `error.message`, which is Angular's "Http failure response for …".
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const message = (error as { error?: { message?: unknown } } | null)?.error?.message;
  const text = Array.isArray(message) ? message[0] : message;
  return typeof text === 'string' && text ? text : fallback;
}
