import { isPlatformServer } from '@angular/common';
import {
  computed,
  effect,
  inject,
  linkedSignal,
  PLATFORM_ID,
  signal,
  Signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import type { UiTableSort } from '../components/table';

/** Filter values a table starts with: `{ status: '', groups: [] as string[], overdue: false }`. */
export type TableFilters = Record<string, unknown>;

export interface TableQueryOptions<F extends TableFilters> {
  /** The sort the table opens with. Every list has one, so the order is never left to chance. */
  sort: UiTableSort;
  /** Rows per page. Defaults to the first of `pageSizes`. */
  pageSize?: number;
  /** The choices in the paginator's "Filas por página". Defaults to 10, 25, 50. */
  pageSizes?: readonly number[];
  /** Filters and their "off" values; a filter counts as active while it differs from this. */
  filters?: F;
  /** Search waits this long after the last keystroke (ms). Clearing the box applies at once. */
  debounce?: number;
  /**
   * Keep the state in the page URL (opt-in; without it nothing touches the router). `true` syncs
   * search, sort, page, page size and every string filter as query params `search`, `orderBy`,
   * `orderDirection`, `page`, `pageSize` and `<filterKey>`. Values equal to the defaults stay out of the URL;
   * invalid ones (unknown sort key, page size not in `pageSizes`, page < 1) fall back to the default.
   * Filters whose "off" value is not a string (booleans, arrays) are not synced.
   * `{ sortKeys }` also restricts `orderBy` to those keys (the table's `uiSortHeader` values).
   */
  url?: true | { sortKeys?: readonly string[] };
}

/** What a list endpoint receives: the shared `FetchDataQueryDto` names (page, pageSize, search, orderBy, orderDirection). */
// A type, not an interface, so it spreads into a plain query record.
export type TableQueryParams = {
  page: number;
  pageSize: number;
  search?: string;
  orderBy: string;
  orderDirection: 'asc' | 'desc';
};

export interface TableQuery<F extends TableFilters = Record<never, never>> {
  /** The search box's text, as typed. Two-way: `[(value)]="query.search"` (ui-table-search does it). */
  readonly search: WritableSignal<string>;
  /** The search actually applied: debounced and trimmed. */
  readonly term: Signal<string>;
  /**
   * Two-way on the table: `<table uiTable [(sort)]="query.sort">`. Clicking a header never clears it;
   * set to null, it falls back to the default sort (`params` and clientRows always have one).
   */
  readonly sort: WritableSignal<UiTableSort | null>;
  /** The sort in effect: `sort`, or the default one. */
  readonly order: Signal<UiTableSort>;
  /** 1-based. Goes back to 1 whenever the search, a filter, the sort or the page size changes. */
  readonly page: WritableSignal<number>;
  readonly pageSize: WritableSignal<number>;
  readonly pageSizes: readonly number[];
  /** One signal per filter: `[(ngModel)]="query.filters.status"`. */
  readonly filters: { readonly [K in keyof F]: WritableSignal<F[K]> };
  /** All filter values in one object. */
  readonly filterValues: Signal<F>;
  /** Filters that differ from their "off" value; the ui-filter-menu button shows it. */
  readonly activeFilters: Signal<number>;
  /** A search or a filter is on: an empty table then means "no results", not "nothing yet". */
  readonly filtered: Signal<boolean>;
  /** Page, search and sort as the shared list query (`FetchDataQueryDto`). Add filters by hand. */
  readonly params: Signal<TableQueryParams>;
  /** The filter menu's "Limpiar": filters back to their "off" values (search stays). */
  clearFilters(): void;
  /** "Limpiar filtros" and the no-results button: the search and every filter. */
  clear(): void;
}

export const DEFAULT_PAGE_SIZES: readonly number[] = [10, 25, 50];

/**
 * The state of a list table, the same on every page: search, filters, sort and page, with the
 * rules that make lists predictable built in. Search is debounced; any change to the search, a
 * filter, the sort or the page size goes back to page 1; the sort is never empty; a filter is
 * "active" while it differs from its starting value. Call it in an injection context (a field):
 *
 *   readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' }, filters: { status: '' } });
 *
 *   subjects = httpResource<PaginatedResponse<Subject>>(() => ({
 *     url: '/api/v1/subjects',
 *     params: toFetchQueryRecord({ ...this.query.params(), status: this.query.filters.status() }),
 *   }));
 *
 *   <ui-table-panel>
 *     <ui-table-toolbar>
 *       <ui-table-search [query]="query" placeholder="Buscar por nombre" />
 *       <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">…</ui-filter-menu>
 *       <ui-table-count [total]="total()" one="materia" other="materias" />
 *     </ui-table-toolbar>
 *     <table uiTable [(sort)]="query.sort">…</table>
 *     <ui-paginator [query]="query" [total]="total()" />
 *   </ui-table-panel>
 *
 * Lists the browser already holds in full go through clientRows() with the same query.
 *
 * To keep the view in the URL (reload, shared link, Back button), opt in with `url`:
 *
 *   readonly query = tableQuery({
 *     sort: { active: 'name', direction: 'asc' },
 *     filters: { status: '' },
 *     url: { sortKeys: ['name', 'code'] },
 *   });
 *
 * Changes push a history entry (Back undoes the last one); typing in the search replaces the entry.
 */
export function tableQuery<F extends TableFilters = Record<never, never>>(
  options: TableQueryOptions<F>,
): TableQuery<F> {
  const pageSizes = options.pageSizes ?? DEFAULT_PAGE_SIZES;
  const defaults = (options.filters ?? {}) as F;
  const delay = options.debounce ?? 300;
  const server = isPlatformServer(inject(PLATFORM_ID));

  const urlOption = options.url;
  const route = urlOption ? inject(ActivatedRoute, { optional: true }) : null;
  const router = urlOption ? inject(Router, { optional: true }) : null;
  const sync = route && router ? { route, router } : null;
  const sortKeys = typeof urlOption === 'object' ? urlOption.sortKeys : undefined;
  const defaultSize = options.pageSize ?? pageSizes[0];
  const syncedFilters = Object.keys(defaults).filter((key) => typeof defaults[key] === 'string');

  const readUrl = (map: ParamMap): UrlState => {
    const orderBy = map.get('orderBy');
    const direction = map.get('orderDirection');
    const page = map.get('page');
    const size = Number(map.get('pageSize'));
    return {
      search: (map.get('search') ?? '').trim(),
      sort: {
        active: orderBy && (!sortKeys || sortKeys.includes(orderBy)) ? orderBy : options.sort.active,
        direction: direction === 'asc' || direction === 'desc' ? direction : options.sort.direction,
      },
      page: page && /^\d+$/.test(page) && Number(page) >= 1 ? Number(page) : 1,
      pageSize: pageSizes.includes(size) ? size : defaultSize,
      filters: Object.fromEntries(syncedFilters.map((key) => [key, map.get(key) ?? (defaults[key] as string)])),
    };
  };
  /** The query params for a state; `null` for a default, so `merge` removes it from the URL. */
  const toParams = (state: UrlState): Record<string, string | null> => {
    const { sort: base } = options;
    const sorted = state.sort.active !== base.active || state.sort.direction !== base.direction;
    return {
      search: state.search || null,
      orderBy: sorted ? state.sort.active : null,
      orderDirection: sorted ? state.sort.direction : null,
      page: state.page > 1 ? String(state.page) : null,
      pageSize: state.pageSize !== defaultSize ? String(state.pageSize) : null,
      ...Object.fromEntries(
        syncedFilters.map((key) => [key, state.filters[key] !== defaults[key] ? state.filters[key] : null]),
      ),
    };
  };
  const initial = sync ? readUrl(sync.route.snapshot.queryParamMap) : null;

  const search = signal(initial?.search ?? '');
  const term = signal(initial?.search ?? '');
  effect((onCleanup) => {
    const next = search().trim();
    if (next === untracked(term)) return;
    // Clearing applies at once; the server render has no one typing.
    if (!next || server) {
      term.set(next);
      return;
    }
    const timer = setTimeout(() => term.set(next), delay);
    onCleanup(() => clearTimeout(timer));
  });

  const sort = signal<UiTableSort | null>(initial?.sort ?? options.sort);
  const activeSort = computed(() => sort() ?? options.sort);
  const pageSize = signal(initial?.pageSize ?? defaultSize);
  const filters = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, signal(initial?.filters[key] ?? value)]),
  ) as unknown as { [K in keyof F]: WritableSignal<F[K]> };
  const filterValues = computed(
    () => Object.fromEntries(Object.entries(filters).map(([key, s]) => [key, (s as Signal<unknown>)()])) as F,
  );

  const page = linkedSignal<readonly [string, UiTableSort, number, F], number>({
    source: () => [term(), activeSort(), pageSize(), filterValues()] as const,
    // The first value is the URL's page; after that, any change to the source goes back to 1.
    computation: (_, previous) => (previous ? 1 : (initial?.page ?? 1)),
  });

  const activeFilters = computed(() => {
    const values = filterValues();
    return Object.keys(defaults).filter((key) => !sameValue(values[key], defaults[key])).length;
  });

  const clearFilters = () => {
    for (const [key, s] of Object.entries(filters)) (s as WritableSignal<unknown>).set(defaults[key]);
  };

  if (sync) {
    const current = (): UrlState => ({
      search: term(),
      sort: activeSort(),
      page: page(),
      pageSize: pageSize(),
      filters: filterValues() as Record<string, string>,
    });
    const sameParams = (a: Record<string, string | null>, b: Record<string, string | null>) =>
      Object.keys(a).every((key) => (a[key] ?? null) === (b[key] ?? null));

    // Back / forward (and links): apply the URL when it differs from the state.
    sync.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((map) => {
      const next = readUrl(map);
      const now = current();
      if (sameParams(toParams(next), toParams(now))) return;
      search.set(next.search);
      term.set(next.search);
      if (next.sort.active !== now.sort.active || next.sort.direction !== now.sort.direction) sort.set(next.sort);
      pageSize.set(next.pageSize);
      for (const key of syncedFilters) (filters[key as keyof F] as WritableSignal<unknown>).set(next.filters[key]);
      // Last: the other changes send the page back to 1, and the URL's page wins.
      page.set(next.page);
    });

    // State to URL. Not on the server: there is no URL to rewrite.
    if (!server) {
      let previous: { term: string; rest: string } | null = null;
      effect(() => {
        const state = current();
        const rest = JSON.stringify([state.sort, state.pageSize, state.filters]);
        untracked(() => {
          const params = toParams(state);
          const before = previous;
          previous = { term: state.search, rest };
          const url = sync.route.snapshot.queryParamMap;
          if (Object.keys(params).every((key) => (params[key] ?? null) === (url.get(key) ?? null))) return;
          // The first write only tidies an invalid URL; typing in the search must not add an entry per keystroke.
          const replaceUrl = !before || (before.term !== state.search && before.rest === rest);
          void sync.router.navigate([], {
            relativeTo: sync.route,
            queryParams: params,
            queryParamsHandling: 'merge',
            replaceUrl,
          });
        });
      });
    }
  }

  return {
    search,
    term: term.asReadonly(),
    sort,
    order: activeSort,
    page,
    pageSize,
    pageSizes,
    filters,
    filterValues,
    activeFilters,
    filtered: computed(() => !!term() || activeFilters() > 0),
    params: computed(() => ({
      page: page(),
      pageSize: pageSize(),
      ...(term() ? { search: term() } : {}),
      orderBy: activeSort().active,
      orderDirection: activeSort().direction,
    })),
    clearFilters,
    clear: () => {
      search.set('');
      clearFilters();
    },
  };
}

