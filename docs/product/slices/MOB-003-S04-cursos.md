# MOB-003-S04 — Cursos: each child's courses and a course's detail

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.9, .13 · BR-MOB-003.1, .2, .6, .7, .8 · the *Cursos* tab of §7 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S04-cursos` |
| **Estimate** | 2–3 days |
| **Design** | [Skooltrak Mobile — Parent App](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP): *Courses* and *Course detail* |

## User-visible outcome
"As a guardian I open **Cursos**, pick a child and a period, and see each of their courses with its teacher, its average and what's overdue or pending. I tap a course to see its times, the child's average, attendance and submissions there, and its assignments, published grades and attendance records."

## Acceptance criteria
```gherkin
@FR-MOB-003.9
Given I am Paula, guardian of Ana and Beto at "Colegio E2E"
When I open the "Cursos" tab
Then the child switcher has Ana and Beto (no "Todos"), and "Periodo E2E" is the selected period
And the summary shows Ana's period average "4.0", her course count and "aprueba con 3.0"
And the row "Matemáticas 7° E2E" shows its teacher, "4.0", "1 vencida" and "1 pendiente"

@FR-MOB-003.9
When I pick Beto
Then "Matemáticas 7° E2E" shows "2.0" in the below-pass band
And the choice is remembered when I leave Cursos and come back

@FR-MOB-003.13
When I open "Matemáticas 7° E2E" for Ana
Then I see its teacher, Promedio "4.0", Asistencia and Entregas "1/3"
And Tareas lists "Ensayo vencido E2E" Vencida, "Tarea pendiente E2E" Pendiente, "Proyecto E2E" Entregado and "Examen E2E" Presencial
And Notas lists "Taller E2E" with 4.0 and never "Prueba corta E2E" (unpublished)

@BR-MOB-003.7
Given I am Paula
When I ask for the courses of a child who isn't mine
Then the API answers 403
When I ask for a course Ana isn't enrolled in ("Ciencias 8° E2E")
Then the API answers 404 "Curso no encontrado"

@BR-MOB-003.8
When I ask for Ana's courses with a period that isn't of her school year
Then the API answers 404 "Periodo no encontrado"
```

## Layers touched
- [x] Prisma: none. Reads `Course` (+ subject, teacher), `CourseEnrollment`, `Grade` / `StudentGrade`, `AssignmentDate` / `Assignment` / `AssignmentSubmission`, `AttendanceRecord`, `ClassGroupWeeklySchedule`, periods via `loadSchoolPeriods`.
- [x] Nest (`apps/dashboard-backend/src/app/home`):
  - `ParentCoursesService`: linked child (403), the child's school-year periods and the selected one (404), enrolled courses only (404 for the detail), averages with `weightedAverages` / `gradeBand` on the study plan's scale, work statuses with `workStatus`, attendance with `attendanceRate`.
  - `GET v1/home/parent/child/:studentId/courses` and `…/courses/:courseId`, on `ParentHomeController` (`@RequirePermissions(Perm.VIEW_GRADES)`).
  - Entities for the OpenAPI spec; `bun run openapi`.
- [x] `libs/shared/src/lib/parent-courses.ts`: response types and the Spanish labels both clients can use.
- [x] apps/mobile:
  - `family/family-shell.ts`: **Cursos** tab between Inicio and Mensajes.
  - `courses/course-avatar.ts`: the course's color tag and icon (as the web's covers).
  - `courses/courses.ts` (child + period switchers, summary, course rows), `courses/course-detail.ts` (header, figures, Tareas / Notas / Asistencia), routes `courses` and `courses/:studentId/:courseId`.
  - `home/child-switcher.ts`: optional *Todos* button and alert counts, so Cursos reuses it.
  - `libs/shared` `scheduleText` for the course's weekly times (*"Lun, Mié y Vie · 8:40 a. m. · Aula 12"*).
- [x] Tests: Nest unit (`parent-courses.service.spec.ts`: not linked 403, unknown period 404, not-enrolled course 404, published-only averages, statuses and counts), Vitest for the Cursos screen, Playwright `mobile/courses.spec.ts` tagged `@FR-MOB-003.9`, `@FR-MOB-003.13`, `@BR-MOB-003.7`, `@BR-MOB-003.8`.

## Out of scope for this slice
- The design's **Año** option in the period switcher (open question in MOB-003 §10).
- *Escribir* to the teacher, the course channel's link and the assignment's page (MOB-003 §9).
- Horario (MOB-003-S07), the *Pagos* tab (FIN-001) and offline reading (S06).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-family and not-enrolled access refused (test)
- [x] FRD slice table + `capabilities.md` updated
