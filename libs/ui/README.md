# ui

This library was generated with [Nx](https://nx.dev).

## Running unit tests

Run `nx test ui` to execute the unit tests.

## List tables

Every table that lists records (students, files, payments, orders…) follows one pattern, so search,
filters, sorting and paging behave the same everywhere. The reference is the Storybook story
**Patterns/Data table** (`src/lib/ui/patterns/data-table.stories.ts`).

```ts
readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' }, filters: { status: '' } });

// Server list: the endpoint pages, searches and sorts (shared FetchDataQueryDto names).
rows = httpResource<PaginatedResponse<Row>>(() => ({
  url: '/api/v1/things',
  params: toFetchQueryRecord({ ...this.query.params(), status: this.query.filters.status() }),
}));
list = listState(this.rows);

// Or a list the endpoint returns in full: same query, applied in the browser.
view = clientRows(this.list.rows, this.query, { search: (r) => r.name, sort: { name: (r) => r.name } });
```

```html
<ui-table-panel>
  <ui-table-toolbar label="Filtrar cosas">
    <ui-table-search [query]="query" placeholder="Buscar por nombre" />
    <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">…</ui-filter-menu>
    <ui-table-count [total]="total()" one="cosa" other="cosas" />
    <!-- uiToolbarChips: one ui-filter-chip per active filter + "Limpiar filtros" -->
  </ui-table-toolbar>
  <table uiTable [(sort)]="query.sort">
    <!-- th uiSortHeader="name"; tbody uiTableSkeleton / uiTableError / rows;
         @empty: uiTableNoResults when query.filtered(), else uiTableEmpty -->
  </table>
  <ui-paginator [query]="query" [total]="total()" />
</ui-table-panel>
```

The rules `tableQuery` and the components enforce:

- **Sorting.** Every list has a default sort (shown on its header) and a header click never clears
  it: ascending first, then it toggles. Ties are broken the same way every time (the API adds `id`;
  `clientRows` keeps the endpoint's order), and empty values sort last. The API only sorts by the
  columns it whitelists (`listOrderBy` in dashboard-backend); unknown keys fall back to the default.
- **Search.** Debounced (300 ms), trimmed, applied at once when cleared. `clientRows` matches without
  case or accents.
- **Filters.** Search stays visible; every other filter lives in the one `ui-filter-menu`, and each
  active filter shows as a removable chip. A filter is "active" while it differs from its starting
  value.
- **Pagination.** Page sizes 10 / 25 / 50 (rosters default to 50). Changing the search, a filter,
  the sort or the page size goes back to page 1; when rows go away the paginator moves to the last
  page that exists. With no more rows than the smallest page size the paginator hides itself.
- **States.** A skeleton only on a slow first load; afterwards the old rows stay, dimmed, while the
  next page loads (`listState`). An empty table says "Sin resultados" with "Limpiar filtros" when a
  search or filter is on, and "Aún no hay…" otherwise.

Tables that are not record lists keep their own layout: data-entry grids (attendance, gradebook,
habit evaluations), documents (receipts, account statements, grade reports, order details) and
inline editors (store categories, product variants).
