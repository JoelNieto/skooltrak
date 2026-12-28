# MOB-003 — Family mobile experience

| | |
|---|---|
| **Status** | In build |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-28 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) · [MOB-001](MOB-001-mobile-app-foundation.md) · [MOB-002](MOB-002-notifications-and-live-updates.md) · [HOM-001](HOM-001-persona-home-dashboards.md) (parent home) · [COM-003](COM-003-channels-and-direct.md) · [COM-004](COM-004-parent-initiated-messages.md) · [FIN-001](FIN-001-financing-module.md) · [MOB-005](MOB-005-bottom-sheets.md) (switcher and *Escribir* in sheets) · `apps/web-dashboard/src/app/parent/` · Design: [Skooltrak Mobile — Parent App](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP) (Main, Courses, Course detail, Messages, Payments, More) |

## 1. Problem & outcome
The parent pages already exist on the web: the home with a child switcher and "Requiere tu atención", channels and direct messages, the weekly schedule, the progress page and the family account. They are built for a desktop browser, and they need a connection and a sign-in every time.

When this ships, a guardian has the same information in the phone's hands: a home that starts from all their children (across schools), one inbox for every channel and conversation, each child's courses with their published grades, work and attendance, each child's schedule, and the recent notifications. What they last saw stays readable without a connection.

**Success metric (proposal):** 70 % of guardians who open the app in a week read or reply to at least one message, and the share of channel posts requiring confirmation that are confirmed within 48 hours rises against the web-only baseline (the COM-003 metric).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent / guardian | See home, messages, courses (grades, work, attendance), schedule and notifications for their children; confirm reading; reply to channels and direct messages; write to their children's teachers or the school's office (COM-004) | `VIEW_GRADES`, `COMMUNICATION_VIEW`, `COMMUNICATION_DIRECT`; finances need `VIEW_FINANCIALS` | Linked children, across organizations |

The mobile app never shows more than the web shows to the same person. Other roles see only the web-only screen (MOB-001 FR .8).

## 3. Functional requirements

### Home
- **FR-MOB-003.1**: The guardian's Inicio opens on **Todos los hijos**: the *"Requiere tu atención"* alerts of HOM-001 (FR-HOM-001.19) for every linked child, each labeled with the child and the school, in one list.
- **FR-MOB-003.2**: A switcher with one button per linked child (name, group, school, alert count) lets the guardian focus on one child (*Amended by [MOB-005](MOB-005-bottom-sheets.md) FR .6–.9: the switcher opens in a bottom sheet.*). For that child, Inicio shows what the web parent home shows: KPIs, upcoming work, recent published grades, the account summary and the latest teacher messages (FR-HOM-001.20 to .23).
- **FR-MOB-003.3**: The app remembers whether the guardian was looking at **Todos los hijos** or at one child.

### Messages
- **FR-MOB-003.4**: Mensajes lists every channel and every direct conversation the guardian belongs to, from all schools, in one list ordered by latest activity. Each row shows the school (name and logo), the title, a preview line and its unread count, with filters for school, channels and direct. The tab shows the total unread count.
- **FR-MOB-003.5**: Opening a channel shows its posts. The guardian can **confirm reading** on posts that ask for it, and reply where the channel allows replies (COM-003 FR .6 to .10).
- **FR-MOB-003.6**: Opening a direct conversation shows its messages. The guardian can reply, and sees when the other side has read them (*Leído*) (COM-003 FR .13).
- **FR-MOB-003.7**: Opening a channel or conversation marks it read.
- **FR-MOB-003.14**: From Mensajes (*Escribir*), the guardian starts a conversation as on the web (COM-004): they pick the child (when they have several), then one of the child's teachers who accept parent messages (with the courses they teach the child, *Consejero/a de …* and their *horario de atención*), or **Personal de la escuela** of the child's school (once it has a handler, with a category and a subject). Sending opens the conversation. Writing to a teacher who already has a conversation about that child reopens it (COM-004 BR .1–.3); each message to the school starts a new one (COM-004 BR .5). *Added 2026-12-03: the question in §10 was decided "as on the web".* *Amended by [MOB-005](MOB-005-bottom-sheets.md) FR .10–.16: the child and the recipient are chosen in a bottom sheet before the composer.*

