import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Location } from '@angular/common';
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

describe('tableQuery with url', () => {
  const SORT_KEYS = ['name', 'code'];
  const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

  async function urlSetup(start = '/') {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.initialNavigation(); // listens to the browser's Back / Forward
    await router.navigateByUrl(start);
    const navigate = vi.spyOn(router, 'navigate');
    const query = TestBed.runInInjectionContext(() =>
      tableQuery({
        sort: { active: 'name', direction: 'asc' },
        filters: { group: '', teacher: '', tags: [] as string[] },
        url: { sortKeys: SORT_KEYS },
      }),
    );
    const settle = async () => {
      TestBed.tick();
      await wait();
      TestBed.tick();
    };
    await settle();
    navigate.mockClear();
    return { query, router, location, navigate, settle };
  }

  it('reads the initial state from the URL', async () => {
    const { query } = await urlSetup(
      '/?search=mat&orderBy=code&orderDirection=desc&page=3&pageSize=25&group=A&teacher=t1',
    );
    expect(query.search()).toBe('mat');
    expect(query.term()).toBe('mat');
    expect(query.params()).toEqual({ page: 3, pageSize: 25, search: 'mat', orderBy: 'code', orderDirection: 'desc' });
    expect(query.filters.group()).toBe('A');
    expect(query.filters.teacher()).toBe('t1');
    expect(query.filters.tags()).toEqual([]);
  });

  it('falls back to the defaults for invalid values and cleans the URL', async () => {
    const { query, router } = await urlSetup('/?orderBy=nope&orderDirection=up&pageSize=7&page=0');
    expect(query.params()).toEqual({ page: 1, pageSize: 10, orderBy: 'name', orderDirection: 'asc' });
    expect(router.url).toBe('/');
  });

  it('ignores a page that is not a number', async () => {
    const { query } = await urlSetup('/?page=abc');
    expect(query.page()).toBe(1);
  });

  it('keeps the page from the URL through the initial values', async () => {
    const { query, settle } = await urlSetup('/?page=4&group=A&search=x');
    await settle();
    expect(query.page()).toBe(4);
    query.filters.group.set('B');
    await settle();
    expect(query.page()).toBe(1);
  });

  it('writes changes and leaves defaults out of the URL', async () => {
    const { query, router, settle } = await urlSetup();
    query.filters.group.set('A');
    query.sort.set({ active: 'code', direction: 'desc' });
    query.pageSize.set(25);
    await settle();
    expect(router.url).toBe('/?orderBy=code&orderDirection=desc&pageSize=25&group=A');
    query.page.set(2);
    await settle();
    expect(router.url).toContain('page=2');
    query.clearFilters();
    query.sort.set({ active: 'name', direction: 'asc' });
    query.pageSize.set(10);
    await settle();
    expect(router.url).toBe('/');
  });

  it('replaces the history entry for the search and pushes one for a filter', async () => {
    const { query, navigate, router, settle } = await urlSetup();
    query.search.set('mat');
    TestBed.tick();
    await wait(350);
    TestBed.tick();
    await wait();
    expect(router.url).toBe('/?search=mat');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][1]).toMatchObject({ replaceUrl: true, queryParamsHandling: 'merge' });

    query.filters.group.set('A');
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate.mock.calls[1][1]).toMatchObject({ replaceUrl: false });
  });

  it('applies the URL on back and forward', async () => {
    const { query, router, location, settle } = await urlSetup();
    query.filters.group.set('A');
    await settle();
    query.filters.teacher.set('t1');
    await settle();
    expect(router.url).toBe('/?group=A&teacher=t1');
    location.back();
    await settle();
    expect(query.filters.group()).toBe('A');
    expect(query.filters.teacher()).toBe('');
    expect(router.url).toBe('/?group=A');
    location.forward();
    await settle();
    expect(query.filters.teacher()).toBe('t1');
  });

  it('applies a page from the URL on navigation without resetting it', async () => {
    const { query, router, settle } = await urlSetup('/?group=A');
    await router.navigateByUrl('/?group=B&page=3');
    await settle();
    expect(query.filters.group()).toBe('B');
    expect(query.page()).toBe(3);
  });

  it('does nothing to the router without the url option', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?page=3&group=A');
    const navigate = vi.spyOn(router, 'navigate');
    const query = TestBed.runInInjectionContext(() =>
      tableQuery({ sort: { active: 'name', direction: 'asc' }, filters: { group: '' } }),
    );
    query.filters.group.set('B');
    TestBed.tick();
    await wait();
    expect(query.page()).toBe(1);
    expect(query.filters.group()).toBe('B');
    expect(navigate).not.toHaveBeenCalled();
    expect(router.url).toBe('/?page=3&group=A');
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
