/** A value used to look a row up (a token, a code, an id) must be a non-empty text. */
export function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}