### Courses and schedule
- **FR-MOB-003.8**: Horario shows each child's weekly class schedule (read-only), with a switcher between children (no *Todos*, remembered as Inicio's FR .3). It shows one day at a time, opening on today by the school's clock: the classes in order with their times, the course's color and icon, the teacher and the room (*Virtual* for remote classes), *Ahora* on the class under way and breaks as *Recreo*. A class opens the course's detail (FR .13). It opens from Inicio's one-child view (on that child) and from Mi cuenta (S07).
- **FR-MOB-003.9**: The **Cursos** tab shows one child's courses for a period (*amended 2026-12-03 to follow the design's Cursos screen; it was a per-course grades list*):
  - a switcher with one button per linked child (no *Todos*: courses belong to one child), remembered like Inicio's (FR .3);
  - a period switcher with the periods of the child's school year, opening on the current one (BR-HOM-001.3);
  - a summary: the period average (the mean of the course averages, as FR-HOM-001.13), the number of courses, the pass mark of the child's study plan, and how many assignments are *vencidas* and *pendientes*;
  - one row per course the child is enrolled in, A–Z: the course's avatar (its color tag and icon, as the web's course covers: ACA-001 FR .1, .3), name and teacher, its average for the period from **published** grades with a bar against the scale's maximum, colored by band (BR-HOM-001.1), and a *"N vencida(s)"* / *"N pendiente(s)"* badge. A course without scored grades shows *"—"*.
- **FR-MOB-003.13**: Tapping a course opens its detail for the same child and period:
  - the course's avatar and name, its weekly times and room (*"Lun, mié y vie · 8:40 a. m. · Aula 12"*) and its teacher;
  - three figures: the period **average**, **attendance** in this course (BR-HOM-001.5, up to today), and **entregas** (assignments that require a submission: handed in or graded, of the total due in the period);
  - three tabs: **Tareas** (the course's assignments due in the period, with the status of BR-HOM-001.12: *Vencida*, *Pendiente*, *Entregado*, *Calificada · 4.5*, *Exenta*, *Presencial*), **Notas** (the course's **published** grades in the period, newest first, with the child's score, *Exenta* or *"—"*), and **Asistencia** (the child's records in this course by status: presente, tarde, ausente, excusado).
- **FR-MOB-003.15**: An assignment opens its own page for the same child (*added 2026-12-04*), from the course detail's Tareas tab and from the calendar (FR .16):
  - the course (its color, name and teacher), the assignment's title and type, and its status as in FR .13;
  - the due date for the child's group, with how long is left or how late it is, and whether it is handed in on the platform or in class (*Presencial*);
  - the teacher's instructions (the assignment's details, as formatted on the web);
  - the child's submission: *Entregada el 10 nov* and whether the teacher reviewed it, or *Sin entregar*, and the guardian can open the file the child handed in (BR .11);
  - the grade, once published (*Calificada · 4.5*, or *Exenta*);
  - *Escribir* to the course's teacher about the child (FR .14).
- **FR-MOB-003.16**: **Tareas** is one child's assignments week by week (*added 2026-12-04*), across their courses:
  - the child switcher of Cursos (no *Todos*), remembered as FR .3;
  - a week strip (Monday to Sunday) that opens on the current week by the school's clock and moves through any week of the child's school year, each day marked when something is due;
  - filters *Todas*, *Pendientes* and *Vencidas*, with their counts;
  - the week's assignments grouped by day (*Hoy* first named as such), each with the course's avatar, title, course and teacher, and its status (FR .13); on the current week the overdue ones of the last 7 days come first, under *Vencidas*;
  - a row opens the assignment (FR .15).
  It opens from a *Tareas* button in the Cursos header, *Calendario* in a course's Tareas tab, and Inicio's overdue and pending assignment alerts.

### Notifications
- **FR-MOB-003.10**: Notificaciones lists the guardian's in-app notifications from all schools, newest first. Each can be marked as read, and tapping one opens what it is about. (*Detailed 2026-12-03, S05*:)
  - It opens from a bell on the top bar, on every screen of the family app, with the unread count across schools.
  - Each row shows the title, the text, the child and the school (BR .6) and when; unread rows stand out.
  - Opening one marks it read and goes to its screen in its school: the conversation, the channel, or the course's *Notas* or *Asistencia* tab. *Marcar todas como leídas* clears them all.
  - What a guardian is notified of is BR .10.

