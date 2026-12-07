# MOB-006 — Teacher mobile experience

| | |
|---|---|
| **Status** | Draft |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-07 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) (phase M3) · [MOB-001](MOB-001-mobile-app-foundation.md) (FR .8 web-only screen) · [MOB-002](MOB-002-notifications-and-live-updates.md) · [MOB-005](MOB-005-bottom-sheets.md) (sheets) · [HOM-001](HOM-001-persona-home-dashboards.md) (teacher home, FR .5–.11) · [ASM-001](ASM-001-teacher-gradebook.md) · [COM-003](COM-003-channels-and-direct.md) · [COM-004](COM-004-parent-initiated-messages.md) (FR .1, .6, S07 preferences) · [ACA-001](ACA-001-course-experience.md) · `apps/web-dashboard/src/app` routes `teacher/attendance`, `teacher/gradebook`, `teacher/schedule`, `communication/*` |

## 1. Problem & outcome
Teachers do most of their day away from a desk: in the classroom, between classes, in the corridor. Taking attendance, answering a family, posting a reminder to a group or entering a few scores today means opening the web app on a laptop. Attendance not taken at the start of class shows up as *missed* on their home (HOM-001 FR .6), and family messages wait until the evening.

When this ships, a teacher signs in to the same Skooltrak app the families use and gets their day on the phone: today's classes with attendance one tap away, their weekly schedule, their channels and family conversations, quick grading of a column for one group, and the submissions waiting for review. The gradebook grid, quizzes, files and course setup stay on the web.

**Success metric (proposal):** for teachers who installed the app, attendance is recorded within 15 minutes of the class's start for 80 % of scheduled classes (from the session's `createdAt` against the schedule slot), and the median time to first answer on a family message drops by half against the web-only baseline (HOM-001 FR .7 "unanswered family messages").

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Teacher | See today and the week; take and correct attendance; read and post in the channels they manage; read and answer family conversations and start one with a family; enter and publish grades for one column and group; review submissions; set whether families may write to them and their office hours | `VIEW_COURSES`, `MANAGE_ATTENDANCE`, `COMMUNICATION_VIEW`, `COMMUNICATION_CHANNELS`, `COMMUNICATION_DIRECT`, `MANAGE_GRADES`, `MANAGE_ASSIGNMENTS` | Their own courses and the class groups related to them (BR-ASM-001.1, BR-COM-003.2, .8), in their organization |

A user has one role (`User.role`), so a teacher who is also a guardian keeps one experience; mixed roles stay out of scope (mobile plan §6). Office staff (`STAFF`) and admins keep the web-only screen.

## 3. Functional requirements

### Access
- **FR-MOB-006.1**: A user with the `TEACHER` role who finished onboarding gets the teacher app after signing in, instead of the web-only screen (amends FR-MOB-001.8). The tabs are **Hoy · Horario · Mensajes · Más**. Every screen is about the session's active organization and, within it, one school: the teacher's only school, or the one they pick on Hoy when they teach at several (remembered; `home/teacher/*` take `schoolId`). A teacher at several organizations picks the organization from a list of their own schools; MOB-001-S02's picker builds its list from a guardian's children, so the teacher variant is its own slice (S11), and until it ships the app opens on the session's active organization.

### Hoy
- **FR-MOB-006.2**: **Hoy** shows the teacher's classes today in time order, by the school's clock, as *Mi día* on the web (FR-HOM-001.6): course (colour and icon), class group, time, room or *Virtual*, and its state: *Ahora*, *Más tarde*, *Lista tomada* with the counts of absences and lateness, or *Sin lista* once the class has started without attendance. Breaks appear as *Recreo*. A class opens its attendance (FR .4).
- **FR-MOB-006.3**: Under the classes, **Pendientes** lists the counts of FR-HOM-001.8 that aren't zero (submissions to review, unanswered family messages, *por responder* in channels, grades to publish before the period closes), each opening its screen in the app (FR .15, .9, .10, .14), and the end-of-period banner of FR-HOM-001.5 when it applies.

