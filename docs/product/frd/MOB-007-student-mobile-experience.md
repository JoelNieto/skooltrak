# MOB-007 — Student mobile experience

| | |
|---|---|
| **Status** | Draft |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-07 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) (phase M4) · [MOB-001](MOB-001-mobile-app-foundation.md) (FR .8) · [MOB-002](MOB-002-notifications-and-live-updates.md) · [MOB-003](MOB-003-family-mobile-experience.md) (same screens, from the guardian's side) · [MOB-005](MOB-005-bottom-sheets.md) · [HOM-001](HOM-001-persona-home-dashboards.md) (student home, FR .12–.17) · [COM-003](COM-003-channels-and-direct.md) (BR .4, .5, .7, .10) · [ACA-001](ACA-001-course-experience.md) · web routes `student/schedule`, `student/assignments`, `student/attendance`, `student/notifications`, `communication/channels` |

## 1. Problem & outcome
Students live on their phones, but Skooltrak's student pages are web pages: today's classes, work due, grades, attendance and the channels of their courses and group. They miss posts and due dates, and handing in a photo of their notebook means moving it to a computer first.

When this ships, a student (not PK, who have no login) signs in to the Skooltrak app and sees their day: the class now and next, work due this week with its instructions, their published grades and attendance, their schedule, and the channels they belong to, where they read, confirm and reply where allowed. They can hand in an assignment with a photo or a file. There are no direct messages for students, as on the web.

**Success metric (proposal):** for students who installed the app, the share of assignments that require a submission and are handed in on time rises by 10 points against the same students' web-only baseline, and channel posts that ask for confirmation are confirmed within 48 hours as often as guardians do (MOB-003 metric).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Student | See today, schedule, work, grades, attendance and notifications; read channels, confirm reading and reply where the channel allows; hand in assignments | `VIEW_COURSES`, `VIEW_ASSIGNMENTS`, `SUBMIT_ASSIGNMENTS`, `VIEW_GRADES`, `VIEW_ATTENDANCE`, `COMMUNICATION_VIEW` | Self: their own enrolment, class group and courses in their organization |

Students never get `COMMUNICATION_DIRECT` behaviour: every direct endpoint answers `403` for them (BR-COM-003.7).

## 3. Functional requirements

### Access
- **FR-MOB-007.1**: A user with the `STUDENT` role who finished onboarding gets the student app after signing in, instead of the web-only screen (amends FR-MOB-001.8). The tabs are **Hoy · Tareas · Canales · Más**.

### Hoy
- **FR-MOB-007.2**: **Hoy** shows, as the web student home does: the class under way (*Ahora*, ending at …) and the next one, with teacher and room or the remote link (FR-HOM-001.12); a strip of today's classes; work due in the next 14 days and overdue in the last 7 for their class group, with status *Pendiente · Entregado · Vencida · Presencial* (FR-HOM-001.14). Quizzes join Hoy once quiz scheduling exists (FR-HOM-001.15 is deferred: HOM-001 Q12).
- **FR-MOB-007.3**: The bell on Hoy opens their notifications (the student's existing list), newest first, grouped by day as FR-MOB-003.19; opening one marks it read and goes to what it is about.

### Work
- **FR-MOB-007.4**: **Tareas** shows the student's assignments week by week, with the day strip and the filters *Todas*, *Pendientes* and *Vencidas* of FR-MOB-003.16, for their own class group.
- **FR-MOB-007.5**: An assignment opens its page: course, teacher, type, due date for their group with time left or how late, instructions, and their submission and published grade, as FR-MOB-003.15 shows a guardian.
- **FR-MOB-007.6**: When the assignment requires a submission on the platform and isn't graded yet, the student can **Entregar**: take a photo with the camera, pick photos from the gallery, or pick a file, check what they chose, and send it (`POST assignment-submissions/upload-url`, then `POST assignment-submissions`). After sending, the page shows *Entregada el …*. A late hand-in is allowed or refused exactly as on the web.
- **FR-MOB-007.7**: The assignment page links to its **Q&A channel** when it has one (FR-COM-003.17), where the student asks and reads answers (FR .10).

### Grades, attendance and schedule
- **FR-MOB-007.8**: **Notas** (in Más) shows their average per course for a period, coloured by band against their study plan, with the legend, and the latest published grades (FR-HOM-001.16); a course opens its published grades, newest first, with *Exenta* where it applies. Only published grades appear.
- **FR-MOB-007.9**: **Horario** (in Más) shows their weekly schedule one day at a time, with the day strip of FR-MOB-003.20; **Asistencia** (in Más) shows their attendance records by course and status, as the web's `student/attendance`. Its rate uses HOM-001's formula (Q3: (`PRESENT` + `LATE`) ÷ (all − `EXCUSED` − `SICK_LEAVE`)), the same number as the student home, not the present ÷ total that `stats/by-student` returns today; S05 aligns that endpoint or computes the rate from the records.

### Channels
- **FR-MOB-007.10**: **Canales** lists the channels the student belongs to (course, class group, school, organization and assignment Q&A channels whose audience includes students, BR-COM-003.4, .10), ordered by latest activity, with unread counts. Opening one shows its posts and marks them read; the student confirms reading where asked (FR-COM-003.8) and replies only where the channel lets students reply and isn't closed or archived (BR-COM-003.5). Replies show as the channel's visibility allows.

### Offline
- **FR-MOB-007.11**: What the student loaded last (Hoy, Tareas and an assignment, Notas, Horario, the channels list and recent posts) stays readable without a connection, with the banner of FR-MOB-003.11. Handing in, replying and confirming need a connection and say so.

## 4. Business rules
- **BR-MOB-007.1**: Self only. The student sees only their own enrolment, class group, courses, assignments, grades, attendance and submissions. Asking for anything else answers as the web does (`403` / `404`); the app shows *"No tienes acceso a este contenido"*. Attendance already enforces this: `GET attendance/records/by-student/:studentId` and `GET attendance/stats/by-student/:studentId` refuse any id other than the caller's own (or a linked child's, or staff of the same organization) with `403` (`assertCanReadStudent` in `attendance.service.ts`; HOM-001 Q9, checked 2026-12-07).
- **BR-MOB-007.2**: No direct messages. The app has no direct inbox, no *Escribir*, and never calls `communication/direct*` for a student (BR-COM-003.7).
- **BR-MOB-007.3**: In a channel, a student sees other members' replies only when the channel's replies are `PUBLIC`; in a `PRIVATE` channel they see only their own conversation with the managers (BR-COM-003.5). Other students' submissions and grades are never shown.
- **BR-MOB-007.4**: A hand-in is sent only when the student presses *Enviar*; if it fails, the chosen files stay with *"No se pudo enviar. Intenta de nuevo."* Nothing is uploaded in the background or queued offline (BR-MOB-003.5).
- **BR-MOB-007.5**: Photos taken for a hand-in are uploaded through the signed link and not kept in the app's cache or written to the phone's gallery by the app (mobile plan §12).
- **BR-MOB-007.6**: Students are minors (Ley 81 de 2019): no tracking or ad SDKs, no personal data in logs or crash reports, notifications without message text or grades.
- **BR-MOB-007.7**: Quizzes aren't in this release: the web student home doesn't list them yet because quizzes can't be scheduled (HOM-001 Q12). When they can, they are listed in Hoy and taken on the web (*Comenzar* opens the phone's browser).

