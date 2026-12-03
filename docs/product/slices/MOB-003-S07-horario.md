# MOB-003-S07 — Horario per child

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.8 · BR-MOB-003.1, .6 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S07-horario` |
| **Estimate** | 1 day |
| **Design** | None in [Skooltrak Mobile — Parent App](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP): built from the Cursos screen's parts (child switcher, chips, rows with the course's color and icon). |

## User-visible outcome
"As a guardian I open Horario from Inicio or Mi cuenta, pick my child and see today's classes, in order, with the teacher, the room and the class under way; I can look at any other day of the week."

## Acceptance criteria
```gherkin
@FR-MOB-003.8
Given Paula's child Ana is in 7°A, which has the teacher's course in Aula 7 every day
When Paula picks Ana on Inicio and presses "Horario de clases"
Then Horario opens on Ana and on today (by the school's clock, "(hoy)"), titled with the day and "7°A"
And it lists today's classes in order, each with its times, the course with its color and icon, "Tomás Docente · Aula 7"
And the class under way is marked "Ahora"; a break shows as "Recreo"; a remote class says "Virtual"
When she picks Lunes
Then Monday's classes show; a day without classes says "No hay clases este día."
When she presses a class
Then the course's detail opens for Ana (FR .13)

Given Paula opens Horario from Mi cuenta
Then it opens on the child she last chose in Horario, else in Cursos, else in Inicio, else the home's default

Given the child has no group, or the group has no schedule
Then "Sin grupo asignado" or "Horario sin publicar" says so
```

## Layers touched
- [x] Prisma: none.
- [x] Nest: none new. Horario uses `GET /api/v1/groups-schedules/mine?studentId=` (`VIEW_SCHEDULES`; a linked child in any organization, else 403 *"No estás vinculado a este estudiante"*), as the web's parent Horario does. Each class now carries the course's `icon` (the course's, else the subject's, else `book-open`), as Cursos does. The response is an untyped interface, so the OpenAPI clients don't change.
- [x] Shared (`libs/shared`): `ParentScheduleResponse` and the day helpers (`scheduleDays`, `startDay`, `isCurrentSlot`, `timeRangeText`).
- [x] apps/mobile:
  - `schedule/schedule.ts` (route `schedule`, `?child=`): child switcher (no *Todos*), remembered per user; day chips (Monday to Friday, the weekend only when it has classes), opening on the school's today; the day's classes; empty and error states with *Reintentar*. Choosing a child makes their school active (FR-MOB-001.7).
  - Entry points (FRD §7): *Horario de clases* on Inicio's one-child view (opens on that child) and in Mi cuenta (the *Más* tab).
- [x] Tests: Vitest `schedule/schedule.spec.ts` (6), `parent-schedule.spec.ts` (4), the backend's `my-schedule.service.spec.ts` (icon fallback); Playwright `mobile/schedule.spec.ts` (2, read-only) tagged `@FR-MOB-003.8`.

## Out of scope for this slice
- A week grid: the phone shows one day at a time.
- The *Abrir clase virtual* link for remote classes (`remoteLink`).
- Offline (S06).

## Done checklist
- [x] Acceptance criteria pass (Vitest and Playwright)
- [x] Another family's child stays refused (the endpoint's existing rule and tests)
- [x] FRD slice table + `capabilities.md` updated
