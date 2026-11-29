import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { clientRows, normalizeSearch, tableQuery } from './table-query';

interface Row {
  name: string;
  age: number | null;
  group: string;
}

const ROWS: Row[] = [
  { name: 'Álvaro', age: 12, group: 'A' },
  { name: 'beatriz', age: null, group: 'B' },
  { name: 'Carla', age: 9, group: 'A' },
  { name: 'Dario 10', age: 12, group: 'B' },
  { name: 'Dario 9', age: 11, group: 'A' },
];

function setup() {
  vi.useFakeTimers();
  const query = TestBed.runInInjectionContext(() =>
    tableQuery({
      sort: { active: 'name', direction: 'asc' },
      pageSize: 2,
      filters: { group: '', tags: [] as string[] },
    }),
  );
  const flush = (ms = 0) => {
    vi.advanceTimersByTime(ms);
    TestBed.tick();
  };
  return { query, flush };
}

afterEach(() => vi.useRealTimers());

describe('tableQuery', () => {
  it('starts on page 1 with the default sort and no filters', () => {
    const { query } = setup();
    expect(query.params()).toEqual({ page: 1, pageSize: 2, orderBy: 'name', orderDirection: 'asc' });
    expect(query.activeFilters()).toBe(0);
    expect(query.filtered()).toBe(false);
  });

  it('debounces the search, trims it, and clears at once', () => {
    const { query, flush } = setup();
    query.search.set('  ana ');
    flush(100);
    expect(query.term()).toBe('');
    flush(300);
    expect(query.term()).toBe('ana');
    expect(query.params().search).toBe('ana');
    query.search.set('');
    flush();
    expect(query.term()).toBe('');
    expect(query.params().search).toBeUndefined();
  });

  it('goes back to page 1 when the search, a filter, the sort or the page size changes', () => {
    const { query, flush } = setup();
    const back = (change: () => void) => {
      query.page.set(3);
      change();
      flush(400);
      return query.page();
    };
    expect(back(() => query.search.set('x'))).toBe(1);
    expect(back(() => query.filters.group.set('A'))).toBe(1);
    expect(back(() => query.sort.set({ active: 'name', direction: 'desc' }))).toBe(1);
    expect(back(() => query.pageSize.set(25))).toBe(1);
    query.page.set(3);
    expect(query.params().page).toBe(3);
  });

  it('counts filters that differ from their defaults, and clears them', () => {
    const { query, flush } = setup();
    query.filters.group.set('A');
    query.filters.tags.set(['x']);
    query.search.set('ana');
    flush(400);
    expect(query.activeFilters()).toBe(2);
    query.clearFilters();
    expect(query.activeFilters()).toBe(0);
    expect(query.filtered()).toBe(true);
    query.clear();
    flush();
    expect(query.filtered()).toBe(false);
  });

  it('falls back to the default sort when the sort is cleared', () => {
    const { query } = setup();
    query.sort.set(null);
    expect(query.order()).toEqual({ active: 'name', direction: 'asc' });
  });
});

describe('clientRows', () => {
  function view() {
    const ctx = setup();
    const source = signal<Row[] | undefined>(ROWS);
    const rows = TestBed.runInInjectionContext(() =>
      clientRows(source, ctx.query, {
        search: (r) => r.name,
        sort: { name: (r) => r.name, age: (r) => r.age },
        filter: (r, f) => !f.group || r.group === f.group,
      }),
    );
    return { ...ctx, source, rows };
  }

  it('sorts names the Spanish way (accents, case, numbers) and pages', () => {
    const { query, rows } = view();
    query.pageSize.set(10);
    expect(rows.rows().map((r) => r.name)).toEqual(['Álvaro', 'beatriz', 'Carla', 'Dario 9', 'Dario 10']);
    query.pageSize.set(2);
    query.page.set(2);
    expect(rows.rows().map((r) => r.name)).toEqual(['Carla', 'Dario 9']);
    expect(rows.total()).toBe(5);
  });

  it('keeps empty values last in both directions and ties in source order', () => {
    const { query, rows } = view();
    query.pageSize.set(10);
    query.sort.set({ active: 'age', direction: 'asc' });
    expect(rows.rows().map((r) => r.name)).toEqual(['Carla', 'Dario 9', 'Álvaro', 'Dario 10', 'beatriz']);
    query.sort.set({ active: 'age', direction: 'desc' });
    expect(rows.rows().map((r) => r.name)).toEqual(['Álvaro', 'Dario 10', 'Dario 9', 'Carla', 'beatriz']);
  });

  it('searches without case or accents, and filters', () => {
    const { query, rows, flush } = view();
    query.search.set('alva');
    flush(400);
    expect(rows.rows().map((r) => r.name)).toEqual(['Álvaro']);
    query.search.set('');
    query.filters.group.set('B');
    flush();
    expect(rows.total()).toBe(2);
  });

  it('treats a missing source as no rows', () => {
    const { source, rows } = view();
    source.set(undefined);
    expect(rows.rows()).toEqual([]);
    expect(rows.total()).toBe(0);
  });
});

describe('normalizeSearch', () => {
  it('drops accents and case', () => {
    expect(normalizeSearch('ÁÉÍÓÚ Ñandú')).toBe('aeiou nandu');
  });
});