interface UrlState {
  search: string;
  sort: UiTableSort;
  page: number;
  pageSize: number;
  filters: Record<string, string>;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  return Object.is(a, b);
}

type SortValue = string | number | boolean | Date | null | undefined;

export interface ClientRowsOptions<T, F extends TableFilters> {
  /** The text the search looks in. Matches ignore case and accents. */
  search?: (row: T) => SortValue | readonly SortValue[];
  /** One accessor per sortable column key (the `uiSortHeader` value). Empty values sort last. */
  sort: Record<string, (row: T) => SortValue>;
  /** Whether a row passes the filters. */
  filter?: (row: T, filters: F) => boolean;
}

export interface ClientRows<T> {
  /** The rows on the current page. */
  rows: Signal<T[]>;
  /** Rows that pass the search and filters, on every page: the paginator's and the count's total. */
  total: Signal<number>;
}

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Lowercase, without accents: "Álvaro" and "alvaro" match. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');
}

/**
 * The same search, filters, sort and pagination as a server list, applied in the browser, for lists
 * an endpoint returns in full (a school's periods, a course's assignments). The template is the one a
 * server list uses; only the rows come from here:
 *
 *   readonly query = tableQuery({ sort: { active: 'startDate', direction: 'asc' } });
 *   readonly view = clientRows(this.list.rows, this.query, {
 *     search: (p) => [p.name, p.shortName],
 *     sort: { name: (p) => p.name, startDate: (p) => p.startDate },
 *   });
 *
 *   @for (p of view.rows(); track p.id) {…}
 *   <ui-paginator [query]="query" [total]="view.total()" />
 *
 * Sorting is stable (ties keep the endpoint's order) and puts empty values last in both directions.
 */
