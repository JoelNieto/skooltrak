# ACA-002-S04 — The same filters on *Cursos* (`/courses`)

| | |
|---|---|
| **FRD** | [ACA-002](../frd/ACA-002-admin-course-filters.md) |
| **Implements** | FR-ACA-002.10, .11, .9 (for `/courses`); BR-ACA-002.1–.12 |
| **Status** | In review |
| **Branch** | `feat/ACA-002-S04-staff-courses-filters` |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As a school admin, *Cursos* filters like the admin list does. As a teacher, I can narrow my own courses by grade, plan, subject and area."

## Acceptance criteria
```gherkin
Scenario: Admin gets the full set on Cursos  @FR-ACA-002.10
  Given I am a school admin on /courses
  Then I see the search, "Filtros" with Grado, Plan de estudios, Asignatura and Docente
  And the area chips and "Necesitan atención" chips with counts
  When I choose "Sin docente"
  Then only the cards of courses without a teacher are shown

Scenario: Teacher gets the subset  @FR-ACA-002.11
  Given I am a teacher on /courses
  Then "Filtros" offers Grado, Plan de estudios and Asignatura, not Docente
  And I see the area chips with counts of my own courses
  And no "Necesitan atención" chips
  When I choose an area
  Then only my courses in that area are shown
  And "Cursos de {grupo}" is unchanged

Scenario: The view is kept in the URL  @FR-ACA-002.9
  Given I filter /courses by a grade and go to page 2
  When I reload the page
  Then the same grade and page are shown

Scenario: A teacher's counts stay in scope  (BR-ACA-002.2, .12, unit)
  Given a teacher calls GET /api/v1/courses/facets?needs=no-students
  Then only the teacher's own courses are counted
```

## Layers touched
- [ ] Prisma migration: none. API: none expected (S01–S02 endpoints already apply the role scope); add a unit test for a teacher's facets if S02 didn't cover it.
- [ ] Angular (`apps/web-dashboard/src/app/courses/courses.ts`, staff branch only): replace `searchText`/`debounceSignal`/`page`/`pageSize` with `tableQuery({ sort: name asc, pageSizes: [12, 24, 48], filters, url: { sortKeys: ['name'] } })`; send its params and filters to `/api/v1/courses` and `/api/v1/courses/facets`; toolbar (`ui-table-search`, `ui-filter-menu`, count, filter chips) above the cards; quick chips row as on `/admin/courses` (compact `uiChip`, warning tone for *Necesitan atención*); `uiTableNoResults`-style empty state when filtered. Extract the shared filter menu + quick chips into one component used by both pages, so they can't drift.
- [ ] Gate with `auth.hasPermission('MANAGE_COURSES')` (BR .12).
- [ ] Tests: component/unit for the gating; Playwright tagged `@FR-ACA-002.10`, `.11`, `.9`; re-run the existing `/courses` specs (`course-appearance`, `course-area.after`, `course-homeroom`).

## Out of scope for this slice
- Students' and parents' *Mis cursos*.
- Filtering *Cursos de {grupo}*.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