### Offline
- **FR-MOB-003.11**: What the guardian loaded last (Inicio, Cursos and a course's detail, an assignment and the Tareas weeks, Horario, the Mensajes lists and recent conversations, Notificaciones) stays readable without a connection, including when the app opens without one. A banner says *"Sin conexión · actualizado hace…"*. Actions that need the network (reply, confirm, mark read, send) are disabled and explain why: *"Sin conexión: podrás hacerlo cuando vuelvas a tener señal."* (S06: the newest 50 messages or posts per conversation or channel, loaded in the last 30 days, decided 2026-12-03.)

### Finances
- **FR-MOB-003.12**: The family account pages of FIN-001 (Estado de cuenta, paying with the mock card, receipts) are reachable from the app's *Más* tab. This arrives with the finances phase and is tracked in FIN-001.

- **FR-MOB-003.17**: On Inicio's one-child view, each fact appears once (*added 2026-12-04, UI audit; decided "alerts win"*): when *"Requiere tu atención"* has an overdue-work alert, *Próximas tareas y evaluaciones* leaves out the overdue items; the *Saldo* tile is dropped because *Estado de cuenta* shows the charge. The summary tiles lead with their value, labels in sentence case, and attendance without records reads *"Sin registros"*. The web parent home is unchanged.
- **FR-MOB-003.18**: Teachers are shown with their initials wherever they appear (course and assignment cards, as in Mensajes). The course's teacher card offers *Escribir* only when the teacher accepts guardians' messages (`acceptsParentMessages`, on by default; a conversation that already exists about that child can always be reopened, COM-004 BR .1–.3; *decided 2026-12-04*), opening *Nuevo mensaje* on the child and the teacher. A conversation or channel opened from Mensajes fills the screen, without the bottom tabs. A channel's row in Mensajes reads what it is about (the course or the group), then the children only when the guardian has more than one, and the school only when they have children at more than one school (*decided 2026-12-04*). (*Added 2026-12-04, UI audit.*)
- **FR-MOB-003.19**: Notificaciones has a back button, groups notifications under *Hoy*, *Ayer* and the date, and gives each kind its own icon tone. (*Added 2026-12-04, UI audit.*)
- **FR-MOB-003.20**: Horario picks a day with the same seven-column strip as Tareas, showing this week's dates and no week arrows (*decided 2026-12-04*). Cursos hides the period chooser when the year has one period, labels each course's average bar, and its period summary doesn't repeat the course rows' badges. (*Added 2026-12-04, UI audit.*)
- **FR-MOB-003.21**: *Más* is the family's menu (*decided 2026-12-04*; *amended 2026-12-28, FR .23: a grid in the bar instead of a page*): tiles for Tareas, Horario and Notificaciones (with its unread count) — Tareas and Horario open on the remembered child — a *Tienda* tile per store (STO-001 FR .23), *Cambiar colegio* when there is more than one school, and *Mi cuenta*, a page with the account details, *Cerrar sesión* and *Eliminar mi cuenta*. *Pagos* joins when FIN-001 ships (FR .12).
- **FR-MOB-003.22**: Inicio leads with *"Requiere tu atención"* (with its count, each alert marked by its tone), then a *Tareas* section: the pending work of every child (or the focused one) under *Vencidas*, *Hoy*, *Mañana* and *Esta semana*, each row with the child when there are several, the course, the kind and when it is due, opening the assignment; *Ver todas* opens Tareas. Handed-in, graded and exempt work, and work after this week, stay in Tareas. Overdue work shows both as the alert and item by item, which replaces FR .17's overdue rule (*decided 2026-12-04*). On the one-child view the section comes before the summary tiles and replaces *Próximas tareas y evaluaciones*.
- **FR-MOB-003.23**: The bottom tabs are a floating, rounded, see-through bar: the page scrolls behind it, and its last item can be scrolled clear of it. *Más* is a button that grows the same bar upwards into the grid of FR .21, with the tabs at its bottom; meanwhile only *Más* looks chosen, the page behind is dimmed and doesn't scroll, and the grid closes with *Más* again, a tap outside, a tile or a tab, any navigation, Escape or Android's back (which then does nothing else). (*Added 2026-12-28, approved mockups.*)

## 4. Business rules
- **BR-MOB-003.1**: Every list and screen applies the same visibility rules as the web: only linked children, only published grades, only channels whose audience includes the guardian, and finances only with `VIEW_FINANCIALS`.
- **BR-MOB-003.2**: Combined lists aggregate only organizations where the signed-in user has a linked child, and each item carries its organization, so nothing from another tenant can appear. The existing `GET channels` and `GET direct` already return the guardian's items across organizations (COM-003 §5).
  - *As built (S02):* channel and conversation summaries now include `organizationId`.
- **BR-MOB-003.3**: Students never see direct messages, and the app has no student experience in this release.
- **BR-MOB-003.4**: Offline is read-only. The cache is keyed by user and organization, cleared on sign-out, and never stores payment receipt images in the phone's gallery.
- **BR-MOB-003.5**: Replies, confirmations and read marks are saved only on the server. An action that fails is shown as failed and can be retried, and nothing is queued behind the user's back.
- **BR-MOB-003.6**: Rows from different schools can look alike, so each item's school and child are always visible without opening it. (*Amended 2026-12-04, FR .18*: in Mensajes, the school's name is written only when the guardian has children at more than one school, and a channel's children only when they have more than one child; the crest on the avatar always shows the school.)
- **BR-MOB-003.7**: Cursos and the course detail show only courses the child is **actively enrolled** in (ACA-001 BR .15) and only **published** grades. Asking for a course the child isn't enrolled in answers **404** *"Curso no encontrado"*; asking for a child who isn't linked to the caller answers **403** (BR-HOM-001.9).
- **BR-MOB-003.8**: The period must be one of the child's school year (school overrides included, `loadSchoolPeriods`). Any other `periodId` answers **404** *"Periodo no encontrado"*. Without `periodId` the current period applies; a school with no periods gets an empty Cursos with *"Tu colegio aún no tiene periodos"*.
- **BR-MOB-003.9**: A message or reply is sent only when the guardian presses *Enviar*. While it is being sent the button is busy; if it fails, the text stays in the box with *"No se pudo enviar. Intenta de nuevo."* (BR .5). The server's refusals are shown as it words them: a closed conversation (*"Esta conversación está cerrada"*, no box shown), a channel without parent replies (no *Responder*), a teacher who stopped accepting messages (*"Este docente no recibe mensajes nuevos de acudientes"*), a school without a handler (*Personal de la escuela* isn't offered).

