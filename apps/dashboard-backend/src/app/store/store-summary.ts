import { addDays, localMidnight, schoolLocalTime } from '../home/home-time';

/** BR .18: a size with this many units or fewer is running out. */
export const LOW_STOCK_MAX = 5;
export const LOW_STOCK_ROWS = 8;
export const OLDEST_OPEN_ROWS = 5;
export const BEST_SELLER_ROWS = 5;

/**
 * The school's calendar for the store (FRD §6): when this month, this year and today started, and yesterday's local
 * midnight, as UTC instants. The same month `listSchools` counts.
 */
export function schoolStoreRange(now: Date, timezone: string | null | undefined) {
  const today = schoolLocalTime(now, timezone).date;
  return {
    monthStart: localMidnight(`${today.slice(0, 7)}-01`, timezone),
    /** STO-001-S14: 1 January of the school's calendar year, at local midnight. */
    yearStart: localMidnight(`${today.slice(0, 4)}-01-01`, timezone),
    todayStart: localMidnight(today, timezone),
    yesterdayStart: localMidnight(addDays(today, -1), timezone),
  };
}

export type LowStockRow = { productId: string; productName: string; variantLabel: string; stock: number };

/** Agotado first, then fewest units, then product name (and size, to be stable); capped, with a "more" flag. */
export function rankLowStock(rows: LowStockRow[], limit = LOW_STOCK_ROWS) {
  const sorted = rows
    .filter((r) => r.stock >= 0 && r.stock <= LOW_STOCK_MAX)
    .sort(
      (a, b) =>
        a.stock - b.stock ||
        a.productName.localeCompare(b.productName, 'es') ||
        a.variantLabel.localeCompare(b.variantLabel, 'es'),
    );
  return { rows: sorted.slice(0, limit), more: sorted.length > limit };
}