### Attendance
- **FR-MOB-006.4**: **Pasar lista** opens for one course, class group and date (today from Hoy). It lists the group's students enrolled in the course (ACA-001 BR .15), A–Z by first name, with initials. When no list exists yet, everyone starts as *Presente*; the teacher taps a student to mark *Ausente*, *Tarde*, *Excusado* or *Licencia médica* (`SICK_LEAVE`), and can add a short comment. A summary at the top keeps the counts. *Guardar lista* saves all of it in one request (`POST attendance/sessions`).
- **FR-MOB-006.5**: Opening a class whose list exists shows it as saved. The teacher can change any record and save again (`PATCH attendance/records/batch`). The day's list is one per course, group and date (`@@unique`), so saving twice never makes two lists.
- **FR-MOB-006.6**: From a course (FR .7) the teacher can open **Pasar lista** for another date of the current period, up to today, with a date strip like Horario's.

### Schedule and courses
- **FR-MOB-006.7**: **Horario** shows the teacher's weekly schedule one day at a time (the day strip of FR-MOB-003.20), with the same rows as Hoy. A class opens its course for that group: the roster with each student's attendance this period, the course's assignments this period with *N/M entregaron*, and buttons for *Pasar lista*, *Calificar* (FR .14) and the course's channel (FR .10).

### Messages
- **FR-MOB-006.8**: **Mensajes** lists, in one list ordered by latest activity, the channels the teacher manages (COM-003 FR .11) and their direct conversations with families (COM-003 FR .14), with unread and *por responder* counts and filters *Canales*, *Familias* and *Por responder*. The tab shows the unread total.
- **FR-MOB-006.9**: Opening a family conversation shows its messages, who it is about (the child and the group) and *Leído* marks; the teacher replies (COM-003 FR .13). Opening marks it read.
- **FR-MOB-006.10**: Opening a channel shows its posts, each with *leído N/M* and, when it asks for confirmation, *confirmado N/M*; the teacher can open who has and hasn't (COM-003 FR .9). Replies show as the channel's visibility allows; in a `PRIVATE` channel the teacher sees one conversation per member and answers inside it (FR-COM-003.10). Q&A channels of assignments appear with their *por responder* count (FR-COM-003.17, .19).
- **FR-MOB-006.11**: In a channel they manage, the teacher writes a post and may tick *Requiere confirmación de lectura* (FR-COM-003.6). The post is sent only on *Publicar*.
- **FR-MOB-006.12**: *Escribir a una familia* opens a sheet built from MOB-005's `libs/ui` parts (`ui-sheet`, `ui-option-row`, `ui-avatar`), as its own pattern (`ui-family-recipient-sheet`), because the parent's `ui-recipient-sheet` is shaped around children and teachers: the teacher searches a student by name (`GET direct/recipients?q=`, which returns only the parents they may message, BR-COM-003.8) or browses one of their groups, then picks one of that student's guardians with an account; confirming opens the conversation, reopening the existing one for the same guardian and child (FR-COM-003.12).
- **FR-MOB-006.13**: In **Más**, *Mensajes de familias* sets whether guardians may start conversations with them and their *horario de atención*, as on the web (COM-004-S07: `acceptsParentMessages`, `officeHours`).

### Grading
- **FR-MOB-006.14**: **Calificar** opens one grade column (an existing grade of the course, or a new one with title, bucket and date, optionally linked to an assignment, as FR-ASM-001.11) for one class group and the current period. It lists the group's students, one row each, with an input for the score (or *Exenta*, and a comment), keeping the gradebook's rules for valid values, drafts and conflicts (BR-ASM-001.2, .3, .6, .7). *Guardar borrador* saves the changed rows; *Publicar* saves and publishes this column (FR-ASM-001.7). The full grid stays on the web.
- **FR-MOB-006.15**: **Entregas** lists, per assignment of the teacher's courses, the submissions not yet reviewed. Opening one shows the student, when it was handed in, and its file (opened through the existing short-lived download link); the teacher marks it reviewed (`PATCH assignment-submissions/:id/review`) and can go straight to *Calificar* for that assignment's column.

