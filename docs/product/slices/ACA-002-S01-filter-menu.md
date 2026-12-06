# ACA-002-S01 — Filter by grade, plan, subject and teacher

| | |
|---|---|
| **FRD** | [ACA-002](../frd/ACA-002-admin-course-filters.md) |
| **Implements** | FR-ACA-002.1–.4, BR-ACA-002.1–.6 |
| **Status** | In review |
| **Branch** | `feat/ACA-002-S01-filter-menu` |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As a school admin I can open *Filtros* on *Cursos*, pick a grade, a plan of that grade, a subject or a teacher (or *Sin docente*), and see only those courses, with a chip for each filter."

## Acceptance criteria
```gherkin
Scenario: Filter by grade narrows the plans  @FR-ACA-002.1
  Given I am a school admin on /admin/courses
  When I choose "Grado" = a grade in "Filtros"
  Then only courses whose study plan belongs to that grade are listed
  And "Plan de estudios" only offers that grade's plans
  And a chip "Grado: <grade>" is shown

Scenario: Changing the grade clears a plan from another grade  @FR-ACA-002.1
  Given I filter by a grade and one of its plans
  When I choose another grade
  Then the plan filter is cleared

Scenario: Filter by subject  @FR-ACA-002.2
  When I pick a subject in "Asignatura"
  Then only that subject's courses are listed, with a chip "Asignatura: <subject>"

Scenario: Courses without a teacher  @FR-ACA-002.3
  When I choose "Sin docente" in "Docente"
  Then only courses with no teacher are listed, with a chip "Sin docente"

Scenario: Filters combine and clear  @FR-ACA-002.4
  Given a grade and a teacher filter are on
  Then only courses matching both are listed
  When I click "Limpiar filtros"
  Then every course of the school is listed again

Scenario: The role scope can't be widened  (BR-ACA-002.2, unit)
  Given a teacher calls GET /api/v1/courses?teacherId=<a colleague>
  Then the list is empty

Scenario: Ids of another organization match nothing  (BR-ACA-002.3, unit)
  When an admin calls GET /api/v1/courses?subjectId=<another org's subject>
  Then the list is empty and the response is 200
```

## Layers touched
- [ ] Prisma migration: none
- [ ] `libs/api-contracts`: `CourseListQueryDto extends FetchDataQueryDto` with `degreeId`, `subjectId`, `teacherId` (id or `none`)
- [ ] Nest (`apps/dashboard-backend/src/app/courses`): one `listWhere(query)` builder shared by `findAll` and `count`, applying organization, school, search, filters, then `roleScope` last; controller `findAll` / `count` take `CourseListQueryDto`
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular (`admin/pages/courses.ts`): `tableQuery` filters `degreeId`, `studyPlanId`, `subjectId`, `teacherId`; degrees from `/api/v1/degrees/by-school`; plans narrowed by grade (BR .4); `app-subject-combobox` and a teacher combobox in `ui-filter-menu`; one `ui-filter-chip` per active filter
- [ ] Tests: Nest unit (each filter, AND, `none`, role scope not widened, foreign ids empty); Playwright e2e tagged `@FR-ACA-002.1`–`.4` with fixtures for two grades, a course without a teacher

## Out of scope for this slice
- Area chips, *Necesitan atención* chips, counts, Estudiantes column (S02)
- URL state (S03)

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
