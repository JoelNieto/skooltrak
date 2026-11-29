/** What a list query says about order (the `orderBy` / `orderDirection` of FetchDataQueryDto). */
export interface ListOrderQuery {
  orderBy?: string;
  orderDirection?: 'asc' | 'desc';
}

/**
 * The columns a list can be sorted by, keyed by the name the client sends (the `uiSortHeader` key),
 * each giving the Prisma order for a direction. Relation fields and several-column names go here:
 *
 *   const STUDENT_SORTS = {
 *     name: (d) => [{ user: { firstName: d } }, { user: { lastName: d } }],
 *     createdAt: (d) => ({ createdAt: d }),
 *   } satisfies ListSorts<Prisma.StudentOrderByWithRelationInput>;
 */
export type ListSorts<O> = Record<string, (direction: 'asc' | 'desc') => O | O[]>;

/**
 * The Prisma `orderBy` for a list page. Only known columns sort (anything else falls back to
 * `fallback`, so a stale or hand-typed `orderBy` never turns into a 500), and `id` always breaks
 * ties, so rows with equal values keep the same order on every page and never repeat or go missing
 * between pages.
 */
export function listOrderBy<O>(
  query: ListOrderQuery,
  sorts: ListSorts<O>,
  fallback: { orderBy: string; orderDirection: 'asc' | 'desc' },
): O[] {
  const known = query.orderBy && Object.prototype.hasOwnProperty.call(sorts, query.orderBy);
  const key = known ? (query.orderBy as string) : fallback.orderBy;
  const direction = known ? (query.orderDirection ?? 'asc') : fallback.orderDirection;
  const order = sorts[key](direction);
  return [...(Array.isArray(order) ? order : [order]), { id: 'asc' } as O];
}
