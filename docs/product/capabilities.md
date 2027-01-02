# Capability map

Each bounded context has a code, the code that implements it, and its capabilities. The **FRD** column links to the spec. `—` means the capability exists in code but has no FRD yet. Write one (as-is) the first time you change it.

Status: **Live** = in code and reachable in the app · **Partial** = in code with known gaps · **Planned** = agreed but not built · **Legacy** = being replaced.

---

## IAM: Identity & Access
Code: `libs/auth` (better-auth, guards, users, roles, permissions, organizations), `apps/web-dashboard/src/app/auth`, `…/onboarding`

| Capability | Status | FRD |
|---|---|---|
| Email/password login, JWT + session | Live | — |
| Magic-link login | Live | — |
| Sign-up with email verification | Live | — |
| Password reset | Live | — |
| Invitations (accept invitation) | Live | — |
| Onboarding: choose path → join school / create school / connect child | Live (create school is being replaced by IAM-001) | — (see `docs/onboarding.md`) |
| Organization onboarding by invitation: platform admin creates the org and invites its admin from web-admin; invitation status and setup progress in the console; self-service org creation removed | Planned | [IAM-001](frd/IAM-001-org-invitation-onboarding.md) |
| Join requests & approval | Live | — |
| Roles & permissions management | Live | — |
| API authentication by default (deny-by-default guard) | Live | — |
| Per-endpoint permission + tenant scoping on all controllers | Partial | — |

## SET: School Setup
Code: `schools`, `periods`, `degrees`, `study-plans`, `subjects`, `class-groups`, `groups-schedules`; `web-dashboard` `/schools`, `/study-plans`, `/degrees`, `/subjects`, `/groups`, `/onboarding/setup`

| Capability | Status | FRD |
|---|---|---|
| Schools (create, edit, branding/theme) | Live | — |
| Academic periods: global per year (admin console, grouped by year); a school on another calendar (e.g. American, Aug–Jun) uses its own periods per year — add, edit, delete; existing grades move with it (school page → Periodos); likewise habits and aptitudes (school page → Hábitos) | Live | — |
| Degrees & study plans (fees moved to FIN-001) | Live | — |
| Subjects | Live | — |
| Class groups | Live | — |
| Weekly group schedules | Live | — |
| School setup wizard | Live | — |

## PPL: People
Code: `students`, `teachers`, `parents`, `imports`; routes `/students`, `/teachers`, `/parents`, `/imports`, `/verify-student`, `/verify-parent`