- **BR-MOB-003.11**: An assignment's page shows only an assignment of a course the child is actively enrolled in **and** due for the child's group; anything else answers **404** *"Tarea no encontrada"* (a child who isn't linked to the caller: **403**, BR .7). The child's submitted file opens through a short-lived link made for that guardian and that child's submission only; the guardian can't see other students' submissions.
- **BR-MOB-003.12**: The calendar's week must fall within the child's school year (BR .8). Another week answers **404** *"Semana fuera del año escolar"*, and the strip doesn't move past the year's first and last weeks.

- **BR-MOB-003.10**: A guardian gets an in-app notification (*decided 2026-12-03*) when:
  - a teacher or the school's office writes in their conversation (*Mensaje de Tomás Docente* / *Mensaje de la escuela*; the school inbox never names who answered, COM-004 BR .14). Later messages update the unread one rather than adding more;
  - a post in a channel whose audience includes them asks to confirm reading (COM-003 FR .8);
  - their child is marked absent or late in a class, once per record and status;
  - a published grade has their child's score, once per grade and child (scores saved while the grade is a draft notify when it is published).

  Nobody is notified of their own action. Each notification records its school, its child (when there is one) and where it leads. These are made on the server, so the web's notifications page lists them too. Push for them, and per-type settings, are MOB-002.

- **BR-MOB-003.13**: A notification that isn't about one child names its organization's school when the organization has only one, as one about a child does. When the organization runs several schools, it keeps the organization's name. (*Added and decided 2026-12-04, S12.*)

## 5. Data
- No new tables. Reads: `Parent`, `Student`, `Channel*`, `DirectConversation` and `DirectMessage`, `Notification`, grade and schedule models, and the finance models for FR .12.
- `Notification` gains `organizationId`, `studentId` and `link` (a web path with `?org=`, MOB-004 FR .2), all nullable, for BR .6 and FR .10 (S05). Older notifications have none.
- Tenancy: scoped per signed-in user through the `Parent` profiles that link them to children; each organization's data is filtered by its own `organizationId`.
- The offline cache lives only on the phone, in the app's web storage, per user and organization (S06).

## 6. API surface
Reused as is: the endpoints behind the web parent pages (`home`, `parent`, `communication/channels`, `communication/direct`, `communication/unread`, `notifications`, schedule and progress endpoints) and the existing `POST` calls for replies, confirmations and read marks.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/home/parent/attention?child=all` *(new, only if needed)* | Alerts for all linked children in one call, if the per-child calls prove too chatty on a phone | `VIEW_GRADES` | .1 |
| `GET …?since=<cursor>` *(new parameter, from [MOB-002](MOB-002-notifications-and-live-updates.md))* | Catch up after a gap (*not needed by S06: screens reload whole once back online*) | existing | .11 |
| `GET /api/v1/notifications` *(S05: each item adds `school`, `student`, `link`)*; `PATCH …/:id/read`, `PATCH …/read` | The guardian's notifications across schools, and read marks | signed in; always the caller's own | .10 |
| `GET /api/v1/home/parent/child/:studentId/courses?periodId=` *(new, S04)* | One child's courses for a period, with averages, bands and work counts, the school year's periods and the scale | `VIEW_GRADES` + linked child | .9 |
| `GET /api/v1/home/parent/child/:studentId/courses/:courseId?periodId=` *(new, S04)* | One course's detail: teacher, weekly times, average, attendance, entregas, assignments, published grades | `VIEW_GRADES` + linked child + enrolled course | .13 |
| `GET /api/v1/home/parent/child/:studentId/assignments/:assignmentId` *(new, S08)* | One assignment for the child: course, teacher, type, due date for the child's group, details, status, submission, published score | `VIEW_GRADES` + linked child + enrolled course + the child's group | .15 |
| `GET /api/v1/home/parent/child/:studentId/assignments/:assignmentId/submission-file` *(new, S08)* | A short-lived download link to the child's submitted file | same as above | .15 |
| `GET /api/v1/home/parent/child/:studentId/work?week=YYYY-MM-DD` *(new, S09)* | The child's assignments due in that week (its Monday; default the current week), plus the last 7 days' overdue ones on the current week, and the school year's first and last weeks | `VIEW_GRADES` + linked child | .16 |

Responses are untyped in the generated OpenAPI client (see `docs/api-clients.md`), so mobile keeps using hand-written data-access services, as the web does. Any slice that touches a controller adds the response types.

## 7. UX
- Bottom tabs, as in the design: **Inicio · Cursos · Mensajes · Pagos · Más**. *Pagos* arrives with FIN-001 (FR .12); until then the bar has four tabs. Horario (FR .8) and Notificaciones (FR .10) open from *Más* and from Inicio; their slices decide the exact entry point (Horario: *Horario de clases* on Inicio's one-child view and in Mi cuenta, S07; Notificaciones: the bell on the top bar, on every screen, S05). (*Amended 2026-12-03*: the earlier plan had *Horario* and *Notificaciones* as tabs.)
- The bar floats over the page as translucent glass, and *Más* opens in it as a grid of tiles instead of a screen (*amended 2026-12-28*, FR .23); *Mi cuenta* is one of the tiles.
- As in the design (*amended 2026-12-03*): only Inicio has the top bar with the school and the bell; the other screens start with their own title. Lists run edge to edge (no side margin or rounded corners), while summary cards keep them. The course detail has a header in the course's color, with the teacher's card over its edge.
- Mensajes, compact (*amended 2026-12-03*): rows are three lines (title and time; who or what it is about, and the school; the preview and the unread count), with the school's crest on the avatar. A conversation or channel opens under one sticky bar (back, avatar, name, context); messages are grouped by day. A channel's row names the children that put the guardian in it (BR .6).
- A course's channel lives in the course (*amended 2026-12-03*): the course detail has a *Canal* tab, with its unread count, showing the course's channels for that child (posts, confirmations, replies, as in Mensajes); the channel's row in Mensajes opens it there.
- Each section loads on its own with a skeleton and an inline *"Reintentar"* on error, as in FR-HOM-001.3.
- Pull to refresh on lists. Large touch targets, text that follows the system font size, and screen-reader labels.
- States: empty, loading, error, offline, no permission.
- Design-system components: the existing `libs/ui` primitives and tokens, with no raw palette colors.

## 8. Non-functional
- **Accessibility:** works with large system text and screen readers.
- **Privacy:** minors' data. The app doesn't keep screenshots in the cache, and nothing personal goes to logs or crash reports.
- **Performance (proposal):** Inicio shows its first section within 2 seconds on a warm start with a normal connection.
- **i18n:** Spanish.

## 9. Out of scope
- Teacher and student experiences: [MOB-006](MOB-006-teacher-mobile-experience.md) and [MOB-007](MOB-007-student-mobile-experience.md). Staff and admins stay on the web.
- Automatic translation of messages (not present on the web either).
- Attachments in messages, scheduling, quizzes and assignments' submission.
- In the design, but not in the product: materials attached to an assignment (files and links), group work, and a late-acceptance window. An assignment has only its instructions (FR .15); attaching materials would be a teacher-side (ASM) feature first.
- Handing in an assignment from the app (it is the student's, not the guardian's).
- Tablet layouts, widgets.

## 10. Open questions
- [x] Home and inbox open on all schools together, with a filter. **Decided (2026-12-01).**
- [x] HOM-001 BR .9 opens the parent home on a default child. Do we keep *Todos los hijos* as the mobile default? **Built as decided in the plan (2026-12-01): Inicio opens on Todos**, then on the remembered choice (FR .3). The web keeps BR-HOM-001.9.
- [x] Can a guardian start a conversation with a teacher or the school inbox (COM-004) from the app in the first release, or only reply? **Yes, as on the web (decided 2026-12-03): FR .14, built in S03.**
- [x] Does the child's attendance get its own screen, or only the Inicio KPI? **Per course, in the course detail's Asistencia tab (FR .13, 2026-12-03).** A whole-day attendance screen is not planned.
- [ ] The design's period switcher has an **Año** option. The product has no year average yet (HOM-001 averages are per period): is it the mean of the period averages, or of all the year's grades? *Deferred: S04 ships periods only.*
- [ ] Is a single `attention?child=all` endpoint needed, or are the existing per-child calls fast enough? *S01 uses one call per child; measure on a real phone before deciding.*
- [x] What counts as "recent" for the offline cache (how many messages and how old)? **The newest 50 messages or posts of each conversation or channel, loaded in the last 30 days; all cleared on sign-out (decided 2026-12-03, S06).**

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-003-S01](../slices/MOB-003-S01-inicio.md) | Inicio for guardians: Todos los hijos plus one child | .1 .2 .3 | Done |
| [MOB-003-S02](../slices/MOB-003-S02-mensajes.md) | Mensajes: one list across schools, read channels, confirm reading | .4 .5 .7 | Done |
| [MOB-003-S03](../slices/MOB-003-S03-responder.md) | Reply in channels and conversations, and write to a teacher or the school | .5 .6 .14 | Merged (one combined e2e rerun pending) |
| [MOB-003-S04](../slices/MOB-003-S04-cursos.md) | Cursos: each child's courses for a period, and a course's detail | .9 .13 | Done |
| [MOB-003-S05](../slices/MOB-003-S05-notificaciones.md) | Notification center, and what notifies a guardian | .10 · BR .10 | In progress |
| [MOB-003-S06](../slices/MOB-003-S06-offline.md) | Offline reading | .11 · BR .4 | In progress |
| [MOB-003-S07](../slices/MOB-003-S07-horario.md) | Horario per child | .8 | Done |
| [MOB-003-S08](../slices/MOB-003-S08-tarea.md) | An assignment's page, with the child's submission | .15 · BR .11 | Shipped |
| [MOB-003-S09](../slices/MOB-003-S09-calendario-tareas.md) | Tareas: one child's assignments week by week | .16 · BR .12 | Shipped |
| [MOB-003-S10](../slices/MOB-003-S10-inicio-una-vez.md) | Inicio says each thing once | .17 | Done |
| [MOB-003-S11](../slices/MOB-003-S11-personas-y-conversaciones.md) | People have faces, conversations get the whole screen | .18 | Done |
| [MOB-003-S12](../slices/MOB-003-S12-notificaciones-por-dia.md) | Notificaciones: a way back, grouped by day | .19 · BR .13 | Done |
| [MOB-003-S13](../slices/MOB-003-S13-dias-y-cursos.md) | One day strip, and a calmer Cursos | .20 | Done |
| [MOB-003-S14](../slices/MOB-003-S14-mas-menu-familiar.md) | Más is the family's menu | .21 | Done |
| [MOB-003-S15](../slices/MOB-003-S15-inicio-tareas.md) | Inicio puts the week's work up front | .22 | Done |
| [MOB-003-S16](../slices/MOB-003-S16-mas-grid.md) | A floating bar, and Más as a grid | .23 · .21 | In review |
| FIN-001 (new slice) | Parent finance pages inside the app | .12 | Proposed |