## 5. Data
- No schema change expected. Reads `Student`, enrolment and class group, schedules, `Assignment` and `AssignmentDate`, `AssignmentSubmission`, grades, `AttendanceRecord`, `Channel*`, `Notification`; writes `AssignmentSubmission` and channel reads, confirmations and replies.
- Tenancy: scoped to the signed-in student's own records in their organization.
- The offline cache lives only on the phone, per user, cleared on sign-out.

## 6. API surface
Reused as is: `GET home/student/today|work|progress`, `assignments/:id`, `assignment-submissions` (`POST upload-url`, `POST`, `GET mine`, `GET download-url/:fileId`), the student schedule, attendance (`GET records/by-student/:studentId`, `GET stats/by-student/:studentId` for their own id), `communication/channels` (list, posts, read, confirm, reply), `communication/unread`, `notifications`, and nothing from `quizzes` (BR .7).

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/home/student/work?week=YYYY-MM-DD` *(new parameter, unless the endpoint already takes a range)* | The week view of Tareas, as the parent's `child/:id/work` | `VIEW_GRADES` | .4 |

Each slice that touches a controller adds response types and a test that another student's id is refused.

## 7. UX
- Tabs: **Hoy · Tareas · Canales · Más** (Notas, Horario, Asistencia, the account, *Cerrar sesión*, *Eliminar mi cuenta*).
- The same layout and components as the family app (MOB-003), seen from the student: no child switcher, the student's own name in Más.
- *Entregar* uses a sheet (MOB-005) to choose camera, gallery or file, then a review screen with thumbnails and *Enviar*.
- Tone for students: friendly and short; Spanish copy.
- States: empty (*"No tienes tareas esta semana"*), loading, error with *"Reintentar"*, offline, no permission.
- `libs/ui` components only, tokens only.

## 8. Non-functional
- **Accessibility:** large system text, screen readers, 44 px targets.
- **Privacy:** minors' data (BR .5, .6); store privacy labels and the Play Data safety form list the camera and file access used for hand-ins.
- **Performance (proposal):** Hoy within 2 s on a warm start; a three-photo hand-in uploads within 10 s on a normal connection, with progress shown.
- **i18n:** Spanish.

## 9. Out of scope
- Direct messages for students (product decision, 2026-10-05).
- Quizzes, until they can be scheduled (BR .7); taking them in the app.
- PK students (no login).
- Habit evaluations and the report card (web).
- Starting channels or posting outside replies.

## 10. Open questions
- [ ] **Store age rating.** Students are minors, some under 13. Which age rating and category does the single Skooltrak app need on the App Store and Google Play once students use it, and does Google Play's Families policy apply? *Decide before S01 ships to the stores.*
- [ ] Should students under a given age (for example primary school) get the app at all, or only secondary? Who decides: the school or the platform?
- [ ] Is the habits summary (FR-HOM-001.17) wanted on the phone?
- [ ] Late hand-ins: does the web allow submitting after the due date today, and should the app say *"Entrega tardía"*?
- [ ] Is the camera hand-in a single image per photo, or should several photos become one PDF?

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-007-S01](../slices/MOB-007-S01-student-hoy.md) | Students get the app: Hoy with the class now and next and work due | .1 .2 | Proposed |
| MOB-007-S02 | Tareas week by week and an assignment's page | .4 .5 | Proposed |
| MOB-007-S03 | Canales: read, confirm and reply where allowed | .7 .10 · BR .2 .3 | Proposed |
| MOB-007-S04 | Entregar with camera, gallery or file (needs MOB-005-S01's sheet) | .6 · BR .4 .5 | Proposed |
| MOB-007-S05 | Notas, Horario and Asistencia in Más | .8 .9 · BR .1 | Proposed |
| MOB-007-S06 | Notifications and offline reading for students | .3 .11 | Proposed |
