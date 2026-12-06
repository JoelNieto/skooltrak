# ACA-002-S02 — Area and "Necesitan atención" chips with counts; Estudiantes column

| | |
|---|---|
| **FRD** | [ACA-002](../frd/ACA-002-admin-course-filters.md) |
| **Implements** | FR-ACA-002.5–.8, BR-ACA-002.5, .7–.10 |
| **Status** | In review |
| **Branch** | `feat/ACA-002-S02-chips-with-counts` |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As a school admin I see at a glance how many courses have no teacher, no students or no timetable, click one to list them, filter by subject area, and see each course's student count."

## Acceptance criteria
```gherkin
Scenario: Area chips with counts  @FR-ACA-002.5
  Given the school has courses in the areas "Ciencias" and "Lenguas" and one with no area
  When I open /admin/courses
  Then I see "Todas", "Ciencias · n", "Lenguas · n" and "Otras · 1"
  When I choose "Ciencias"
  Then only Ciencias courses are listed

Scenario: Setup gaps  @FR-ACA-002.6
  Given one course has no students and one has no timetable
  Then "Necesitan atención" shows "Sin estudiantes · 1" and "Sin horario · 1"
  When I choose "Sin estudiantes"
  Then only that course is listed
  When I click it again
  Then the filter is off

Scenario: Counts follow the other filters  @FR-ACA-002.7
  Given I filter by a grade
  Then each area and setup-gap count only counts that grade's courses

Scenario: Estudiantes column  @FR-ACA-002.8
  Then each row shows its active enrollments, excluded ones not counted
  And sorting by "Estudiantes" orders the rows by that count

Scenario: Counts stay in scope  (BR-ACA-002.10, unit)
  Given a teacher calls GET /api/v1/courses/facets
  Then only the teacher's own courses are counted
```

## Layers touched
- [ ] Prisma migration: none
- [ ] `libs/api-contracts`: `CourseListQueryDto` gains `area` and `needs`
- [ ] Nest: `listWhere` handles `area` (BR .7) and `needs` (BR .8, .9); `findAll` adds `studentCount` (`_count` on active enrollments) and the `students` sort; new `GET v1/courses/facets` (declared before `:id`) using `groupBy` on subject area and three counts, each without its own group (BR .10)
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular: facets `httpResource` with the list's params; `button[uiChip]` + `ChipCount` rows; *Sin docente* chip bound to the S01 `teacherId` filter (BR .5); Estudiantes column with `uiSortHeader="students"`
- [ ] Tests: Nest unit (areas incl. *Otras*, each need, counts exclude their own group, role scope); Playwright e2e tagged `@FR-ACA-002.5`–`.8`

## Out of scope for this slice
- URL state (S03)

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
