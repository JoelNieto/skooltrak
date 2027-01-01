# HOM-001 — Persona home dashboards

| | |
|---|---|
| **Status** | Draft |
| **Context** | HOM — Home dashboards (see [capabilities](../capabilities.md#hom-home-dashboards)) |
| **Owner** | — |
| **Last updated** | 2026-12-06 |
| **Related** | Approved designs: [Persona Home Dashboards canvas](https://claude.ai/artifact/1i9feViJJ3sijUXSczA3h3) (approved 2026-11-14) · current homes `apps/web-dashboard/src/app/home.ts`, `teacher-home.ts`, `student-home.ts`, `parent-home.ts` · Admin redesign *La jornada*: [Home dashboards audit — Admin canvas](https://claude.ai/artifact/8kHSCk1iyGNMkeihPZmT7L) (2026-12-06; FR .31–.36; teacher *Tu día*, FR .37–.42) · [COM-002](COM-002-broadcasts.md) FR .6 (recent broadcasts widget) · `.kilo/plans/1783889752522-parent-home-page.md` |

## 1. Problem & outcome
Every role lands on `/home`, but today's four homes show mostly counts and lists that don't lead to action. For example, the admin home lists the latest students and teachers created, and the teacher home shows **school-wide** course and student counts (`teacher-home.ts:583-604`) instead of the teacher's own. The student home lists **every** assignment in the school, because `GET /v1/assignments/by-school` has no group filter (`assignments.service.ts:43`).

After this ships, each persona's home answers one question:

- **School admin:** "What needs me today?"
- **Teacher:** "What's my day, and what's pending?"
- **Student:** "What's due, and where do I go?"
- **Parent:** "Is my child OK?"

Every number is scoped to what that person is responsible for. Pass and excellence marks come from the grade metric of each student's study plan. Areas reserved for charts are placeholders, to be built later.

**Success metric:** <to define — proposals: (a) teachers: share of scheduled classes with attendance recorded on the same day rises from today's baseline; (b) parents: median time from an unexcused-absence record to the first parent view of it; (c) home → action click-through ≥ 30 % of sessions>

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| School admin | See the school home: attention items, KPIs, attendance, academics, finance, communication, store | **New** `Perm.VIEW_SCHOOL_DASHBOARD` (Q1, seeded in S08). Finance section also needs `VIEW_FINANCIALS`; store section needs `VIEW_STORE` | Organization → selected school (`currentSchoolId`) |
| Teacher | See their day, pending work, their courses' assignments, students needing attention, unanswered family messages | `VIEW_COURSES` **and** a `Teacher` record in the org (BR .7) | Own courses + class groups related to them (same relation as BR-COM-002.7) |
| Student | See today's classes, upcoming work and quizzes, grades, attendance, habits, unread messages | `VIEW_GRADES` **and** a `Student` record linked to the user (BR .8) | Self |
| Parent | Switch between linked children; per child see alerts, KPIs, work, grades, attendance, account and teacher messages | `VIEW_GRADES` **and** the child is linked to them (BR .9). Account section needs `VIEW_FINANCIALS` | Linked children, possibly across schools |

## 3. Functional requirements

### Common
- **FR-HOM-001.1**: Every persona's home opens with a greeting using their first name, today's date in the school's timezone, and the current period name (BR .3, .4).
- **FR-HOM-001.2**: Any grade shown as passing, failing or excellent is judged against the grade metric of the student's study plan: `minimumApproval`, `minimumExcellence`, and `maximum` as the scale (BR .1).
- **FR-HOM-001.3**: Each section loads independently. While loading it shows a skeleton. If its request fails, it shows an inline error with *"Reintentar"* and the other sections still render.
- **FR-HOM-001.4**: Areas reserved for future charts show a placeholder with the chart's name and *"Gráfico por desarrollar"*. They never show invented data.
- **FR-HOM-001.5**: When an end-of-period date is ≤ 14 days away, admins and teachers see a banner: *"Cierre del {period} en N días"*, with their incomplete-grades count and a link to resolve it.

### Teacher
- **FR-HOM-001.6**: A teacher sees **"Mi día"**: today's schedule slots for their courses, in time order, including recess. Each slot shows its state: done, now, later, or missed (attendance not taken after the start time). It also shows the recorded attendance (`29/31`) or a *"Tomar asistencia"* action. Remote slots show *"Abrir enlace"* (BR .15).
- **FR-HOM-001.7**: A teacher sees KPIs scoped to their own courses: submissions received for review (Q4), attendance rate of their groups this week with the lowest group named, average of their courses this period, and unanswered family messages.
- **FR-HOM-001.8**: A teacher sees **"Pendientes"**, a list that hides zero-count rows:
  - submissions to review;
  - grade cells with no score in their courses this period;
  - grades not yet published;
  - habit evaluations saved but not published;
  - unanswered family messages;
  - quizzes with written answers to grade, and quizzes with no schedule (ACA-004-S08).
- **FR-HOM-001.9**: A teacher sees this week's assignments for their courses (Monday–Sunday). Each row shows its type and due date and, where `requireSubmission` is set, a submission progress bar (`18/27 entregaron`).
- **FR-HOM-001.10**: A teacher sees up to 5 students in their groups who need attention, each with reason chips (BR .11).
- **FR-HOM-001.11**: A teacher sees the latest unanswered family threads, with sender, time and preview (BR .13).

### Student
- **FR-HOM-001.12**: A student sees the current class ("Ahora", ending at …) and the next class, with teacher and room or remote link, plus a strip of today's classes.
- **FR-HOM-001.13**: A student sees KPIs:
  - period average, with the change from the previous period;
  - attendance rate this period, with absence and late counts;
  - work pending, including how many are due tomorrow;
  - unread messages.
- **FR-HOM-001.14**: A student sees work due in the next 14 days and work overdue in the last 7 days, for **their class group only**. Each item has a type chip, a due date and a status (*Pendiente · Entregado · Vencida · Presencial*). A hand-in action appears where submission is required (BR .12).
- **FR-HOM-001.15**: A student sees quizzes open now (with closing time and *"Comenzar"*) and quizzes opening within 7 days (ACA-004-S08).
- **FR-HOM-001.16**: A student sees their average per course this period, coloured by band (excellent / passing / below the pass mark) with a legend taken from their study plan's metric. Below it are the 3 most recent published grades.
- **FR-HOM-001.17**: A student sees a habits summary for the current period: how many marks are *S*, and which habits are marked *R* or *X*. Only published evaluations count.

### Parent
- **FR-HOM-001.18**: A parent sees one switcher button per linked child (name, group, alert count). Choosing one reloads every child section. The choice persists through `ParentContext` and defaults per BR .9.
- **FR-HOM-001.19**: For the selected child, a parent sees **"Requiere tu atención"** alerts:
  - unexcused absence in the last 7 days;
  - overdue work;
  - a course average below the pass mark;
  - a charge overdue or due within 7 days;
  - 3 or more late arrivals this week.

  Each alert has an action link. With no alerts the section reads *"Todo al día"*.
- **FR-HOM-001.20**: For the selected child, a parent sees the same KPIs as FR .13, with *"Saldo"* replacing *"Mensajes"*. Saldo needs `VIEW_FINANCIALS`.
- **FR-HOM-001.21**: For the selected child, a parent sees upcoming work (as in FR .14, read-only) and the 4 most recent published grades.
- **FR-HOM-001.22**: For the selected child, a parent sees an account summary: status chip, next charge with due date, last payment, and a link to `/parent/finances`.
- **FR-HOM-001.23**: For the selected child, a parent sees the latest messages from that child's teachers (`STUDENT_GUARDIANS` threads).

### School admin
- **FR-HOM-001.24**: An admin sees **"Requiere tu atención"** tiles, each linking to the page that resolves it. Zero-count tiles are hidden, and *"Todo al día"* shows when all are zero. Tiles:
  - pending join requests;
  - broadcasts pending approval;
  - classes with no attendance today;
  - overdue charges (count, amount, families);
  - import jobs with errors;
  - study plans with no grade metric.
- **FR-HOM-001.25**: An admin sees KPIs for the selected school:
  - active students, with candidates;
  - attendance today, against last week;
  - collection this month, as % and amounts;
  - % of students passing every course this period.
- **FR-HOM-001.26**: An admin sees the 6 class groups with the lowest attendance this week, plus groups with classes today but no attendance recorded.
- **FR-HOM-001.27**: An admin sees up to 5 students in follow-up (BR .11) with group, reason chips and period average, plus a link to the full list.
- **FR-HOM-001.28**: An admin sees this month's finance: collected, pending, overdue, and the next due dates with amounts.
- **FR-HOM-001.29**: An admin sees the latest 3 broadcasts with urgency and read rate (`READ` deliveries ÷ all deliveries), plus the count of `FAILED` and `BOUNCED` deliveries.
- **FR-HOM-001.30**: An admin with `VIEW_STORE` sees store orders waiting to be prepared (`PENDING`, `CONFIRMED`, `PROCESSING`), with count and total.

#### Admin redesign: *La jornada* (2026-12-06)
The audit found the admin's first screen led with a setup card and showed the day's work as equal-weight tiles below it. These FRs replace the layout of FR .5 (for admins), .24 and .25; the data behind them is unchanged.
- **FR-HOM-001.31**: An admin sees **"Para hoy"**, one list of what needs them, ranked by urgency (BR .18). Each row says what and how many in one sentence (*"4 clases sin asistencia"*), a detail line with amounts and how long it has waited (BR .19), a short tag (*"Desde 9:40"*, *"Hace 4 días"*) and one action named by its verb (*"Revisar"*, *"Ver cuentas"*) that opens the page that resolves it. The period close (FR .5) is its first row while ≤ 14 days away, with a meter of courses with complete grades. Rows that can wait (failed imports, plans without a grade scale) sit under *"Cuando tengas un momento"*. Zero-count rows are hidden.
- **FR-HOM-001.32**: When "Para hoy" has no rows, it shows *"Todo al día"* with what comes next (the next period close and its date).
- **FR-HOM-001.33**: Until the school's setup is complete (BR .22), the first row of "Para hoy" is *"Termina de configurar {school}"* with *"N de 6 pasos"*, the missing steps named and a *"Continuar"* action. It replaces the welcome banner, which no longer shows.
- **FR-HOM-001.34**: An admin sees **"La escuela en números"**: the FR .25 figures as plain numbers, each with one comparison line (BR .20), without icons. The section has its own skeleton and an inline error with *"Reintentar"* (FR .3).
- **FR-HOM-001.35**: An admin sees **"La jornada de hoy"**: a track of today's timetable blocks for the school, from the first start to the last end, with breaks shown as gaps and a marker at the current time (BR .21). Each block that has started shows *"N sin tomar"* when classes in it have no attendance (BR .15). Under the track: classes with attendance *"X de Y"*, absences and lateness today, and the block in progress with its end time. With no classes today it says *"Hoy no hay clases"*.
- **FR-HOM-001.36**: The admin home's header has the greeting, date and period (FR .1) and a *"Buscar o ir a…"* entry that opens ⌘K. *"Nuevo canal"*, *"Acciones rápidas"*, the welcome banner and the legacy *"Últimos estudiantes"* / *"Docentes recientes"* cards are removed. *"Lo último en canales"* stays, beside the numbers.

#### Teacher redesign: *Tu día* (2026-12-06)
The audit found the teacher's day pushed down by four figure cards that repeat "Pendientes", one message shown in three places, and a missed class that looks like a later one. These FRs replace the layout of FR .5 (for teachers), .6, .7, .8 and .11; FR .9 and .10 stay, restyled.
- **FR-HOM-001.37**: A teacher sees **"Tu día"** first: the class they are in now, or else their next class today, in large type with block, time, room and number of students (BR .25). While a class is in progress and has no attendance, its *"Tomar asistencia"* is the page's one primary action; once taken it shows *"Asistencia tomada, X de Y"*. *"Abrir la clase"* opens the course. Beside it, *"Después"* lists the teacher's remaining classes today, ending with *"Terminas por hoy"*. With no class left today, or none at all, it names the next class and its day.
- **FR-HOM-001.38**: Under it, the day track (`ui-day-track`, FR .35) shows the school's blocks for today (BR .21) with the teacher's own classes filled by state (attendance taken, *"Sin tomar"*, in progress, later) and the teacher's free blocks as the bare rail, plus the marker at the current time. A summary line says how many classes today, how many given and how many without attendance.
- **FR-HOM-001.39**: A teacher sees **"Para hoy"**, the same list as the admin's (FR .31), ranked per BR .23: each class today that started without attendance (*"Desde HH:MM"*), the period close with a meter of their courses with complete grades and the course still missing grades, submissions to review (count, assignment, age of the oldest), unanswered family messages (count, who wrote, age of the oldest), and grades not published. Zero rows are hidden; with none it shows *"Todo al día"*.
- **FR-HOM-001.40**: A teacher sees **"Tus grupos en números"**: attendance of their groups this week with the lowest group named, the average of their courses with students below the pass mark, and on-time submissions this week (BR .24), as plain figures without icons.
- **FR-HOM-001.41**: *"Necesitan atención"* (FR .10) moves beside "Para hoy", with reasons as neutral pills and *"Ver los N"* when there are more.
- **FR-HOM-001.42**: The teacher home's header matches the admin's (FR .36): greeting, date and period, *"Buscar o ir a…"*. Removed: the header's *"Tomar asistencia"* button (it lives in "Tu día"), the four figure cards, the period banner, the *"Pendientes"* card, the *"Mensajes de acudientes"* section, *"Notas bajo la nota mínima en tu grupo"*, the grade-distribution placeholder and *"Lo último en canales"*. *"Esta semana"* (FR .9) stays below "Para hoy".

## 4. Business rules
- **BR-HOM-001.1**: **Grade thresholds.** Use the grade metric of `Student.classGroup.studyPlan`, or for course figures of `Course.studyPlan`: the plan's own `gradeMetric`, else its degree's (study plans inherit it from their degree; `study-plans/plan-settings.ts`). A grade is below the pass mark when `score < minimumApproval`. It is excellent when `score ≥ minimumExcellence`. If neither the plan nor its degree has a grade metric, the API returns `null` for every threshold-dependent value. The UI then shows "—" with the hint *"Escala de notas no configurada"*, and the admin attention tile counts the plan (FR .24). No threshold is ever hard-coded.
- **BR-HOM-001.2**: **Published only.** Student, parent and admin figures use only `Grade.published = true`, the same as `grades.service.ts:82`. Teachers also see their own unpublished grades, but only as a pending item (FR .8).
- **BR-HOM-001.3**: **Current period.** The current period is the `Period` with `year = school.currentYear` and `startDate ≤ today ≤ endDate`. If none matches, use the most recent period that has ended. If there is none, period-based sections show *"No hay un periodo activo"*. The previous period is the one ending immediately before the current one.
- **BR-HOM-001.4**: **Time.** "Today", "now", "this week" (Monday–Sunday) and "this month" are evaluated in `School.timezone` (Q2). Schedule times (`HH:mm`) are read in that timezone.
- **BR-HOM-001.5**: **Attendance rate** = (`PRESENT` + `LATE`) ÷ (all records − `EXCUSED` − `SICK_LEAVE`) over the window (Q3). With no records in the window, the rate is `null` and the UI shows "—".
- **BR-HOM-001.6**: **Unexcused absence** means a record with status `ABSENT`.
- **BR-HOM-001.7**: **Teacher scope.**
  - Courses: `Course.teacherId = teacher.id`.
  - Groups: class groups whose study plan contains one of those courses (same as BR-COM-002.7).
  - Homeroom alone grants nothing.
  - Teacher endpoints resolve `teacher.findFirst({ userId, organizationId })`. If there is no teacher record they return `403 No teacher profile in this organization`.
- **BR-HOM-001.8**: **Student scope.** Student endpoints resolve `Student` by `userId` within the caller's organization, and return `403` if there is none. They take no `studentId` parameter. A student without a class group sees *"Aún no tienes grupo asignado"* in schedule and work sections.
- **BR-HOM-001.9**: **Parent scope.**
  - `studentId` must be among the caller's linked students (`/v1/parents/me`). Otherwise the API returns `403 No puedes ver la información de este estudiante`, and no data about that student is returned.
  - The default child is the one with the most alerts; ties go to the first alphabetically.
  - Each child's data comes from that child's school and organization.
- **BR-HOM-001.10**: **Admin scope.** `schoolId` must belong to the caller's organization (`403` otherwise). Every query filters by `organizationId` and `schoolId`.
- **BR-HOM-001.11**: **Needs attention / follow-up.**
  - **School admin** view: a student qualifies with ≥ 3 `ABSENT` records in the current week, or with 2 or more courses whose period average is below the pass mark (BR .1).
  - **Teacher** view: only the teacher's courses and related groups count, and one course below the pass mark is enough. A student also qualifies with ≥ 3 `ABSENT` or ≥ 3 `LATE` records this week in the teacher's classes, or with an average that dropped ≥ 0.5 from the previous period. *(Clarified 2026-11-15 in S03: requiring two of the teacher's own courses would hide most struggling students.)*
  - Averages are weighted by grade bucket over published scores (as in `grades.service.ts`). A student with no scored grade has no average.
  - All thresholds are fixed constants in v1 (Q5).
- **BR-HOM-001.12**: **Work status.** Due dates come from `AssignmentDate` for the student's class group, not `Assignment.date`.
  - *Vencida*: the date has passed, `requireSubmission` is true, and there is no `AssignmentSubmission`.
  - *Entregado*: a submission exists.
  - *Presencial*: `requireSubmission` is false.
  - *Pendiente*: anything else.
- **BR-HOM-001.13**: **Unanswered thread.** A non-broadcast thread where the teacher is a participant and the last message was sent by a parent. It is highlighted when older than 48 h.
- **BR-HOM-001.14**: **Finance.**
  - Month figures use charges with `dueDate` in the current month.
  - *Collected* = sum of their payments.
  - *Overdue* = charges not `PAID` with `dueDate < today`, amount = `charge.amount − Σ payments`.
  - *Families* = distinct students' parent sets.
  - Amounts are formatted with `school.currencyCode`.
- **BR-HOM-001.15**: **Missed attendance.** A schedule slot for today that is not recess, whose start time has passed, and has no `AttendanceSession` for (`courseId`, `classGroupId`, `date = today`).
- **BR-HOM-001.16**: **Permission-gated sections are omitted.** If a section needs a permission the caller lacks, the API doesn't return it and the UI doesn't draw it. It is not shown as empty.
- **BR-HOM-001.18**: **"Para hoy" order.** Period close (≤ 14 days) → classes without attendance → overdue charges → join requests → unassigned or unanswered inbox questions → broadcasts pending approval. *"Cuando tengas un momento"*: import jobs with errors (30 days), study plans with no grade metric. Rows keep this order whatever their counts.
- **BR-HOM-001.19**: **Waiting since.** Join requests: the oldest request's `createdAt`, as *"Hace N días"* (or *"Hoy"*). Classes without attendance: the earliest start time among them, *"Desde HH:MM"* (school timezone). Overdue charges: amount in `currencyCode` and number of families.
- **BR-HOM-001.20**: **Number comparisons.** Active students: candidates waiting to enrol. Attendance today: last week's rate. Collection: collected of billed, in `currencyCode`. Passing every course: students below the pass mark in at least one. A figure with no data shows *"—"* and says why (*"Aún sin registros hoy"*, *"Sin cargos este mes"*).
- **BR-HOM-001.21**: **Today's blocks.** Today's non-recess and recess `ClassGroupWeeklySchedule` rows of the school's active class groups, on today's weekday in the school timezone, grouped by identical start time into blocks (a block spans its earliest start to its latest end); recess rows form breaks. A block has *started* once its start time has passed; it is *in progress* until its end.
- **BR-HOM-001.22**: **Setup complete.** Six steps: at least one degree, study plan, class group and course in the school, at least one teacher besides the admin, and at least one active student. The setup row shows while any is missing.
- **BR-HOM-001.23**: **Teacher "Para hoy" order.** Classes today that started without attendance (earliest first) → period close (≤ 14 days) → submissions to review → unanswered family messages (BR .13) → unpublished grades. The quiz rows of FR .8 come last (ACA-004-S08); the habit row joins when Q11 is resolved.
- **BR-HOM-001.24**: **On-time submissions this week.** For the teacher's assignments with `requireSubmission` due between Monday 00:00 and now (school timezone): on-time submissions (`submittedAt ≤ dueDate`) ÷ expected submissions (active students in each assignment's groups). With nothing due yet it shows *"—"* and *"Nada vencido esta semana"*.
- **BR-HOM-001.25**: **"Tu día" state.** *In class*: one of the teacher's non-recess slots today has started and not ended. *Between classes*: none in progress but one starts later today. *Done*: all of today's slots have ended. *No classes*: none today. For *done* and *no classes*, the next class is the first slot on the next day that has one, within 7 days.
- **BR-HOM-001.17**: **Submission review state.** "To review" means `AssignmentSubmission.reviewedAt IS NULL`. Only the teacher of the assignment's course, or an org admin, can mark a submission reviewed or unmark it (`MANAGE_ASSIGNMENTS`; otherwise `403`). A re-submission creates a new row, so it is "to review" again. See [S02](../slices/HOM-001-S02-teacher-pending-week.md).

## 5. Data
- Read-only over existing models: `Period`, `ClassGroupWeeklySchedule`, `AttendanceSession` / `AttendanceRecord`, `Course`, `ClassGroup`, `StudyPlan` → `GradeMetric`, `Grade` / `StudentGrade` / `GradeBucket`, `HabitEvaluation` / `StudentHabitEvaluation`, `Assignment` / `AssignmentDate` / `AssignmentSubmission`, `Quiz` / `QuizSchedule` / `QuizSubmission`, `CommunicationThread` / `CommunicationMessage` / `ThreadParticipant` / `MessageDelivery`, `Charge` / `Payment`, `JoinRequest`, `ImportJob`, `StoreOrder`, `Student`, `Parent`, `Teacher`.
- **Schema changes:** `School.timezone String @default("America/Panama")` (Q2, in S01) and `AssignmentSubmission.reviewedAt DateTime?` (Q4, in S02).
- **New permission:** `Perm.VIEW_SCHOOL_DASHBOARD` (Q1, in S08).
- Tenancy: every query filters by the caller's `organizationId`, plus `schoolId` / ownership per BR .7–.10.
- Audit: none (read-only).

## 6. API surface
New Nest module `apps/dashboard-backend/src/app/home/`. It holds one endpoint per home section, so sections load independently (FR .3). Each section is a read model computed with aggregate queries, with no N+1.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/home/teacher/today?schoolId=` | Mi día | `VIEW_COURSES` + teacher record | .1 .6 |
| `GET /api/v1/home/teacher/summary?schoolId=` | KPIs + Pendientes + period banner | `VIEW_COURSES` + teacher record | .5 .7 .8 |
| `GET /api/v1/home/teacher/week?schoolId=` | This week's assignments + progress | `VIEW_COURSES` + teacher record | .9 |
| `GET /api/v1/home/teacher/attention?schoolId=` | Students needing attention + unanswered threads | `VIEW_COURSES` + teacher record | .10 .11 |
| `GET /api/v1/home/student/today` | Now/next + today strip | `VIEW_GRADES` + student record | .1 .12 |
| `GET /api/v1/home/student/work` | Upcoming/overdue work + quizzes | `VIEW_GRADES` + student record | .14 .15 |
| `GET /api/v1/home/student/progress` | KPIs, per-course averages, recent grades, habits | `VIEW_GRADES` + student record | .13 .16 .17 |
| `GET /api/v1/home/parent/children` | Switcher with alert counts | `VIEW_GRADES` + parent record | .18 |
| `GET /api/v1/home/parent/child/:studentId` | Alerts, KPIs, work, grades, messages | `VIEW_GRADES` + linked child | .19 .20 .21 .23 |
| `GET /api/v1/home/parent/child/:studentId/account` | Account summary | `VIEW_FINANCIALS` + linked child | .22 |
| `GET /api/v1/home/admin/attention?schoolId=` | Attention tiles + period banner | `VIEW_SCHOOL_DASHBOARD` (Q1) | .5 .24 |
| `GET /api/v1/home/admin/kpis?schoolId=` | KPI row | `VIEW_SCHOOL_DASHBOARD` | .25 |
| `GET /api/v1/home/admin/academics?schoolId=` | Lowest-attendance groups + follow-up students | `VIEW_SCHOOL_DASHBOARD` | .26 .27 |
| `GET /api/v1/home/admin/finance?schoolId=` | Month finance | `VIEW_SCHOOL_DASHBOARD` + `VIEW_FINANCIALS` | .28 |
| `GET /api/v1/home/admin/communication?schoolId=` | Broadcast reach + store orders | `VIEW_SCHOOL_DASHBOARD` (+ `VIEW_STORE` for orders) | .29 .30 |

Shared helpers inside `home/`: `resolveCurrentPeriod`, `schoolNow` (timezone), `gradeThresholds(studyPlanId)`, `teacherScope(userId, orgId)` (reusing the BR-COM-002.7 `where` helpers in `communication`), and `attendanceRate`. Existing endpoints stay unchanged. The recent-broadcasts widget keeps using `GET /communication/inbox/broadcasts` (COM-002 FR .6).

Events / side effects: none. Sections are fetched on page load, with no sockets in v1.

## 7. UX
- Entry point: `/home`. The existing `canMatch` role guards in `dashboard.routes.ts` pick `home.ts`, `teacher-home.ts`, `student-home.ts` or `parent-home.ts`, and each file is rewritten in place to match the approved design.
- Layout per the canvas: header (greeting, date and period, primary actions) → banner → attention → KPI row → two-column sections (main `flex: 999 1 560px`, side `flex: 1 1 340px`, stacked on phones).
- States per section: skeleton · error with retry · empty (copy from the designs, e.g. *"Todo al día"*, *"No hay un periodo activo"*) · omitted when permission is missing.
- Design-system components: `PageHeader`, `StatCard`, `Card`, `Badge`, `Table`, `Alert`, `EmptyState`, `Spinner`, `Button`. **New `libs/ui` primitives:** `Meter` (thin progress bar with label, used for attendance, collection and submission progress) and `ChartPlaceholder` (dashed frame, title, chart type, *"Gráfico por desarrollar"*). Both get Storybook stories. No raw palette colours: band colours map to `success` / `primary` / `error` tokens.
- The existing `RecentBroadcasts` widget becomes the "Avisos" / "Comunicados" card on student and parent homes. The admin card adds read rates (FR .29).

## 8. Non-functional
- **Performance:** p95 ≤ 800 ms per section endpoint for a school of 1,500 students and 100 courses. The KPI "% passing every course" and follow-up lists need per-student, per-course averages: compute them with one grouped query per period, not per student. If that misses the budget, cache per school for 10 min (Q6).
- **Privacy:** these views aggregate minors' grades, attendance and finances. Parent and student endpoints never take a free `studentId` without the link check (BR .8, .9). Message previews are truncated to 140 characters and excluded from logs.
- **i18n:** copy is Spanish and quoted from the designs. Dates use the `es` locale. Money uses `school.currencyCode`.
- **Accessibility:** tiles and rows are real links or buttons with ≥ 44 px targets. The child switcher uses `aria-pressed`. Colour bands always come with the number or text.
- **Mobile:** single-column layout below 640 px, as drawn.

## 9. Out of scope
- Real charts. Placeholders only (FR .4); each chart gets its own slice later.
- A parent "justify absence" workflow (Q7). The alert links to *"Escribir al docente"* instead.
- Configurable thresholds per school (Q5).
- Real-time updates (sockets) on the home pages.
- Fixing the existing unscoped endpoints used by the old homes. Those are recorded as Q8–Q9 for their own contexts. The new homes don't call them.
- `web-admin` (SYSADMIN) home.

## 10. Open questions
- [x] **Q1 — Admin permission.** **Decided 2026-11-14:** add a new key, `Perm.VIEW_SCHOOL_DASHBOARD`, seeded to `ORG_ADMIN` (SYSADMIN/ADMIN pass any check). It can later be granted to coordinators without giving them edit rights. Added to `permissions.constants.ts` and the seed in S08.
- [x] **Q2 — School timezone.** **Decided 2026-11-14:** add `School.timezone String @default("America/Panama")`, an IANA name editable in school settings. The migration ships in S01.
- [x] **Q3 — Attendance rate formula.** **Decided 2026-11-14:** (`PRESENT` + `LATE`) ÷ (all − `EXCUSED` − `SICK_LEAVE`), as in BR .5, on all home pages. The existing `getStudentAttendanceStats` (`attendance.service.ts:343`, present ÷ total) is unchanged for now. Aligning it is a follow-up in the future ATT FRD, together with Q9.
- [x] **Q4 — "Entregas por revisar".** **Decided 2026-11-14:** add `AssignmentSubmission.reviewedAt DateTime?`. It is set when the teacher grades the submission or marks it reviewed; "to review" means `reviewedAt IS NULL`. The migration and the assignments change ship in S02.
- [ ] **Q5 — Follow-up thresholds.** Are the fixed values right: 3 absences per week, 2 courses below the pass mark, a 0.5 drop, 3 late arrivals? Should they be configurable per school later?
- [ ] **Q6 — Caching.** Is a 10-minute stale "% passing" or follow-up list acceptable for admins?
- [ ] **Q7 — Justifying absences.** The design's parent alert says *"Enviar justificación"*, but no justification flow exists. Keep *"Escribir al docente"* for now (proposed), or plan an ATT feature?
- [ ] **Q8 — Gap: assignments by school.** `GET /v1/assignments/by-school` (`assignments.controller.ts:24`) has no `@RequirePermissions`, filters only by `schoolId` (no `organizationId`), and doesn't scope to the caller's groups or courses. The current student and teacher homes therefore list every assignment in the school. → candidate slice in a future ACA as-is FRD.
- [x] **Q9 — Gap: attendance stats ownership.** *Resolved (checked 2026-12-07): both `records/by-student` and `stats/by-student` now call `assertCanReadStudent`, which allows only the student, a linked guardian or staff of the same organization.* Original note: `GET /v1/attendance/stats/by-student/:studentId` (`attendance.service.ts:326`) checks neither organization nor ownership. Any `VIEW_ATTENDANCE` holder, including any student or parent, can read any student's stats by id. → candidate slice in a future ATT as-is FRD.
- [ ] **Q11 — Gap: habit evaluations can't be published.** The API accepts `published` (`habit-evaluations.service.ts:86`), but the only UI always sends `published: false` (`groups/group-habits.ts:342`). FR .8's "habits not published" row is left out of S02 until a publish action exists. That would be an ASM slice. Should it be planned?
- [x] **Q12 — Gap: quizzes can't be scheduled.** `QuizSchedule` exists in the schema, but no API or UI creates one. **Decided 2026-11-14:** the student home ships without the quizzes section (FR .15 deferred), and quiz scheduling is to be planned as an ACA feature (now [ACA-004](ACA-004-quizzes.md), S08 brings both rows). FR .8's quiz row waited for it too; both are built in ACA-004-S08.
- [ ] **Q13 — Gap: the students directory hides students without a login.** `students.service.ts:findAll` always applies `OR` on `user.firstName / lastName / email`, even with no search term, so students without a linked `User` never appear in `GET /v1/students` (found in S06 e2e). → candidate slice in a future PPL as-is FRD.
- [ ] **Q14 — Gap: parents get 403 on the school list.** The app shell (`core/sidebar.ts`) calls `GET /v1/schools`, which needs `VIEW_SCHOOLS`, and PARENT doesn't have it. The call fails on every parent page, so parents may have no current school (affects the legacy newsletters card until S07). Should parents get the children's schools from `/v1/parents/me` instead, or a read-only list? → candidate IAM/SET slice.
- [ ] **Q15 — Gap: admin home guard vs API permission.** The route uses `adminGuard` (role ADMIN or ORG_ADMIN, `auth.guard.ts:38`), but the API asks for `VIEW_SCHOOL_DASHBOARD`, which Q1 meant to grant to coordinators too. A coordinator with the permission can't open the page. Proposed: guard on the permission. → small fix slice.
- [ ] **Q10 — Slice order.** Ship teacher first (proposed, because it fixes the school-wide numbers and is used daily), or parent first (largest audience)?

## 11. Slices
Each slice replaces its part of the existing home in place. Old widgets that aren't replaced yet stay until their slice lands, so every slice ships on its own.

| Slice | Title | FRs | Status |
|---|---|---|---|
| [HOM-001-S01](../slices/HOM-001-S01-teacher-my-day.md) | Teacher: "Mi día" with attendance state + scoped attendance KPI (home module foundation, school timezone) | .1 .6 .7 (attendance tile), BR .3 .4 .5 .7 .15 | In review |
| [HOM-001-S02](../slices/HOM-001-S02-teacher-pending-week.md) | Teacher: Pendientes, period-close banner, this week's assignments with progress (adds `ui-meter`, `AssignmentSubmission.reviewedAt`) | .5 .7 .8 (partial, Q11 Q12) .9, BR .2 .17 | In review |
| [HOM-001-S03](../slices/HOM-001-S03-teacher-attention.md) | Teacher: students needing attention, unanswered family threads, average KPI, grade-distribution placeholder (adds `ui-chart-placeholder`, grade thresholds) | .2 .4 .7 .8 .10 .11, BR .1 .11 .13 | In review |
| [HOM-001-S04](../slices/HOM-001-S04-student-today-work.md) | Student: now/next, today strip, upcoming/overdue work for own group (adds student e2e persona; quizzes deferred, Q12) | .1 .12 .14, BR .8 .12 | In review |
| [HOM-001-S05](../slices/HOM-001-S05-student-progress.md) | Student: KPIs, per-course averages with bands, recent grades, habits, progress placeholder | .2 .4 .13 .16 .17, BR .1 .2 | In review |
| [HOM-001-S06](../slices/HOM-001-S06-parent-children.md) | Parent: child switcher with alert counts, alerts and KPIs for the selected child | .18 .19 .20, BR .9 .14 .16 | In review |
| [HOM-001-S07](../slices/HOM-001-S07-parent-detail.md) | Parent: upcoming work, recent grades, teacher messages, account summary, attendance and trend placeholders | .4 .21 .22 .23, BR .14 .16 | In review |
| [HOM-001-S08](../slices/HOM-001-S08-admin-attention.md) | Admin: attention tiles, period banner, KPI row (adds `VIEW_SCHOOL_DASHBOARD`) | .5 .24 .25, BR .10 .14 .15 .16 | In review |
| HOM-001-S09 | Admin: lowest-attendance groups, follow-up students, attendance and academics placeholders (*groups without attendance today* now in S12) | .26 .27 .4, BR .11 | Proposed |
| HOM-001-S10 | Admin: month finance, broadcast read rates, store orders (removing the legacy cards moved to S11) | .28 .29 .30, BR .14 .16 | Proposed |
| [HOM-001-S11](../slices/HOM-001-S11-admin-para-hoy.md) | Admin redesign: "Para hoy" ranked list, setup row, "La escuela en números", header cleanup | .31 .32 .33 .34 .36, BR .18 .19 .20 .22 | Done |
| [HOM-001-S12](../slices/HOM-001-S12-admin-jornada.md) | Admin redesign: "La jornada de hoy" timetable track | .35, BR .15 .21 | Done |
| [HOM-001-S13](../slices/HOM-001-S13-teacher-tu-dia.md) | Teacher redesign: "Tu día" now/next card with the day track, header | .37 .38 .42 (header), BR .21 .25 | In review |
| [HOM-001-S14](../slices/HOM-001-S14-teacher-para-hoy.md) | Teacher redesign: "Para hoy", "Tus grupos en números", cleanup | .39 .40 .41 .42, BR .23 .24 | Ready |