### Notifications and offline
- **FR-MOB-006.16**: The bell on Hoy opens the teacher's in-app notifications (the existing `notifications` list, as FR-MOB-003.10), such as a failing grade in their homeroom group (FR-ASM-001.14). Push for teachers is MOB-002's.
- **FR-MOB-006.17**: What the teacher loaded last (Hoy, Horario, the Mensajes list, recent conversations and a class's roster) stays readable without a connection, with the banner of FR-MOB-003.11. Saving attendance, sending, publishing and grading need a connection and say so (BR .4).

## 4. Business rules
- **BR-MOB-006.1**: The app never shows a teacher more than the web does. Courses, groups, students and grades follow BR-ASM-001.1; channels BR-COM-003.2–.3; families BR-COM-003.8. A course, group or conversation outside that scope answers as on the web (`403` / `404`), and the app shows *"No tienes acceso a este contenido"*.
- **BR-MOB-006.2**: Attendance can be saved only for a course the teacher teaches and a group related to it, for students enrolled in the course (the service already answers `403` and `400` *RECORDS_NOT_ENROLLED* otherwise), and for a date of the current period up to today in the school's timezone. *As the code stands, `attendance.service.ts` doesn't check the date at all; S02 adds the check, refusing other dates with `400` "No puedes pasar lista de una fecha futura" or "La fecha está fuera del periodo actual".* A second `POST` for the same course, group and date answers `400` today; the app loads the existing list and saves it with `PATCH records/batch` (FR .5), so the teacher never sees that error.
- **BR-MOB-006.3**: A list is saved whole or not at all: if the request fails, every mark stays on screen with *"No se pudo guardar la lista. Intenta de nuevo."* (as BR-MOB-003.9).
- **BR-MOB-006.4**: Writes are never queued behind the teacher's back (BR-MOB-003.5). Offline, *Guardar lista* is disabled and the marks stay on screen until the app closes. *(Open question: a classroom without signal.)*
- **BR-MOB-006.5**: Grades follow ASM-001 exactly: one average formula (BR-ASM-001.4), revisions when a published score changes (BR-ASM-001.8), and no unpublishing from the app (BR-ASM-001.9).
- **BR-MOB-006.6**: Students never appear as recipients, and the teacher never sees another teacher's conversation (BR-COM-003.7, .9).
- **BR-MOB-006.7**: Notifications and push never carry message text or grades (mobile plan §12).

## 5. Data
- No schema change expected. Reads and writes `AttendanceSession` / `AttendanceRecord`, the grade models, `AssignmentSubmission`, `Channel*`, `DirectConversation` / `DirectMessage`, `Teacher` (`acceptsParentMessages`, `officeHours`), `Notification`.
- Tenancy: every call is scoped by the session's active organization and the teacher's own courses and groups, as on the web.
- The offline cache lives only on the phone, per user and organization, cleared on sign-out (BR-MOB-003.4).

## 6. API surface
Reused as is: `GET home/teacher/today|summary|week|attention`, `attendance/sessions` (`POST`, `GET`, `GET :id`), `PATCH attendance/records/batch`, `GET attendance/students`, `gradebook` (`GET courses`, `GET :courseId`, `PUT :courseId/cells`, `POST :courseId/publish`), the grade creation endpoint, `assignment-submissions` (`GET by-assignment/:id`, `PATCH :id/review`, `GET download-url/:fileId`), `communication/channels`, `communication/direct`, `communication/unread`, `notifications`, the teacher's schedule and `GET direct/recipients?q=` and `POST direct` for writing to a family (COM-003 FR .12: parents the teacher may message, by student), and `GET/PUT direct/preferences` (COM-004 FR .5, .6).

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/gradebook/:courseId?classGroupId=&periodId=&gradeId=` *(`classGroupId` and `periodId` exist; only `gradeId` is new, and only if needed)* | One column for one group, instead of the whole grid, if the grid is too heavy on a phone | `MANAGE_GRADES` | .14 |

Each slice that touches a controller adds response types to the OpenAPI client and a cross-tenant and other-teacher refusal test.

## 7. UX
- Tabs: **Hoy · Horario · Mensajes · Más**. The bell sits on Hoy's top bar with the school, as in the family app.
- *Pasar lista*: one row per student with four status buttons (P, A, T, E) and a menu for *Licencia médica* and the comment; the summary sticks to the top; *Guardar lista* in a sticky footer. Large targets: the teacher marks while standing.
- *Calificar*: one student per row, a numeric keypad input, the scale's maximum shown, *Exenta* as a toggle; invalid values show the gradebook's message under the input.
- Sheets (MOB-005) for choosing a group, a date and a family.
- States: empty (*"Hoy no tienes clases"*), loading, error with *"Reintentar"*, offline, no permission.
- `libs/ui` components only, tokens only.

## 8. Non-functional
- **Accessibility:** large system text, screen readers (*"Ana E2E, ausente"*), 44 px targets.
- **Performance (proposal):** Hoy shows the classes within 2 s on a warm start; *Pasar lista* for a 35-student group opens within 1 s and saves within 2 s.
- **Privacy:** minors' data. Rosters and grades are never written to logs or crash reports; the offline cache is cleared on sign-out.
- **i18n:** Spanish.

## 9. Out of scope
- The full gradebook grid, exports and revision history (web, ASM-001).
- Creating or editing assignments, quizzes, files, channels and courses (web).
- Habit evaluations, report cards, the homeroom view (web).
- Office staff and admins in the app.
- Attendance by QR, geolocation or student self check-in.

## 10. Open questions
- [ ] **Attendance without signal.** Classrooms often have none. Keep the no-queue rule (BR .4), or allow a saved-on-phone list that is sent when back online, shown as *"Pendiente de enviar"* and never sent silently? *This changes BR-MOB-003.5 for teachers; decide before S02.*
- [x] Does the attendance service refuse future dates today? **No (checked 2026-12-07, `attendance.service.ts`): it checks scope and enrolment only.** The web app is affected too, so the check goes in the service (BR .2, S02).
- [ ] Which date range can a teacher correct from the phone: the current period, or the last N school days?
- [ ] Should *Calificar* allow creating a new grade column on the phone (FR .14), or only filling existing ones?
- [ ] Is a homeroom teacher's view of their group (ACA-001-S13) needed on the phone in this release?

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-006-S01](../slices/MOB-006-S01-teacher-hoy.md) | Teachers get the app: Hoy with today's classes (read-only) | .1 .2 | Proposed |
| MOB-006-S02 | Pasar lista from a class, save and correct it | .4 .5 · BR .2 .3 .4 | Proposed |
| MOB-006-S03 | Horario and a class's course page | .6 .7 | Proposed |
| MOB-006-S04 | Mensajes: family conversations and channels, read and reply | .8 .9 .10 | Proposed |
| MOB-006-S05 | Post in a channel, with read and confirmation counts | .10 .11 | Proposed |
| MOB-006-S06 | Write to a family (its own recipient sheet; needs MOB-005-S01) | .12 · BR .6 | Proposed |
| MOB-006-S07 | Calificar one column for one group, draft and publish | .14 · BR .5 | Proposed |
| MOB-006-S08 | Entregas: review submissions | .15 | Proposed |
| MOB-006-S09 | Pendientes on Hoy, notifications and message preferences | .3 .13 .16 | Proposed |
| MOB-006-S10 | Offline reading for teachers | .17 · BR .4 | Proposed |
| MOB-006-S11 | Teachers at several organizations or schools pick one | .1 | Proposed |