export function clientRows<T, F extends TableFilters>(
  source: Signal<readonly T[] | null | undefined>,
  query: TableQuery<F>,
  options: ClientRowsOptions<T, F>,
): ClientRows<T> {
  const matching = computed(() => {
    const rows = source() ?? [];
    const term = normalizeSearch(query.term());
    const filters = query.filterValues();
    const filtered = rows.filter((row) => {
      if (options.filter && !options.filter(row, filters)) return false;
      if (!term || !options.search) return true;
      const haystack = ([] as SortValue[]).concat(options.search(row) as SortValue | SortValue[]);
      return haystack.some((value) => value != null && normalizeSearch(String(value)).includes(term));
    });
    const { active, direction } = query.order();
    const key = options.sort[active];
    if (!key) return filtered;
    const dir = direction === 'asc' ? 1 : -1;
    return filtered
      .map((row, index) => ({ row, index, value: key(row) }))
      .sort((a, b) => compareValues(a.value, b.value, dir) || a.index - b.index)
      .map((entry) => entry.row);
  });

  return {
    total: computed(() => matching().length),
    rows: computed(() => {
      const size = query.pageSize();
      const start = (query.page() - 1) * size;
      return matching().slice(start, start + size);
    }),
  };
}

function compareValues(a: SortValue, b: SortValue, dir: number): number {
  const emptyA = a == null || a === '';
  const emptyB = b == null || b === '';
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  if (typeof a === 'string' && typeof b === 'string') return collator.compare(a, b) * dir;
  const x = a instanceof Date ? a.getTime() : Number(a);
  const y = b instanceof Date ? b.getTime() : Number(b);
  return (x === y ? 0 : x < y ? -1 : 1) * dir;
}