| Capability | Status | FRD |
|---|---|---|
| Student records, enrolment code | Live | — |
| Teacher records | Live | — |
| Profile access by role: each profile section returned per role, permission and relationship (teachers only open their own students); sensitive-read log; official student and teacher photos with guardian image consent and photo proposals | Shipped (S01 profile sections by role, teachers only open their own students; S02 health, guardian-contact and staff-private permissions, scoped teacher profile, sensitive-read log, guardians open their children's teachers, teacher self-edit; S03 official photos; S04 image consent; S05 guardian photo proposals; S06 student initials in channels) | [PPL-001](frd/PPL-001-profile-access-and-photos.md) |
| Student profile and form redesign: role-aware header, stats and tabs; sectioned form; preferred name, student code, optional phone and names; emergency-contact list; structured health with classroom alerts; learning supports; guardian change requests | Shipped (S01 role-aware profile layout and stats; S02 identity and enrollment fields, student code, sectioned form; S03 emergency-contact list; S04 structured health and classroom alerts; S05 learning supports; S06 households shared across schools; S07 guardian change requests and review queue) | [PPL-002](frd/PPL-002-student-profile-and-form.md) |
| Teacher profile and form redesign: public card for families, staff and HR views; title, bio, education; private details split out; teacher self-edit | Shipped (S01 private record, private endpoints and colleague birthday opt-in; S02 profile layout with family-scoped courses; S03 title, education, employee code and sectioned admin form with role guards; S04 self form at /profile/teacher and Ver como familia; S05 load stats for admins and the teacher) | [PPL-003](frd/PPL-003-teacher-profile-and-form.md) |
| Parent ↔ student linking (multi-school) | Live | — |
| Bulk CSV import (dry run → commit) | Live | — |
| Class-group history per student | Live | — |

## ACA: Academics
Code: `courses`, `assignments`, `assignment-submissions`, `quizzes`, `files`

| Capability | Status | FRD |
|---|---|---|
| Courses (per study plan) | Live | — |
| Course list smart filters (admin list and staff *Cursos*): grade, plan, subject, teacher (*Sin docente*), area chips, *Necesitan atención* chips with counts, student count column, view kept in the URL | Shipped (S01 filter by grade, plan, subject and teacher, S02 area and *Necesitan atención* chips with counts and the student count column, S03 filters, sort and page kept in the URL, S04 the same filters on the staff *Cursos* grid) | [ACA-002](frd/ACA-002-admin-course-filters.md) |
| Course experience: colored course cards with progress, course page with assignments/grades/participants | Shipped (color and icon S01, roster S11, students' *Mis cursos* cards with schedule, teacher and period average S02, next delivery, progress and stats row S03, subject areas and filter chips S04, the same view for parents per child S05, course page header, Resumen and Asignaciones with access limited to the course's people S06, Calificaciones with category bars S07, Participantes S08, teachers set color, icon or cover photo S09, admins add and remove students on a course S12, the homeroom teacher's read-only Cursos de {grupo} S13, staff cards with area chip and course name S14; course channels on the course page S15, unread badges on Mis cursos S16, "Preguntar en el curso" S17, channels read and written inside the course S18–S19, "por responder" S20, assignment Q&A channels in the course S21; in review: Q&A channels in Mis cursos counts S22) | [ACA-001](frd/ACA-001-course-experience.md) |
| Assignments & submissions | Live (work reads *Calificada · n* / *Exenta* once its linked grade is published, ACA-001-S10) | — |
| Assignment keys (`MAT7-12`): shown next to the title, open by key, found in search and ⌘K; mention an assignment in channel posts, replies, direct and inbox messages, shown as a chip per reader | Partial (S01 keys, S02 web mentions, S03 `#` suggestions in web composers and S04 chips in the mobile app shipped in #200; S05 find by key in *Asignaciones* and ⌘K and S07 the `#` sheet in the mobile composer built, awaiting review; S06 deferred) | [ACA-003](frd/ACA-003-assignment-keys-and-mentions.md) |
| Quizzes: write, schedule per group, take once, grade, send to the gradebook | Live (writing, scheduling, taking, automatic and written grading, results, scores to the gradebook, quizzes on the homes, in the course and in notifications, another chance or more time for one student, and sharing a quiz with the teachers of the school). Rebuilt from scratch in ACA-004: S01 to S10 done | [ACA-004](frd/ACA-004-quizzes.md) |
| Files & sharing (user / school / group / course) | Live | — |

## ASM: Assessment
Code: `grade-metrics`, `grade-buckets`, `grades`, `student-grades`, `grade-report`, `habit-metrics`, `habit-evaluations`

| Capability | Status | FRD |
|---|---|---|
| Grade metrics & buckets (weighting) | Live | — |
| Grades: create, publish, notify | Live | — |
| Student grades with revision history | Live | — |
| Teacher gradebook | Live (gradebook grid on the course tab and `/teacher/gradebook` (ASM-001-S02); scores are typed into and saved from the grid (S03); columns are published from it, and changes to published scores need a reason and are kept in each cell's history (S04); `EX` excuses a student from a grade (S05); a column can be linked to one of the course's assignments (S06); students are found by name or cédula and the view exports as CSV (S07); homeroom teachers are alerted to published scores below the pass mark (S08); grade endpoints scoped by role, organization and ownership in ASM-001-S01; one bucket-weighted average everywhere in ASM-001-S09) | [ASM-001](frd/ASM-001-teacher-gradebook.md) |
| Grade report per student | Live | — |
| Habit metrics & evaluations | Live | — |
| Unpublished-grades reminder (cron) | Live | — |
| Period and school-year closure: per-school period states (*Abierto*, *En revisión*, *Cerrado*), teachers locked out after the grace days, admins close and reopen periods with a checklist; year-closure wizard freezes each student's results, promotes students not in recovery and rolls the school to the next year, then settles recovery (premedia and media, up to 3 failed courses, results entered by administration); past years read from the frozen records | Planned (FRD Ready; S01 Ready) | [ASM-002](frd/ASM-002-period-and-year-closure.md) |

## ATT: Attendance
Code: `attendance`; routes `/student/attendance`, `/attendance-reporting`; teachers take it from their home page and a course's attendance tab

| Capability | Status | FRD |
|---|---|---|
| Attendance sessions & records | Live | — |
| Attendance reporting | Live | — |

## COM: Communication
Code: `communication` (REST `/v1/communication/channels`, `/v1/communication/direct`); routes `/communication/channels`, `/communication/direct`

| Capability | Status | FRD |
|---|---|---|
| Channels at org / school / plan / group / course level, with read counts and read confirmations | Shipped (assignment Q&A channels S02, *por responder* for managers S03); in review: reporting direct conversations S04, email reminders for unconfirmed posts S05 | [COM-003](frd/COM-003-channels-and-direct.md) |
| Direct messages staff ↔ parents | Shipped (on mobile, staff messages push to the parent's phone: MOB-002-S01 server side in progress) | [COM-003](frd/COM-003-channels-and-direct.md) |
| Channel-post urgency (*Emergencia*, *Importante*, *Rutina*) and push to the mobile app; COM-003's "no push, the UI polls" no longer holds for mobile (amended by MOB-002) | Planned (MOB-002-S02) | [MOB-002](frd/MOB-002-notifications-and-live-updates.md) |
| Parents start direct messages with their children's teachers; teachers can opt out and show office hours | In review (COM-004-S01, S07) | [COM-004](frd/COM-004-parent-initiated-messages.md) |
| School inbox (*Personal de la escuela*): parents ask general questions, office staff take, assign, answer and resolve them | Partial (in review: S02 write, answer, handlers per school; S03 take, assign and reassign with history; S04 resolve/reopen and the parent's status; S05 per-handler unread, sidebar badge and admin-home tile; S06 categories (admin-managed, parent picks one, filter, auto-assign); S08 admins invite office staff) | [COM-004](frd/COM-004-parent-initiated-messages.md) |
| Assignment mentions in messages (`#MAT7-12` → chip with the title, only for readers who may see it; typing `#` in a web composer lists assignments to pick) | Partial (web chips, `#` suggestions and chips in the mobile app shipped in #200; the `#` sheet in the mobile composer built, awaiting review) | [ACA-003](frd/ACA-003-assignment-keys-and-mentions.md) |
| Channels redesign: list grouped by level with filters, one composer with formatted text, per-post reading meters, home previews with in-place confirmation | In progress (S01, S02 done; S03 + S04 in review #218, S05 #219, S06 #220, S07 #221, S10 #222) | [COM-005](frd/COM-005-channels-redesign.md) |
| Direct messages redesign: avatars (photo or initials, child on the corner, school crest for the inbox), web dialogs and side panel instead of page jumps, first message and *Detalles* in bottom sheets on the phone | Done (S01 done #232; S02 done #233; S03 done #234; S04 web *Detalles* panel and *Reportar* / *Preferencias* dialogs done #235; S05 web *Nuevo mensaje* dialog with folding steps done #236; S06 phone first message written in the recipient sheet, `/messages/new` retired, done #237; S07 phone *Detalles* sheet from the conversation bar with *Reportar* inside, done #238) | [COM-006](frd/COM-006-direct-messages-redesign.md) |
| Broadcasts, v2 threads, chats, legacy messages, newsletters | Removed (replaced by COM-003) | [COM-002](frd/COM-002-broadcasts.md) |

## FIN: Finance
Code: `finance` (REST `/v1/finance`); routes `/financial-module` (staff), `/parent/finances` (guardians)

| Capability | Status | FRD |
|---|---|---|
| Family accounts (one per school and family), manual charges, guardian Estado de cuenta | Live (S01) | [FIN-001](frd/FIN-001-financing-module.md) |
| Fee catalog, assignments and charge generation | Live (S02) | [FIN-001](frd/FIN-001-financing-module.md) |
| Offline payments (Transferencia/ACH, Yappy) and receipts | Live (S03) | [FIN-001](frd/FIN-001-financing-module.md) |
| Family checkout (mock card) | Live (S04) | [FIN-001](frd/FIN-001-financing-module.md) |
| Void payments and cancel charges | In review (S05) | [FIN-001](frd/FIN-001-financing-module.md) |
| Saldo a favor, discounts & scholarships, late fees, reminders, morosidad | Planned (S06–S12; store orders in the ledger moved to STO-001-S09) | [FIN-001](frd/FIN-001-financing-module.md) |
| Legacy charges, payment registration, study-plan tuition and enrolment costs, student balance | Removed (FIN-001-S01) | — |

## STO: School Store
Code: `store`; routes `/store`, `/store/:schoolSlug`

| Capability | Status | FRD |
|---|---|---|
| Public catalogue (categories, products, variants) | Shipped (S07; digital products S10) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Cart & orders | Shipped (S16; buying for a child S08) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Store admin (products, order status) | Shipped (orders board S04, S17, S18, S20; Resumen S13, S19; products S05, S06, S14, S15) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Store switch per school (Tiendas page, on/off, families only see open stores) | Shipped (S01) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Activation assistant, draft/open/pause, settings and link | Shipped (S02) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Store managers per school (`OPERATE_STORE`) | Shipped (S03) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Buy for a child, classroom delivery or pickup with a code, charge to the family account, digital tickets | Shipped (S08–S10, S20) | [STO-001](frd/STO-001-school-store-revamp.md) |
| Store in the family app | Shipped (browsing and Mis pedidos S11; buying S12) | [STO-001](frd/STO-001-school-store-revamp.md) |

## HOM: Home dashboards
Read-only views that combine data from the other contexts into one home per persona. HOM owns no data of its own.
Code: `home` (planned); `web-dashboard` `/home` → `home.ts`, `teacher-home.ts`, `student-home.ts`, `parent-home.ts`

| Capability | Status | FRD |
|---|---|---|
| Teacher home (my day, pending, week, attention) | Partial (HOM-001 S01–S03 in review; redesign *Tu día*: S13 now/next card and track in review, S14 "Para hoy" and numbers ready; quiz rows done in ACA-004-S08; habit row blocked by Q11) | [HOM-001](frd/HOM-001-persona-home-dashboards.md) |
| Student home (today, work, progress) | Partial (HOM-001 S04–S05 in review; quizzes done in ACA-004-S08; habits publishing waits for Q11) | [HOM-001](frd/HOM-001-persona-home-dashboards.md) |
| Parent home (per-child alerts, progress, account) | Partial (HOM-001 S06–S07 in review) | [HOM-001](frd/HOM-001-persona-home-dashboards.md) |
| School admin home (attention, KPIs, academics, finance, reach) | Partial (HOM-001 S08 in review; redesign *La jornada*: S11–S12 shipped; S09–S10 proposed) | [HOM-001](frd/HOM-001-persona-home-dashboards.md) |

## MOB: Mobile app
One Skooltrak app for iOS and Android, for every school. Guardians first; every other role sees a web-only screen in this release. Technical plan: [`.kilo/plans/mobile-architecture.md`](../../.kilo/plans/mobile-architecture.md).
Code: `apps/mobile` (Angular + Capacitor 8; native projects in `apps/mobile/android`, `apps/mobile/ios`; Capgo live updates planned), `libs/mobile-platform` (planned); backend: bearer sessions in `libs/auth`, `dashboard-backend` `push` module and `me/*` endpoints

| Capability | Status | FRD |
|---|---|---|
| One Skooltrak app for iOS and Android: sign in, choose school, web-only screen for other roles, updates without the store, account deletion | Partial (in review: S01 sign in/out, secure storage and web-only screen; S02 school picker with the school's branding; in progress: S03 Capgo live updates, verified on an iPhone; done: S04 delete my account; planned: S05 store builds; done: S06 fresh data on return, pull to refresh, Android back and 44-point taps, S07 swipe back on iOS, S08 screen transitions, S09 pressed states, S10 lists, reloads, choices and badges that settle in, S11 smoother conversations, S12 haptics (iOS), from the 2026-12-04 motion audit; in review: S13 pages that stretch past their ends) | [MOB-001](frd/MOB-001-mobile-app-foundation.md) |
| Push notifications by urgency (emergency, important, routine), daily 6 pm digest, mute per school and type, live updates while the app is open | Partial (S01 in progress: server side done; app logic built, native push plugin paused until Firebase is set up) | [MOB-002](frd/MOB-002-notifications-and-live-updates.md) |
| Family experience: Inicio across children, Mensajes across schools, Cursos per child (grades, work, attendance), schedule, notifications, offline reading | Partial (done: S01 Inicio with *Todos los hijos*, one-child view and the tabs; S02 Mensajes across schools, read and confirm channel posts, read conversations; S03 replies and writing to a teacher or the school; S04 Cursos and course detail; S07 Horario per child; S08 an assignment's page; S09 Tareas week by week; S10–S14, fixes from the 2026-12-04 UI audit (Inicio says each thing once, teachers' faces and full-screen conversations, Notificaciones by day, one day strip and a calmer Cursos, Más as the family's menu); S15 Inicio puts the week's work up front; in review: S16 a floating see-through tab bar that grows into the Más grid; in progress: S05 notification center (messages, posts to confirm, absences and lateness, published grades), S06 offline reading of what was last loaded) | [MOB-003](frd/MOB-003-family-mobile-experience.md) |
| Deep links from emails, notifications and shared links, with the organization in the link | Partial (in review: S01 one link builder with `?org=`, used by every email and the push payload; planned: S02 open in the app, S03 sign-in / no-access) | [MOB-004](frd/MOB-004-deep-links.md) |
| Bottom sheets for choosing a child and a message's recipient; new `libs/ui` sheet, option row, avatar and selector pill, with Storybook stories | Partial (done: S01 `libs/ui` primitives, S02 the child switcher in a sheet on Inicio, Cursos, Tareas and Horario; in review: S03 *Escribir* picks the child and the recipient in a sheet; the first message is now written in that sheet and the full-screen composer is retired — COM-006-S06, FR-MOB-005.15 amended — MOB-005 is done once S03 merges) | [MOB-005](frd/MOB-005-bottom-sheets.md) |
| Teacher experience: Hoy, attendance, schedule, channels and family messages, quick grading of one column, submissions to review | Planned (Draft; S01 Hoy first) | [MOB-006](frd/MOB-006-teacher-mobile-experience.md) |
| Student experience (not PK): Hoy, work week by week and hand-ins, grades, attendance, schedule, channels; no direct messages | Planned (Draft; S01 Hoy first; store age rating to decide) | [MOB-007](frd/MOB-007-student-mobile-experience.md) |
| Parent finance pages inside the app | Planned (slice to add to FIN-001) | [FIN-001](frd/FIN-001-financing-module.md) |

## DSG: Design system
The look shared by every app: tokens, type, colour, school branding and the shared components. Owns no data.
Code: `libs/ui` (`styles/theme.css`, components), `libs/shared/src/lib/school-colors.ts`; consumers `apps/web-dashboard`, `apps/web-admin`, `apps/mobile`

| Capability | Status | FRD |
|---|---|---|
| Tokens (surfaces, ink, lines, action, status, course colours), type scale, dark theme, contrast floors | Live | — |
| Drag-and-drop reordering (`ui-sortable-list` on `@angular/cdk/drag-drop`, keyboard and touch), for store categories, product sizes, emergency contacts and health items | Planned (plan: `.kilo/plans/ui-sortable-list.md`) | — |
| A more premium look: own palette, tabular numbers, sentence-case labels, school colour ramps, quieter family-app rows, avatar switcher, summary course header, inset grouped lists, web tables, page headers, ⌘K | Partial (done: S01 tuned palette and numbers that line up, S02 school colours as a ramp, S03 quiet Inicio alerts with child avatars, S04 choose a child by avatar, S05 a course page that summarises, S06 inset grouped lists, one chip per row, S07 web tables, S08 page headers; in progress: S09 ⌘K command palette, from the 2026-12-05 design review) | [DSG-001](frd/DSG-001-premium-visual-pass.md) |

## LOC: Localization
The language and formats every app uses. Cuts across the other contexts, like DSG.
Code: `libs/auth` (user and organization language, emails), `apps/web-dashboard`, `apps/mobile`, `libs/ui`, `libs/shared` (translations in `apps/web-dashboard/src/app/core/i18n`; copy not translated yet is hard-coded in Spanish)

| Capability | Status | FRD |
|---|---|---|
| Interface in Spanish or English: organization default set by the school admin, own choice per user, ES / EN switch on signed-out pages; screens, API errors, notifications, emails, pushes and exports follow it; web first, then mobile; `web-admin` stays in Spanish | Partial (S01 choose English in my profile, app frame and profile page translated: live; S02 organization default: live; S03 shared components, dates and money: live; S04 API errors, first part (sign-in, permissions, forms): live; S05 signed-out pages: live; S06 in-app notifications: live; S07 account and invitation emails: live; S08 grade, reminder and store emails: merged; S09 guardian screens: live; S10 student screens: live; S11 onboarding for families and students: merged; S12 channels, direct messages and school inbox: merged; S13 family finances, checkout and receipt: merged; S14 store for buyers: live; S15 teacher home, gradebook and attendance: live; S16 course page, assignments, quizzes, files, groups and the group’s schedule: merged; S17–S27 proposed) | [LOC-001](frd/LOC-001-interface-language.md) |

## PLT: Platform Administration
Code: `apps/web-admin`, `apps/admin-backend`

| Capability | Status | FRD |
|---|---|---|
| Organizations management | Live | — |
| Global users, roles, permissions | Live | — |
| Global grade/habit metrics, periods, subjects (periods grouped by year; schools can replace periods and habits with their own) | Live | — |
| Restrict admin API to `SYSADMIN` | Live | — |
