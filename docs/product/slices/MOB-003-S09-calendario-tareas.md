# MOB-003-S09 — Tareas, week by week

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.16 · BR-MOB-003.12, .1, .6 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S09-tareas` |
| **Estimate** | 2 days |
| **Design** | [11 · Calendario de tareas](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP#artboard-Assignments-schedule) |

## User-visible outcome
"As a guardian I open Tareas, pick my child and see this week's assignments day by day across all their courses, the overdue ones first; I can go back or ahead to any week of the school year."

## Acceptance criteria
```gherkin
@FR-MOB-003.16
Given Paula's child Ana has assignments due this week in two courses, and one overdue from last week
When Paula presses "Tareas" in the Cursos header
Then Tareas opens on Ana and on the current week, by the school's clock
And the week strip marks the days with something due, today highlighted
And "Vencidas" lists the overdue one first, then the week's assignments grouped by day, today as "Hoy"
And each row shows the course's avatar, the title, the course and teacher, and its status
When she picks "Pendientes"
Then only pending ones show, with the filter's count
When she goes to the next week
Then that week's assignments show, without "Vencidas"
When she presses a row
Then the assignment's page opens (FR .15)

Given Paula opens Tareas from a course's "Calendario", or from an overdue alert on Inicio
Then it opens on that child and the current week

Given a week with nothing due
Then it says "No hay tareas esta semana."

@BR-MOB-003.12
Given the first week of Ana's school year
Then the strip can't go back further
And asking the API for a week outside the year answers 404 "Semana fuera del año escolar"
```

## Layers touched
- [x] Prisma: none.
- [x] Nest: `GET /v1/home/parent/child/:studentId/work?week=` reuses Cursos' work query (`workBetween`) with a week's window; a malformed week answers 400 *"Semana inválida"*; the current week always answers, even between school years; returns the week's items, the overdue ones of the last 7 days on the current week, `today`, and the year's first and last weeks. Response type in `libs/shared`; OpenAPI regenerated.
- [x] apps/mobile:
  - `assignments/tareas.ts` (route `tareas`, `?child=&week=`): child switcher (Cursos'), week strip, filters, day groups, empty and error states, offline reading.
  - Entry points: *Tareas* in the Cursos header, *Calendario* in the course's Tareas tab, Inicio's *Tarea vencida* alert (*Ver tareas*; it opened the web's progress page before).
  - The week strip marks days (a dot per assignment, red when overdue) and today; it is not a day picker.
- [x] Tests: Nest unit (week bounds, overdue only on the current week, wrong child); mobile unit (grouping, filters); Playwright e2e tagged `@FR-MOB-003.16`.

## Out of scope for this slice
- *Todos los hijos* in one calendar (decided 2026-12-04: one child at a time).
- A month view.

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-child and out-of-year weeks refused (test)
- [x] FRD slice table + `capabilities.md` updated
