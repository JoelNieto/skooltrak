# ACA-002-S03 — Filters, sort and page kept in the URL

| | |
|---|---|
| **FRD** | [ACA-002](../frd/ACA-002-admin-course-filters.md) |
| **Implements** | FR-ACA-002.9, BR-ACA-002.11 |
| **Status** | Proposed |
| **Branch** | `feat/ACA-002-S03-url-state` |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As a school admin I can reload *Cursos* or send its link to a colleague and get the same filtered view; the back button undoes my last filter change."

## Acceptance criteria
```gherkin
Scenario: Reload keeps the view  @FR-ACA-002.9
  Given I filter by a grade, search "mat" and sort by "Docente" descending on page 2
  When I reload the page
  Then the same filters, search, sort and page are shown

Scenario: Default values stay out of the URL  @FR-ACA-002.9
  When I clear every filter
  Then the URL is /admin/courses with no query parameters

Scenario: Back undoes a filter change  @FR-ACA-002.9
  Given I chose a grade and then a teacher
  When I press the browser's back button
  Then only the grade filter is on

Scenario: Invalid values fall back  (BR-ACA-002.11)
  When I open /admin/courses?orderBy=nope&pageSize=7&page=0
  Then the list opens with the default sort, page size 10, page 1
```

## Layers touched
- [ ] `libs/ui` `tableQuery`: opt-in `syncToUrl: true` (or a key prefix) that reads the initial state from `ActivatedRoute` query params and writes changes with `Router.navigate([], { queryParams, queryParamsHandling: 'merge' })`; search typing uses `replaceUrl`; defaults are omitted; values are validated against `pageSizes` and the known filter keys. Unit tests in `libs/ui`.
- [ ] Angular: `admin/pages/courses.ts` turns it on; sort keys validated against the table's `uiSortHeader` keys
- [ ] Tests: `libs/ui` unit tests for read/write/defaults/invalid values; Playwright e2e tagged `@FR-ACA-002.9`

## Out of scope for this slice
- Turning URL sync on for the other admin tables (each can opt in later)
- Saved views

## Done checklist
- [ ] Acceptance criteria pass
- [ ] FRD slice table + `capabilities.md` updated
