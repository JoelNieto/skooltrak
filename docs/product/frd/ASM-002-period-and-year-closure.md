# ASM-002 — Period and school-year closure

| | |
|---|---|
| **Status** | Draft |
| **Context** | ASM — Assessment (see [capabilities](../capabilities.md#asm-assessment)) |
| **Owner** | — |
| **Last updated** | 2026-12-17 |
| **Related** | [ASM-001](ASM-001-teacher-gradebook.md) (§9 deferred "Locking a period after its end date"; BR .8 revisions) · current code: `apps/dashboard-backend/src/app/periods/`, `gradebook/`, `grades/`, `student-grades/`, `grade-buckets/`, `habit-evaluations/`, `attendance/`, `grade-report/`, `students/students.service.ts` (group change history); `apps/admin-backend/src/app/periods/`; `libs/shared/src/lib/grade-average.ts`; `apps/web-dashboard/src/app/admin/components/school-periods.ts`, `gradebook/` |

## 1. Problem & outcome
Nothing in Skooltrak is ever closed today.

- **Periods have only dates, no status** (`Period`, `prisma/schema.prisma`). The only check on a grade write is "do you teach this course?" (`grades/grade-access.service.ts` `assertCanWriteCourse`). `GradebookService.saveCells` doesn't look at the period's dates or year at all. A teacher can add or change grades in any period, at any time.
- **The school year is just a number.** `School.currentYear` is a plain field on the school form (`schools/dto/update-school.input.ts`). Changing it only changes which periods the gradebook, home pages and grade report show.
- **Nothing is kept per year.** `Course`, `ClassGroup` and `CourseEnrollment` have no year, and the same rows are reused every year (`Course` is unique per school + subject + study plan).
  - Averages are worked out live from the course's current bucket weights and the study plan's grade metric (`courseAverage`, `gradeStatus`).
  - The grade report builds its rows from the student's *current* course enrolments and `currentYear` (`grade-report.service.ts`).
  - So once the year moves on, last year's report can't be opened. Any later change to rosters, weights or the pass mark would also change last year's results.
- **Deletes destroy history.** A sysadmin deleting a global period (`admin-backend` `PeriodsService.remove`) cascades to every school's grades and habit evaluations in it (`Grade.period`, `HabitEvaluation.period`: `onDelete: Cascade`).

When this ships:
- each school's periods go from *Abierto* to *En revisión* to *Cerrado*;
- teachers can't change grades after the grace days;
- an admin closes each period after checking what's missing;
- an admin closes the school year with a wizard that freezes every student's results, records promotion, and moves the school to the next year;
- last year's report cards stay readable, exactly as they were on closing day.

**Success metric:** *proposal:* ≥ 90 % of a school's periods are closed within 14 days of their end date. Every closed year has a frozen record for every active student; 0 frozen results change after closing.

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Teacher | Enter grades, habits and attendance while the period is *Abierto*; see the period's state and the deadline. Read-only after that | `MANAGE_GRADES`, `MANAGE_ATTENDANCE` (unchanged) | Own courses / class groups |
| School admin | Correct grades while a period is *En revisión*; close and reopen periods; run the year-closure wizard | All (admins pass every check) | Organization (per school) |
| Academic coordinator (a custom role) | Close and reopen periods, and close the year, without full admin rights | **New** `Perm.CLOSE_PERIODS`, **new** `Perm.CLOSE_SCHOOL_YEAR` | Organization (per school) |
| Platform admin | Can't delete or redate a global period that holds work | `SYSADMIN` | All organizations |
| Student, parent | Read their own or their children's closed-year report cards | `VIEW_GRADES` | Self / linked children |

New permissions: `CLOSE_PERIODS` ("Close and reopen grading periods") and `CLOSE_SCHOOL_YEAR` ("Close the school year and promote students"). Neither is granted to `TEACHER`, `STUDENT` or `PARENT` in the seed. `ORG_ADMIN` holds every permission.

## 3. Functional requirements

### Period states
- **FR-ASM-002.1**: Each period has a state **per school** (BR .1): *Abierto*, *En revisión* or *Cerrado*.
  - The gradebook period switcher shows it next to the period's name, with a badge.
  - While the period is *Abierto*, the gradebook shows the deadline: *"Puedes calificar hasta el {fecha}"*.
- **FR-ASM-002.2**: In a period that is *En revisión* or *Cerrado*, a teacher's gradebook is read-only.
  - It shows the banner *"Periodo en revisión: solo la administración puede modificar calificaciones"* or *"Periodo cerrado el {fecha}"*.
  - *Guardar borrador*, *Publicar*, *Nueva calificación* and the cell inputs are hidden. *Exportar* and history stay available.
- **FR-ASM-002.3**: An admin can still edit grades in a period that is *En revisión*, from the same gradebook. Changes to published scores keep needing a reason (BR-ASM-001.8).
- **FR-ASM-002.4**: A school admin sets the school's **grace days**: the number of days after a period's end date that teachers can still grade (*"Días para calificar después del cierre del periodo"*, default 5). This is on the school page → *Periodos*.

### Period closure
- **FR-ASM-002.5**: On the school page → *Periodos*, every period of the current year shows its state, the grace deadline and, once closed, who closed it and when.
- **FR-ASM-002.6**: **Cerrar periodo** opens a checklist of what's missing in this school for this period. Each item links to the course or group concerned:
  - draft (unpublished) grade columns per course;
  - students on a course roster without any score in the period;
  - courses with no grade column in the period;
  - class groups with habit metrics not evaluated or not published.

  The admin can close with items outstanding after ticking *"Cerrar de todas formas"*.
- **FR-ASM-002.7**: Closing a period makes it read-only for everyone (BR .3) and records who closed it and when.
- **FR-ASM-002.8**: **Reabrir periodo** asks for a reason (3–300 characters) and puts the period back to *En revisión*. Teachers stay locked out unless the grace deadline is still in the future. Every close and reopen is listed in the period's history.
- **FR-ASM-002.9**: Teachers get an in-app notification when they have draft columns or ungraded students in a period that closes for them within 2 days: *"El periodo {nombre} se cierra el {fecha}: tienes {n} calificaciones sin publicar"*. The admin home lists periods that are *En revisión* and waiting to be closed.

### School-year closure
- **FR-ASM-002.10**: On the school page, **Cerrar año escolar {year}** opens a wizard. It only starts when every period of the year is *Cerrado* and the next year's periods exist (BR .9).
- **FR-ASM-002.11**: **Step 1, Resultados:** a preview of every active student's final result per course.
  - It shows each period's average, the final average (the same formula as the grade report: the mean of the period averages) and the status against the study plan's pass mark.
  - Filters: group, *Con materias reprobadas*.
- **FR-ASM-002.12**: **Step 2, Promoción:** each student gets an outcome: *Promovido*, *Repite*, *Graduado* or *Retirado*.
  - Suggested outcomes:
    - *Graduado* when the student's study plan has the highest `level` in its degree and no course is failed;
    - *Promovido* when no course is failed;
    - otherwise *Pendiente*, which the admin must resolve.
  - The admin maps each class group to its next-year group (*"7° A → 8° A"*), and can override the target per student. *Repite* keeps the student's group unless the admin picks another one.
- **FR-ASM-002.13**: **Step 3, Confirmar:** a summary (n promoted, repeating, graduating, withdrawn; n group moves) and **Cerrar año**. In one operation it:
  - writes the frozen year records (BR .10);
  - moves students to their next-year groups, writing class-group history with the reason *"Cierre del año {year}"*;
  - sets graduated and withdrawn students to `RETIRED`;
  - sets `School.currentYear` to `year + 1`.
- **FR-ASM-002.14**: The grade report has a year selector. Closed years are read from the frozen records (BR .11): the same layout, with the course, group, teacher and scale as they were on closing day, and the outcome. This applies to admins, the student's teachers of that year, the student and linked parents.
- **FR-ASM-002.15**: The student profile has *Historial académico*: one row per closed year with the school, group, final average and outcome, opening that year's report.

### Protections
- **FR-ASM-002.16**: Every write that could change a closed period's results is refused (BR .3–.7). The UI hides those actions instead of letting them fail.

## 4. Business rules
- **BR-ASM-002.1**: **State, per school.** A period's state is worked out for one school, in the school's timezone (BR-HOM-001.4):
  - *Cerrado* if the school has a closure row for it;
  - else *En revisión* if today > `endDate` + the school's grace days;
  - else *Abierto*.

  Global periods (`schoolId` null) are shared, so the closure is stored per school, never on `Period`.
- **BR-ASM-002.2**: **Teacher writes.** A caller who is not an admin can write grades of a period only while it's *Abierto*. Otherwise: **409** *"El periodo {nombre} ya no admite cambios. Pide a la administración que lo modifique."*
  - This covers every grade write path: `PUT gradebook/:courseId/cells`, `POST gradebook/:courseId/publish`, and `POST`/`PATCH`/`DELETE` on `grades` and `student-grades`. For `PATCH grades`, a move into a period is checked against both the source and the target period.
  - It is checked in the API. Hiding the UI isn't enough.
- **BR-ASM-002.3**: **Closed means closed.** In a *Cerrado* period nobody writes, admins included: the writes in BR .2, plus habit evaluations and unpublishing. **409** *"El periodo {nombre} está cerrado"*. To correct something, reopen the period (FR .8).
- **BR-ASM-002.4**: **Attendance.** An attendance session or record dated inside a period follows the same rules as grades: teachers only while *Abierto*, admins while not *Cerrado*. Same messages.
- **BR-ASM-002.5**: **Weights.** A grade bucket with a column in a closed period can't have its weight changed or be deleted: **409** *"Esta ponderación tiene calificaciones en un periodo cerrado"*. This is safe because the average only counts buckets that have a scored cell (`courseAverage`), so other buckets can still change.
- **BR-ASM-002.6**: **Periods.** In a year where the school has a closed period:
  - a closed period's name and dates can't be edited;
  - *Personalizar* and *Restaurar periodos globales* are refused;
  - **409** *"Hay periodos cerrados en {year}"*.
- **BR-ASM-002.7**: **Global periods.** A sysadmin can't delete a global period, or change its dates, while any school has grades or habit evaluations in it or has closed it. **409** *"Este periodo tiene calificaciones registradas"*. This replaces today's cascade delete.
- **BR-ASM-002.8**: **Reopening** needs `CLOSE_PERIODS` and a reason (3–300 characters, **400** otherwise). It isn't possible once the year is closed: **409** *"El año {year} ya está cerrado"*.
- **BR-ASM-002.9**: **Year preconditions.** The year can be closed only when:
  - every period of the school's `currentYear` is *Cerrado* (**409** *"Cierra todos los periodos de {year} antes de cerrar el año"*);
  - the school has periods for `year + 1`, global or its own (**409** *"Configura los periodos de {year + 1} antes de cerrar el año"*);
  - no student is *Pendiente* (**400** *"Hay {n} estudiantes sin resultado"*).

  A year is closed once per school. Closing it again gives **409** *"El año {year} ya está cerrado"*.
- **BR-ASM-002.10**: **Frozen by value.** A year record copies everything a report card shows:
  - the student's name and code; the school, degree, study plan and group names;
  - the homeroom teacher's name;
  - the grade metric (minimum, maximum, pass mark);
  - the period names;
  - per course: the course and subject names, the teacher's name, each period's average, the final average and the status;
  - habit values per period, and attendance totals per period;
  - the outcome, and who closed the year and when.

  Records are never edited or deleted by the app. Deleting a course, group or teacher leaves them intact.
- **BR-ASM-002.11**: **Past years read the record.** For a closed year, the grade report and *Historial académico* read only the frozen record, never live grades. Access follows today's grade-report rules, using the year's group and teachers from the record.
- **BR-ASM-002.12**: **`currentYear` only moves by closing.** `PATCH schools` can no longer change `currentYear` once the school has any closed period: **400** *"El año escolar cambia al cerrar el año"*. A new school still sets it at creation.
- **BR-ASM-002.13**: **Tenancy.** Every endpoint is scoped to the caller's organization, and to schools in it. A closure, checklist or year record of another organization's school is **403**.

## 5. Data
- `School`: new field `gradeGraceDays Int @default(5)` (0–60).
- **New** `SchoolPeriodClosure`: `schoolId`, `periodId`, `closedAt`, `closedById`. Unique on `[schoolId, periodId]`. Delete it to reopen.
- **New** `PeriodClosureEvent`: `schoolId`, `periodId`, `action` (`CLOSE` | `REOPEN`), `reason?`, `byId`, `createdAt`. Append-only; this is the history in FR .8.
- **New** `SchoolYearClosure`: `schoolId`, `year`, `closedAt`, `closedById`, counts. Unique on `[schoolId, year]`.
- **New** `StudentYearRecord`: `organizationId`, `schoolId`, `year`, `studentId` (nullable, `SetNull`), plus the by-value fields of BR .10. `habits` and `attendance` are JSON. `outcome` is a new enum `YearOutcome { PROMOTED, REPEATS, GRADUATED, WITHDRAWN }`. Also `nextClassGroupId?`. Unique on `[schoolId, year, studentId]`.
- **New** `StudentCourseResult`: `recordId` (cascade with its record), `courseId?` (`SetNull`), `courseName`, `subjectName`, `teacherName?`, `periodAverages Decimal?[]`, `finalAverage Decimal?`, `status`.
- `Grade.period`, `HabitEvaluation.period`: the cascade stays in the schema; BR .7 stops it in the service.
- Tenancy: every read and write is filtered by `organizationId` and the school's organization.
- Audit: `PeriodClosureEvent`; `SchoolYearClosure`; class-group history rows written by the wizard; revisions for admin edits during *En revisión* (existing BR-ASM-001.8).

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/periods/schools/:schoolId` (extended) | Adds per period: `state`, `gradeDeadline`, `closedAt`, `closedBy` | `VIEW_PERIODS` | .1 .5 |
| `GET /api/v1/gradebook/:courseId` (extended) | Adds the selected period's `state`, `gradeDeadline` and `canEdit` | `MANAGE_GRADES` | .1 .2 .3 |
| `PATCH /api/v1/schools` (extended) | `gradeGraceDays`; BR .12 on `currentYear` | `MANAGE_SCHOOLS` | .4 |
| `GET /api/v1/periods/schools/:schoolId/:periodId/checklist` | The FR .6 items with counts and links | `CLOSE_PERIODS` | .6 |
| `POST /api/v1/periods/schools/:schoolId/:periodId/close` | Close (`{ force?: boolean }`) | `CLOSE_PERIODS` | .7 |
| `POST /api/v1/periods/schools/:schoolId/:periodId/reopen` | Reopen (`{ reason }`) | `CLOSE_PERIODS` | .8 |
| `GET /api/v1/periods/schools/:schoolId/:periodId/history` | Close and reopen events | `CLOSE_PERIODS` | .8 |
| `GET /api/v1/school-years/:schoolId/:year/preview` | Preconditions, results and suggested outcomes | `CLOSE_SCHOOL_YEAR` | .10 .11 .12 |
| `POST /api/v1/school-years/:schoolId/:year/close` | `{ outcomes: [{ studentId, outcome, nextClassGroupId? }] }` | `CLOSE_SCHOOL_YEAR` | .13 |
| `GET /api/v1/grade-report?studentId=&periodId=&year=` (extended) | A closed year is read from its record | `VIEW_GRADES` + today's scoping | .14 |
| `GET /api/v1/students/:id/academic-history` | One row per closed year | `VIEW_GRADES` + today's scoping | .15 |

Events and side effects:
- the daily cron sends the teacher deadline notice (FR .9), next to `unpublished-grades-reminder.service.ts`;
- admin home attention items (HOM-001);
- no emails.

## 7. UX
- **Entry points:**
  - the gradebook period switcher and banner (`gradebook/gradebook-page.ts`);
  - school page → *Periodos* (`admin/components/school-periods.ts`): state badges, *Cerrar periodo*, *Reabrir*, *Historial*, grace days;
  - school page → *Cerrar año escolar* (a new wizard route under `/schools/:schoolId`);
  - the grade report year selector (`students/grade-report.ts`);
  - the student profile → *Historial académico*.
- **States:**
  - empty: *"No hay estudiantes activos en {year}"*;
  - loading: skeletons;
  - error: toast with the API message;
  - no permission: the buttons are hidden;
  - success: toasts *"Periodo cerrado"*, *"Año {year} cerrado: {n} estudiantes promovidos"*.
- **Badge tones:** *Abierto* success, *En revisión* warning, *Cerrado* neutral. Use `libs/ui` badge, banner, stepper/wizard, table and dialog components only.

## 8. Non-functional
- **Performance:** closing the year writes one record per active student, with a row per course, in one transaction per school. It must finish in under 30 s for 2,000 students. If it gets close to that, run it as a job with progress.
- **Correctness:**
  - The state check is one shared helper used by every write path (BR .2–.4), with a unit test per path.
  - Today's date comes from the school's timezone.
  - Frozen averages are computed with `courseAverage` / `gradeStatus` from `libs/shared`, so they match what the grade report showed.
- **Privacy:** year records are minors' academic records; access is the same as the grade report. Deleting a student and record retention: Q4.
- **i18n:** the UI is in Spanish. **Mobile:** read-only states only; the closure screens are web-only.

## 9. Out of scope
- Recovery exams (*rehabilitación*/*recuperación*) between closing the last period and closing the year: Q2.
- Extending the grace deadline for one teacher or course (Q3), and approval of grade changes.
- Reopening a closed year (Q5).
- Official transcript PDFs and their certification or signatures. The frozen record is their data source later.
- Making courses or class groups year-scoped. The snapshot replaces that need.

## 10. Open questions
- [ ] **Q1: Automatic teacher lock.** Should teachers be locked out automatically after end date + grace days (this draft), or only when an admin closes the period? *Proposal:* automatic, with grace days configurable per school (0 = lock on the end date).
- [ ] **Q2: Recovery step.** Does the year end need a recovery step for failed courses before results are frozen, and how does a recovery score combine with the final average? Blocks S07's outcome rules.
- [ ] **Q3: Per-teacher extension.** Should an admin be able to give one teacher or course extra days in a period that is *En revisión*? *Proposal:* not in v1. Reopening and admin edits cover it.
- [ ] **Q4: Retention on deletion.** When a student is deleted (e.g. an account deletion request), is their year record anonymised (`studentId` null, name kept) or deleted? Is there a legal retention period for academic records in Panama?
- [ ] **Q5: Undoing a closed year.** *Proposal:* no reopen in v1; a platform admin fixes mistakes by hand. Alternatively, an audited per-record correction with a reason.
- [ ] **Q6: Changing the pass mark mid-year.** Should changing a study plan's or degree's grade metric be blocked while the year has a closed period? Today it would change the statuses shown for closed periods until the year is frozen.
- [ ] **Q7: Habit evaluations endpoint.** `POST /v1/habit-evaluations` has no `@RequirePermissions` (`habit-evaluations.controller.ts:14`). S04 adds `MANAGE_GRADES` together with the period check. Confirm that's the right key.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [ASM-002-S01](../slices/ASM-002-S01-teacher-grade-lock.md) | Period state and teacher grade lock after the grace days; read-only gradebook | .1 .2 .3, BR .1 .2 | Proposed |
| ASM-002-S02 | Admin closes and reopens a period; grace days setting; `CLOSE_PERIODS` | .4 .5 .7 .8, BR .3 .8 .13 | Proposed |
| ASM-002-S03 | Pre-close checklist | .6 | Proposed |
| ASM-002-S04 | Habit evaluations and attendance follow the period state | .16, BR .3 .4 | Proposed |
| ASM-002-S05 | Setup protections: buckets, school periods, global periods, `currentYear` | .16, BR .5 .6 .7 .12 | Proposed |
| ASM-002-S06 | Year-closure preview: preconditions and results; `CLOSE_SCHOOL_YEAR` | .10 .11, BR .9 | Proposed |
| ASM-002-S07 | Promotion and closing: frozen records, group moves, `currentYear` rollover | .12 .13, BR .9 .10 | Proposed (blocked by Q2) |
| ASM-002-S08 | Past years: grade report year selector and *Historial académico* from records | .14 .15, BR .11 | Proposed |
| ASM-002-S09 | Deadline notices for teachers and admin home attention | .9 | Proposed |
