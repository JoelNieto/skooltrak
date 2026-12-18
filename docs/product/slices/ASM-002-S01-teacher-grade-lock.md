# ASM-002-S01 — Period state and teacher grade lock

| | |
|---|---|
| **FRD** | [ASM-002](../frd/ASM-002-period-and-year-closure.md) |
| **Implements** | FR-ASM-002.1, FR-ASM-002.2, FR-ASM-002.3, BR-ASM-002.1 (without *Cerrado*), BR-ASM-002.2 |
| **Status** | In progress: code and unit tests done; the migration needs `prisma migrate dev` on a real DB and the Playwright spec (`period-lock.after.spec.ts`) needs a run |
| **Branch** | `feat/ASM-002-S01-teacher-grade-lock` |
| **Estimate** | 2 days |

## User-visible outcome
"As a teacher, I can grade a period until its deadline, and the gradebook tells me when that is. After it, the period is read-only for me. As an admin, I can still fix grades in it."

## The gap (from code)
- `GradeAccessService.assertCanWriteCourse` (`grades/grade-access.service.ts`) only checks that the caller teaches the course or is an admin.
- `GradebookService.saveCells` and `publish` never look at the period's dates or year.
- `GradesService` create, update and delete only check that the period belongs to the school (`assertPeriodForSchool`).
- So a teacher can change grades of any past period.

## Rules
- **State, per school, in the school's timezone:**
  - *Abierto* while today ≤ `endDate` + `School.gradeGraceDays`;
  - otherwise *En revisión*.
  - *Cerrado* comes in S02.
- **New field:** `School.gradeGraceDays Int @default(5)`. S01 reads it; the setting UI comes in S02.
- **One shared helper**, e.g. `periods/period-state.ts`: `periodState(period, school, today)` and `assertPeriodWritable(prisma, user, schoolId, periodId)`.
  - Admins (`GradeAccessService.isAdmin`) pass while not *Cerrado*.
  - Everyone else passes only while *Abierto*, otherwise **409** *"El periodo {nombre} ya no admite cambios. Pide a la administración que lo modifique."*
- **Called from:**
  - `PUT /gradebook/:courseId/cells`, with the input's `periodId`;
  - `POST /gradebook/:courseId/publish`, with each column's period;
  - `POST /grades`;
  - `PATCH /grades`: both the current and the new `periodId` when the period changes;
  - `DELETE /grades/:id`;
  - `POST`/`PATCH`/`DELETE /student-grades`, with the period of the cell's grade.

## Acceptance criteria
```gherkin
Scenario: Teacher grades before the deadline  @FR-ASM-002.1
  Given a period ending 2026-06-30, a school with 5 grace days in America/Panama
  And today is 2026-07-05 in Panama
  When the course's teacher opens the gradebook for that period
  Then the period shows "Abierto" and "Puedes calificar hasta el 5 de julio"
  And saving a score succeeds

Scenario: Teacher is locked out after the deadline  @FR-ASM-002.2 @BR-ASM-002.2
  Given the same period and today is 2026-07-06 in Panama
  When the course's teacher opens the gradebook for that period
  Then the period shows "En revisión" and the banner "Periodo en revisión: solo la administración puede modificar calificaciones"
  And the cells are read-only and "Guardar borrador", "Publicar" and "Nueva calificación" are hidden
  And "Exportar" is still available
  When the teacher sends PUT /api/v1/gradebook/:courseId/cells for that period anyway
  Then the API answers 409 "El periodo … ya no admite cambios. Pide a la administración que lo modifique."
  And nothing is saved

Scenario: Every teacher write path is locked  @BR-ASM-002.2
  Given a period that is "En revisión"
  Then POST /grades, PATCH /grades, DELETE /grades/:id, POST /gradebook/:courseId/publish,
       POST, PATCH and DELETE /student-grades by the course's teacher each answer 409
  And PATCH /grades moving a column from an open period into it answers 409

Scenario: Admin corrects a grade in review  @FR-ASM-002.3
  Given a period that is "En revisión"
  When an org admin changes a published score with a reason
  Then the score is saved and a revision is written (BR-ASM-001.8)

Scenario: Another organization's admin  @BR-ASM-002.13
  When an admin of another organization writes cells of that course
  Then the API answers 403 as today
```

## Layers touched
- [ ] Prisma migration: `School.gradeGraceDays` (default 5)
- [ ] Nest:
  - `periods/period-state.ts` (helper and unit tests: timezone edge at midnight, grace 0, admin versus teacher);
  - calls from `gradebook`, `grades` and `student-grades`;
  - `GET /gradebook/:courseId` returns `periods[].state`, `periods[].gradeDeadline` and `canEdit`.
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular `gradebook/gradebook-page.ts` and `gradebook-grid.ts`: state badge in the period switcher, deadline line, read-only banner, hide the write actions when `canEdit` is false
- [ ] Tests:
  - Nest unit tests for each write path (teacher 409, admin OK, cross-tenant 403);
  - Playwright tagged `@FR-ASM-002.1`, `@FR-ASM-002.2`, `@FR-ASM-002.3`.

## Out of scope for this slice
- Closing and reopening (S02), and the grace days setting UI (S02).
- Habits and attendance (S04), and buckets and period edits (S05).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
