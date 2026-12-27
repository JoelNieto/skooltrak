# ASM-002 — Period and school-year closure

| | |
|---|---|
| **Status** | Ready (all questions answered except Q11, deferred to the *Boletín* redesign) |
| **Context** | ASM — Assessment (see [capabilities](../capabilities.md#asm-assessment)) |
| **Owner** | — |
| **Last updated** | 2026-12-18 |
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
  - Closing happens in two phases (decided 2026-12-18, Q10).
  - **Phase 1, *Cerrar año*:** promotes everyone who isn't in recovery and moves the school to the next year (FR .11–.13).
  - **Phase 2, *Cerrar recuperación*:** settles the students in recovery once their results arrive (FR .18, .20).
  - A school with no student in recovery is fully closed after phase 1.
- **FR-ASM-002.11**: **Step 1, Resultados:** a preview of every active student's final result per course.
  - It shows each period's average, the final average (the same formula as the grade report: the mean of the period averages) and the status against the study plan's pass mark.
  - Filters: group, *Con materias reprobadas*.
- **FR-ASM-002.12**: **Step 2, Promoción:** each student who is not in recovery (BR .14) gets an outcome: *Promovido*, *Repite*, *Graduado* or *Retirado*. Students in recovery are listed apart as *En recuperación*, with no outcome yet; they keep their group until phase 2.
  - Suggested outcomes (BR .14):
    - *Graduado* when the student's study plan has the highest `level` in its degree and no course is failed;
    - *Promovido* when no course is failed;
    - *Repite* when a degree that allows recovery has more failed courses than the school's maximum;
    - otherwise (a failed course in a degree without recovery, e.g. *Primaria*) *Pendiente*, which the admin must resolve.
  - The admin maps each class group to its next-year group (*"7° A → 8° A"*), and can override the target per student. *Repite* keeps the student's group unless the admin picks another one.
- **FR-ASM-002.13**: **Step 3, Confirmar:** a summary (n promoted, repeating, graduating, withdrawn, in recovery; n group moves) and **Cerrar año**. In one operation it:
  - writes the frozen year record of every active student (BR .10). Students in recovery get a record with the outcome *En recuperación*;
  - moves the students who have an outcome to their next-year groups, writing class-group history with the reason *"Cierre del año {year}"*;
  - sets graduated and withdrawn students to `RETIRED`;
  - sets `School.currentYear` to `year + 1`;
  - leaves the year *Recuperación pendiente* if any student is in recovery, otherwise *Cerrado*.
- **FR-ASM-002.14**: The grade report has a year selector. Closed years are read from the frozen records (BR .11): the same layout, with the course, group, teacher and scale as they were on closing day, and the outcome. This applies to admins, the student's teachers of that year, the student and linked parents.
- **FR-ASM-002.15**: The student profile has *Historial académico*: one row per closed year with the school, group, final average and outcome, opening that year's report.

### Protections
- **FR-ASM-002.16**: Every write that could change a closed period's results is refused (BR .3–.7). The UI hides those actions instead of letting them fail.

### Recovery (*recuperación*, PRAE)
In Panama, MEDUCA's *Programa de Recuperación Académica Estudiantil* (PRAE, also called *reválida* or *rehabilitación*) lets premedia and media students who failed up to three subjects recover them. Students who failed more repeat the year. It runs after the school year ends (January to February, at centres MEDUCA designates), so the results arrive after the last period has closed and before the next year starts. It does not apply to primaria.

- **FR-ASM-002.17**: On the degree form, a school admin sets **"Admite recuperación"** (e.g. on for *Premedia* and *Media*, off for *Primaria*). On the school page → *Periodos*, they set **"Máximo de asignaturas en recuperación"** (default 3).
- **FR-ASM-002.18**: **Recovery results.** On the school page, **Recuperación {year}** lists every student in recovery (BR .14), with one row per failed course showing the final average. It's available from the moment every period of the year is closed, before or after phase 1. For each row the school administration records:
  - *Aprobada*, with the score;
  - *Reprobada*, with the score;
  - or *No se presentó*.

  The page shows *"{n} de {m} resultados registrados"*.
- **FR-ASM-002.19**: On the report card, a course passed in recovery shows its period averages, then the **recovery score as its final grade**, with the label *"Aprobada en recuperación"*. The original final average is kept in the frozen record (BR .16). How the original average and the official *"REH"* mark appear on a redesigned *Boletín* is pending (Q11). Until phase 2, the year's report card of a student in recovery shows *"En recuperación"* in place of the outcome.
- **FR-ASM-002.20**: **Phase 2, *Cerrar recuperación*.** Once phase 1 is done and every recovery row has a result, the admin reviews a suggested outcome for each student in recovery (BR .15), picks their next-year group (the same group mapping as FR .12), and confirms. In one operation this:
  - completes those students' year records with their recovery results and outcome;
  - moves them, writing class-group history with the reason *"Cierre de recuperación {year}"*;
  - marks the year *Cerrado*.

### Corrections
- **FR-ASM-002.21**: **Corregir registro.** On a closed year's report card (any year past phase 1), a holder of `CLOSE_SCHOOL_YEAR` can correct one student's record: a course's final grade, a recovery score, or the outcome. A reason is required (BR .19).
  - The report card shows *"Corregido"* next to the changed value, with the correction's history (who, when, from what to what, why).
  - A corrected outcome doesn't move the student between groups; the admin does that from the student's profile, as today.

## 4. Business rules
- **BR-ASM-002.1**: **State, per school.** A period's state is worked out for one school, in the school's timezone (BR-HOM-001.4):
  - *Cerrado* if the school has a closure row for it;
  - else *En revisión* if today > `endDate` + the school's grace days;
  - else *Abierto*.

  Global periods (`schoolId` null) are shared, so the closure is stored per school, never on `Period`.
- **BR-ASM-002.2**: **Teacher writes.** A caller who is not an admin can write grades of a period only while it's *Abierto*. Otherwise: **409** *"El periodo {nombre} ya no admite cambios. Pide a la administración que lo modifique."*
  - This covers every grade write path: `PUT gradebook/:courseId/cells`, `POST gradebook/:courseId/publish`, and `POST`/`PATCH`/`DELETE` on `grades` and `student-grades`. For `PATCH grades`, a move into a period is checked against both the source and the target period.
  - It is checked in the API. Hiding the UI isn't enough.
- **BR-ASM-002.3**: **Closed means closed.** In a *Cerrado* period nobody writes, admins included: the writes in BR .2, plus habit evaluations and unpublishing. **409** *"El periodo {nombre} está cerrado"*. To correct something, reopen the period (FR .8). A period can be closed only once it has ended (today in the school's timezone > `endDate`), and only in the school's current year: **409** *"El periodo {nombre} aún no ha terminado"*, **400** *"Solo se pueden cerrar periodos del año escolar actual"*.
- **BR-ASM-002.4**: **Attendance.** An attendance session or record dated inside a period follows the same rules as grades: teachers only while *Abierto*, admins while not *Cerrado*. Same messages.
- **BR-ASM-002.5**: **Weights.** A grade bucket with a column in a closed period can't have its weight changed or be deleted: **409** *"Esta ponderación tiene calificaciones en un periodo cerrado"*. This is safe because the average only counts buckets that have a scored cell (`courseAverage`), so other buckets can still change.
- **BR-ASM-002.6**: **Periods.** In a year where the school has a closed period:
  - a closed period's name and dates can't be edited;
  - *Personalizar* and *Restaurar periodos globales* are refused;
  - **409** *"Hay periodos cerrados en {year}"*.
- **BR-ASM-002.7**: **Global periods.** A sysadmin can't delete a global period, or change its dates, while any school has grades or habit evaluations in it or has closed it. **409** *"Este periodo tiene calificaciones registradas"*. This replaces today's cascade delete.
- **BR-ASM-002.8**: **Reopening** needs `CLOSE_PERIODS` and a reason (3–300 characters, **400** otherwise). It isn't possible once phase 1 has run: **409** *"El año {year} ya está cerrado"*.
- **BR-ASM-002.9**: **Phase preconditions.**
  - **Phase 1** runs only when all of these hold:
    - every period of the school's `currentYear` is *Cerrado* (**409** *"Cierra todos los periodos de {year} antes de cerrar el año"*);
    - the school has periods for `year + 1`, global or its own (**409** *"Configura los periodos de {year + 1} antes de cerrar el año"*);
    - no student outside recovery is *Pendiente* (**400** *"Hay {n} estudiantes sin resultado"*).

    Recovery results are not needed. Phase 1 runs once per school and year; running it again gives **409** *"El año {year} ya está cerrado"*.
  - **Phase 2** runs only after phase 1 (**409** *"Cierra el año {year} antes de cerrar la recuperación"*) and when every recovery row has a result (**400** *"Faltan {n} resultados de recuperación"*). It runs once; running it again gives **409** *"La recuperación de {year} ya está cerrada"*.
- **BR-ASM-002.10**: **Frozen by value.** A year record copies everything a report card shows:
  - the student's name and code; the school, degree, study plan and group names;
  - the homeroom teacher's name;
  - the grade metric (minimum, maximum, pass mark);
  - the period names;
  - per course: the course and subject names, the teacher's name, each period's average, the final average and the status;
  - habit values per period, and attendance totals per period;
  - the outcome, and who closed the year and when.

  Records are never deleted by the app. They change in only two ways:
  - phase 2 completes a record that is *En recuperación*, once, with its recovery results and outcome;
  - an audited correction (BR .19) changes one value.

  Deleting a course, group or teacher leaves them intact.
- **BR-ASM-002.11**: **Past years read the record.** For a year past phase 1, the grade report and *Historial académico* read only the frozen record, never live grades. Access follows today's grade-report rules, using the year's group and teachers from the record.
- **BR-ASM-002.12**: **`currentYear` only moves by closing (phase 1).** `PATCH schools` can no longer change `currentYear` once the school has any closed period: **400** *"El año escolar cambia al cerrar el año"*. A new school still sets it at creation.
- **BR-ASM-002.13**: **Tenancy.** Every endpoint is scoped to the caller's organization, and to schools in it. A closure, checklist or year record of another organization's school is **403**.
- **BR-ASM-002.14**: **Who may recover.** A student may recover only when both hold:
  - their study plan's degree has `allowsRecovery`;
  - their number of failed courses (final average below the study plan's pass mark) is between 1 and the school's `maxRecoveryCourses`, inclusive.

  A student over the maximum gets no recovery rows and is suggested *Repite*. In a degree without recovery, any failed course leaves the student *Pendiente*, as before. Students with recovery rows are "in recovery": phase 1 leaves them out of promotion and group moves.
- **BR-ASM-002.15**: **Outcome after recovery** (phase 2).
  - Every recovery *Aprobada*: the suggestion is *Promovido*, or *Graduado* on the degree's highest `level`.
  - Any recovery *Reprobada* or *No se presentó*: the suggestion is *Repite*.

  The admin can override any suggestion, as in FR .12. *Pendiente* is not allowed in phase 2.
- **BR-ASM-002.16**: **Recorded grade.** The recovery score uses the study plan's grade metric scale (**400** *"La nota debe estar entre {min} y {max}"*). *Aprobada* needs a score at or above the pass mark; *Reprobada* needs one below it (**400** otherwise). Both values are saved: the original final average (`finalAverage`) and the recovery score (`recoveryScore`). For a passed recovery, the course's final grade shown on the report card is the recovery score (decided 2026-12-18, Q8). The year's general average uses that shown final grade, so the report card stays consistent.
- **BR-ASM-002.17**: **Who records recovery results.** The school administration records them: only holders of `CLOSE_SCHOOL_YEAR` can record or change recovery results (decided 2026-12-18, Q9). Teachers can't, even for their own courses: **403**. Results can't change after phase 2: **409** *"La recuperación de {year} ya está cerrada"*. After that, use a correction (BR .19).
- **BR-ASM-002.18**: **Students with history aren't deleted** (decided 2026-12-18, Q4).
  - A student with any year record can't be deleted: **409** *"Este estudiante tiene historial académico; retíralo en lugar de eliminarlo"*. The UI offers *Retirar* (`enrollmentStatus = RETIRED`) instead of *Eliminar*.
  - Deleting a user account (`me/account-deletion.service.ts`) keeps not touching academic records.
- **BR-ASM-002.19**: **Corrections** (decided 2026-12-18, Q5). One correction changes one value of one record: a course's final grade, a recovery score or the outcome.
  - It needs `CLOSE_SCHOOL_YEAR` and a reason of 3–300 characters (**400** otherwise).
  - A grade must be on the record's frozen scale: **400** *"La nota debe estar entre {min} y {max}"*.
  - The course's status and the general average are recomputed from the corrected value.
  - Corrections are append-only, and the previous value is kept.
  - A year is never reopened and `currentYear` never moves back.
- **BR-ASM-002.20**: **Grade scale is fixed once a period closes** (decided 2026-12-18, Q6). While a school's `currentYear` has a closed period, these changes are refused with **409** *"No se puede cambiar la escala con periodos cerrados en {year}"*:
  - changing the `gradeMetricId` of its degrees or study plans;
  - a platform admin editing the minimum, maximum, pass mark or excellence mark of a grade metric that any such school uses (`admin-backend` `PATCH grade-metrics`).

  After phase 1, the next year's scale can change again.
- **BR-ASM-002.21**: **Habit evaluations endpoint** (decided 2026-12-18, Q7). `POST /v1/habit-evaluations` requires `MANAGE_GRADES`.
  - The class group's homeroom teacher, or an admin in the group's organization (`GradeAccessService.isAdmin`, which includes `ORG_ADMIN`), passes. Today only role `ADMIN` passes, with no organization check (`habit-evaluations.service.ts:22`).
  - Then the period state rules (BR .2, .3) apply.

## 5. Data
- `School`: new field `gradeGraceDays Int @default(5)` (0–60).
- **New** `SchoolPeriodClosure`: `schoolId`, `periodId`, `closedAt`, `closedById`. Unique on `[schoolId, periodId]`. Delete it to reopen.
- **New** `PeriodClosureEvent`: `schoolId`, `periodId`, `action` (`CLOSE` | `REOPEN`), `reason?`, `byId`, `createdAt`. Append-only; this is the history in FR .8.
- **New** `SchoolYearClosure`: `schoolId`, `year`, `status` (new enum `YearClosureStatus { RECOVERY_PENDING, CLOSED }`), `closedAt`, `closedById` (phase 1), `recoveryClosedAt?`, `recoveryClosedById?` (phase 2), counts. Unique on `[schoolId, year]`.
- `Degree`: new field `allowsRecovery Boolean @default(false)`. `School`: new field `maxRecoveryCourses Int @default(3)` (1–10).
- **New** `RecoveryResult`: `organizationId`, `schoolId`, `year`, `studentId`, `courseId`, `finalAverage` (copied when the row is created), `result` (new enum `RecoveryOutcome { PASSED, FAILED, NOT_TAKEN }`, null until recorded), `score Decimal?`, `recordedById`, `recordedAt`. Unique on `[schoolId, year, studentId, courseId]`.
- **New** `StudentYearRecord`: `organizationId`, `schoolId`, `year`, `studentId` (`onDelete: Restrict`, BR .18), plus the by-value fields of BR .10. `habits` and `attendance` are JSON. `outcome` is a new enum `YearOutcome { PROMOTED, REPEATS, GRADUATED, WITHDRAWN, IN_RECOVERY }`. `IN_RECOVERY` is set only by phase 1, and phase 2 replaces it. Also `nextClassGroupId?`. Unique on `[schoolId, year, studentId]`.
- **New** `StudentCourseResult`: `recordId` (cascade with its record), `courseId?` (`SetNull`), `courseName`, `subjectName`, `teacherName?`, `periodAverages Decimal?[]`, `finalAverage Decimal?`, `status`, `recoveryResult?`, `recoveryScore Decimal?`.
- **New** `StudentYearRecordCorrection`: `recordId`, `courseResultId?`, `field` (`FINAL_GRADE` | `RECOVERY_SCORE` | `OUTCOME`), `previousValue`, `newValue`, `reason`, `byId`, `createdAt`. Append-only.
- `Grade.period`, `HabitEvaluation.period`: the cascade stays in the schema; BR .7 stops it in the service.
- Tenancy: every read and write is filtered by `organizationId` and the school's organization.
- Audit: `PeriodClosureEvent`; `SchoolYearClosure`; `StudentYearRecordCorrection`; class-group history rows written by the wizard; revisions for admin edits during *En revisión* (existing BR-ASM-001.8).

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
| `GET /api/v1/school-years/:schoolId/:year/recovery` | Recovery rows with their results | `CLOSE_SCHOOL_YEAR` | .18 |
| `PUT /api/v1/school-years/:schoolId/:year/recovery` | Record results: `{ rows: [{ studentId, courseId, result, score? }] }` | `CLOSE_SCHOOL_YEAR` | .18, BR .16 .17 |
| `PATCH /api/v1/degrees` (extended) | `allowsRecovery`; BR .20 on `gradeMetricId` | `MANAGE_STUDY_PLANS` (as today) | .17 |
| `PATCH /api/v1/study-plans` (extended) | BR .20 on `gradeMetricId` | `MANAGE_STUDY_PLANS` (as today) | BR .20 |
| `PATCH /api/v1/grade-metrics` (`admin-backend`, extended) | BR .20 | `SYSADMIN` | BR .20 |
| `DELETE /api/v1/students/:id` (extended) | BR .18 | `MANAGE_STUDENTS` (as today) | BR .18 |
| `POST /api/v1/school-years/records/:recordId/corrections` | `{ field, courseResultId?, value, reason }` | `CLOSE_SCHOOL_YEAR` | .21, BR .19 |
| `GET /api/v1/school-years/records/:recordId/corrections` | Correction history | `CLOSE_SCHOOL_YEAR`, or the report card's readers | .21 |
| `POST /api/v1/school-years/:schoolId/:year/recovery/close` | Phase 2: `{ outcomes: [{ studentId, outcome, nextClassGroupId? }] }` for the students in recovery | `CLOSE_SCHOOL_YEAR` | .20, BR .9 .15 |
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
- Running the recovery itself (enrolment, the $7 fee, classes, attendance). It happens at MEDUCA's PRAE centres; Skooltrak only records the result.
- A second recovery attempt.
- Extending the grace deadline for one teacher or course (decided out, Q3), and approval of grade changes.
- Reopening a closed year. Corrections cover mistakes instead (Q5).
- Official transcript PDFs and their certification or signatures. The frozen record is their data source later.
- The *Boletín* redesign: how a recovered course appears there, including the original average and the *"REH"* mark that official credit records (*créditos*) can use (Q11).
- Making courses or class groups year-scoped. The snapshot replaces that need.

## 10. Open questions
- [x] **Q1: Automatic teacher lock.** *Decided 2026-12-17:* teachers are locked out automatically after end date + grace days. Grace days are configurable per school (default 5; 0 = lock on the end date). They don't wait for an admin to close the period.
- [x] **Q2: Recovery step.** *Decided 2026-12-18:* yes, following MEDUCA's PRAE. It applies only to degrees flagged *Admite recuperación* (premedia and media, not primaria), for up to `maxRecoveryCourses` failed courses (default 3). Above that, the student repeats the year. See FR .17–.19 and BR .14–.17.
  - *Sources:* press coverage, not the regulation itself; the meduca.gob.pa documents were outside this session's network. [TVN, PRAE 2025](https://www.tvn-2.com/nacionales/ministerio-de-educacion-establece-fechas-programa-de-recuperacion-academica-estudiantil_1_2218485.html) · [TVN, enrolment ("solo se podrán recuperar hasta 3 materias")](https://www.tvn-2.com/nacionales/recuperacion-academica-inscripciones-recuperar-materias-ministerio-de-educacion-educacion-en-panama_1_2170858.html) · [Telemetro, PRAE 2026](https://www.telemetro.com/nacionales/revalidas-meduca-abre-inscripciones-recuperacion-academica-2026-n6065044) · [La Estrella, PRAE 2025](https://www.laestrella.com.pa/panama/nacional/meduca-oficializa-calendario-y-lineamientos-del-programa-de-recuperacion-academica-estudiantil-2025-ID18289364).
- [x] **Q3: Per-teacher extension.** *Decided 2026-12-18:* not in v1. The admin enters or corrects the grades during *En revisión*, or reopens the period.
- [x] **Q4: Retention on deletion.** *Decided 2026-12-18:* a student with year records can't be deleted, only retired. Account deletion doesn't touch academic records (BR .18). Panama's legal retention period wasn't confirmed; this is the safe default.
- [x] **Q5: Undoing a closed year.** *Decided 2026-12-18:* no reopening. Audited per-record corrections with a reason, by `CLOSE_SCHOOL_YEAR` holders (FR .21, BR .19).
- [x] **Q6: Changing the pass mark mid-year.** *Decided 2026-12-18:* blocked while the current year has a closed period (BR .20).
- [x] **Q7: Habit evaluations endpoint.** *Decided 2026-12-18:* `MANAGE_GRADES`, with the grades admin check scoped to the organization, plus the period check (BR .21, S04).
- [x] **Q8: Final grade after a passed recovery.** *Decided 2026-12-18:* both the original final average and the recovery score are saved. For now the report card shows the recovery score as the course's final grade (BR .16, FR .19). Official credit records can mark the course *"REH"* when needed; that is left for the *Boletín* redesign (Q11).
- [x] **Q9: Who records recovery results.** *Decided 2026-12-18:* the school administration (`CLOSE_SCHOOL_YEAR` holders), never the course teacher (BR .17).
- [x] **Q10: Promoting before recovery ends.** *Decided 2026-12-18:* yes, because recovery doesn't concern them. Year closure has two phases: phase 1 promotes everyone not in recovery and moves the school to the next year; phase 2 settles the students in recovery (FR .10, .13, .20; BR .9).
- [ ] **Q11: *Boletín* redesign (pending, future FRD).** Decide how a recovered course is printed: the recovery score, the original average, and the *"REH"* mark of official credit records. Also whether the general average should use the original average instead of the recovery score. It doesn't block ASM-002: the frozen record already stores everything needed.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [ASM-002-S01](../slices/ASM-002-S01-teacher-grade-lock.md) | Period state and teacher grade lock after the grace days; read-only gradebook | .1 .2 .3, BR .1 .2 | In progress (code and unit tests on `claude/intelligent-ride-6dfjz6`; Playwright not run yet) |
| [ASM-002-S02](../slices/ASM-002-S02-close-and-reopen-periods.md) | Admin closes and reopens a period; grace days setting; `CLOSE_PERIODS` | .4 .5 .7 .8, BR .3 .8 .13 | In progress |
| ASM-002-S03 | Pre-close checklist | .6 | Proposed |
| ASM-002-S04 | Habit evaluations and attendance follow the period state; habit endpoint permission and admin scope | .16, BR .3 .4 .21 | Proposed |
| ASM-002-S05 | Setup protections: buckets, school periods, global periods, `currentYear`, grade scale | .16, BR .5 .6 .7 .12 .20 | Proposed |
| ASM-002-S06 | Year-closure preview: preconditions and results; `CLOSE_SCHOOL_YEAR` | .10 .11, BR .9 | Proposed |
| ASM-002-S07 | Recovery: degree flag, maximum per school, recovery rows and results entered by administration | .17 .18, BR .14 .16 .17 | Proposed |
| ASM-002-S08 | Phase 1, *Cerrar año*: frozen records, promotion of students not in recovery, group moves, `currentYear` rollover; students with history can't be deleted | .12 .13, BR .9 .10 .12 .18 | Proposed |
| ASM-002-S09 | Phase 2, *Cerrar recuperación*: outcomes, record completion and moves for students in recovery | .19 .20, BR .9 .15 | Proposed |
| ASM-002-S10 | Past years: grade report year selector and *Historial académico* from records | .14 .15, BR .11 | Proposed |
| ASM-002-S11 | Deadline notices for teachers and admin home attention | .9 | Proposed |
| ASM-002-S12 | Audited corrections to a closed year's record | .21, BR .19 | Proposed |
