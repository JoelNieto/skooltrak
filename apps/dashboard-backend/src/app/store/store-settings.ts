/** STO-001-S02: pure helpers for a store's settings (name, link, what it needs to open). */

/** BR-STO-001.4: 3-40 characters of `a-z`, `0-9` and `-`, starting and ending with a letter or digit. */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
export const SLUG_INVALID = 'Enlace no válido.';
export const SLUG_TAKEN = 'Ese enlace ya está en uso.';
export const REOPEN_DATE_PAST = 'La fecha de regreso debe ser posterior a hoy.';
export const STORE_OFF = 'La tienda está apagada.';

/** BR-STO-001.5: the four things a store needs before it opens, as the error and the assistant name them. */
export const MISSING_LINK = 'un enlace para la tienda';
export const MISSING_PRODUCT = 'un producto visible con inventario';
export const MISSING_DELIVERY = 'una forma de entrega';
export const MISSING_PAYMENT = 'una forma de pago';

export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

/** The name a store starts with: "Tienda " + the school's short name, or the school's name without one. */
export function defaultStoreName(school: { name: string; shortName?: string | null }): string {
  const short = school.shortName?.trim();
  return short ? `Tienda ${short}` : school.name;
}

/** "a", "a y b", "a, b y c". */
export function listInSpanish(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}
