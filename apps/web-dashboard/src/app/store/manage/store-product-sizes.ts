/** One size row of the product editor (STO-001-S14). `id` is set for a size the product already has. */
export type SizeRow = {
  /** Stable key for `@for`; a new row gets the next one. */
  key: number;
  id?: string;
  label: string;
  /** Stock as the page loaded it (0 for a new size). */
  loaded: number;
  stock: number;
};

/** Labels are compared ignoring case and surrounding spaces, the way the API does. */
export const sizeKey = (label: string): string => label.trim().toLowerCase();

/** The presets of *Agregar tallas* (FR .13) live in `libs/shared`, next to the starter template's sizes (S06). */
export { SIZE_PRESETS, type SizePreset } from '#/shared';

/** Appends the sizes of a preset that the rows don't already have; never replaces or duplicates one. */
export function appendPreset(rows: readonly SizeRow[], sizes: readonly string[], firstKey: number): SizeRow[] {
  const have = new Set(rows.map((r) => sizeKey(r.label)));
  const added = sizes
    .filter((label) => !have.has(sizeKey(label)))
    .map((label, i) => ({ key: firstKey + i, label, loaded: 0, stock: 0 }));
  return [...rows, ...added];
}

/** The labels that are used twice (or more) and the rows that repeat an earlier one. */
export function duplicateRows(rows: readonly SizeRow[]): Set<number> {
  const seen = new Set<string>();
  const dup = new Set<number>();
  for (const r of rows) {
    const k = sizeKey(r.label);
    if (!k) continue;
    if (seen.has(k)) dup.add(r.key);
    seen.add(k);
  }
  return dup;
}

/** The change of an existing size since the page loaded it; null for a new size. */
export const stockChange = (r: SizeRow): number | null => (r.id ? r.stock - r.loaded : null);

/** "+3" or "−3" (a real minus sign). */
export const changeText = (n: number): string => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;

/** What the editor sends for the sizes: a delta for an existing size, the starting stock for a new one. */
export function sizesPayload(rows: readonly SizeRow[]) {
  return rows.map((r, i) =>
    r.id
      ? { id: r.id, label: r.label.trim(), sortOrder: i, stockDelta: r.stock - r.loaded }
      : { label: r.label.trim(), sortOrder: i, stock: r.stock },
  );
}
