# COM-006 — Direct messages redesign: avatars, and flows that stay on the page

| | |
|---|---|
| **Status** | Done (S01–S07 merged, #232–#238) |
| **Context** | COM — Communication (see [capabilities](../capabilities.md#com-communication)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-08 |
| **Related** | Approved design: [Mensajes directos — rediseño con avatares, modales y bottom sheets](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND) (approved 2026-12-08) · Redesigns the UI of [COM-003](COM-003-channels-and-direct.md) direct messages and [COM-004](COM-004-parent-initiated-messages.md) (no rule of either changes) · Avatars resolve per [PPL-001](PPL-001-profile-access-and-photos.md) FR .9 · Sheets from [MOB-005](MOB-005-bottom-sheets.md) (**amends FR-MOB-005.15**) · Composer from [COM-005](COM-005-channels-redesign.md) FR .8 · Code: `apps/web-dashboard/src/app/communication/direct.ts`, `apps/mobile/src/app/messages/{messages,direct-view,new-message,new-message-sheet,row-avatar}.ts`, `libs/ui/.../components/{avatar,sheet,option-row}.ts`, `libs/ui/.../patterns/recipient-sheet.ts`, `libs/shared/src/lib/communication.ts`, `apps/dashboard-backend/src/app/communication/` |

## 1. Problem & outcome
Direct messages work (COM-003, COM-004), but the 2026-12-08 review found two problems:

1. **Nobody has a face.** On the web, a conversation row is a name and a preview line; the thread shows names only. Rows for two parents of the same group, or two teachers of the same child, look alike. Teachers and students already have official photos (PPL-001), and adults may have `User.image`, but `CommPerson` carries only `id` and `name`, so neither client can show them. The phone shows initials on its rows but no photo, and nothing in the thread.
2. **Small actions leave the page or push the conversation away.** On the web, *Preferencias* sends a teacher to `/profile/teacher`; *Nuevo mensaje* replaces the open conversation with a long form (child, recipient and message stacked); *Reportar conversación* unfolds a form in the header. On the phone, *Escribir* picks the recipient in a sheet and then jumps to a full-screen composer (`/messages/new`, FR-MOB-005.15), and there is no way to see who a conversation is with, or to report it.

After this ships:

- Every person in direct messages shows their **avatar**: the photo when the viewer may see it, else initials on the person's colour. The school inbox shows the **school's crest**, never the handler's face. Each row also shows the **student** it is about as a small avatar.
- On the web, the list and the open conversation stay side by side. **Detalles** opens a collapsible side panel; **Nuevo mensaje**, **Preferencias** and **Reportar** open in a dialog. The only navigation is opening a conversation.
- On the phone, **Escribir** chooses the child and the recipient and writes the first message **in the same sheet**; **Detalles** and **Reportar** open in a sheet from the conversation's bar.

**Success metric:** in a usability check with five guardians and three teachers, each starts a conversation, reports one and (teachers) changes their office hours without leaving the Mensajes screen, and identifies "which conversation is about which child" from the list alone in under 5 seconds. Secondary: no rise in conversations reported or closed within 10 minutes of being started (wrong recipient), against the current page.

## 2. Personas & access
No new permission. Everything reuses COM-003 and COM-004.

| Persona | Can | Permission | Scope |
|---|---|---|---|
| Teacher | See avatars in the list and thread; open *Detalles*; start a conversation and change *Preferencias* in a dialog; report in a dialog | `COMMUNICATION_DIRECT` | Own conversations; parents of their students (BR-COM-003.8) |
| School admin, office staff (`STAFF`) | The same for their direct conversations (no *Preferencias*: teachers only, COM-004 FR .5) | `COMMUNICATION_DIRECT` | Organization (BR-COM-003.8, COM-004 Q10) |
| Parent (web and phone) | See avatars; start a conversation in a dialog (web) or a sheet (phone); open *Detalles* and report | `COMMUNICATION_DIRECT` | Linked children, across organizations |
| Student | Nothing: students never see direct messages (BR-COM-003.7) | — | — |

## 3. Functional requirements

### Avatars
- **FR-COM-006.1**: Every person shown in direct messages has an avatar (`ui-avatar` on the web, `mob-row-avatar` and `ui-avatar` on the phone): the conversation row, the conversation header, the first message of each run of messages from the other side, *Detalles*, and the recipient rows of *Nuevo mensaje*. The avatar resolves as BR .1. The caller's own messages show no avatar.
- **FR-COM-006.2**: A conversation about a student shows that student's avatar, small, on the corner of the row's avatar, and as a chip *"Sobre {student} · {group}"* in the header. Rows without a student show none.
- **FR-COM-006.3**: For a parent, an inbox conversation (`SCHOOL_INBOX`) shows the school's crest (logo, else the school's initials on its colour, square) wherever the counterpart's avatar would be (BR .2).
- **FR-COM-006.4**: When a photo fails to load, the avatar shows the initials on the person's colour, without a broken image.

### Web: one page
- **FR-COM-006.5**: At ≥ 1024 px the list and the open conversation stay side by side. Choosing a row changes the conversation and the address (`/communication/direct/:id`) without reloading the list. Below 1024 px, the list and the conversation alternate on the same routes, as today.
- **FR-COM-006.6**: The list has a search box (*"Buscar acudiente o estudiante"* for staff, *"Buscar docente o asunto"* for parents), filtering the loaded rows by counterpart, student or subject, ignoring accents and case, and a segmented filter **Todas · Sin leer · Por responder** with counts. *Por responder* counts conversations whose last message is from the counterpart (`lastFromCounterpart`).
- **FR-COM-006.7**: The conversation header has **Detalles** (`aria-expanded`), which opens and closes a side panel (300 px, on the right of the thread; below 1024 px it opens as a sheet, BR .4). The panel shows the counterpart's large avatar and name, their label (BR .5), and folding sections (`<details>`): **Sobre** (the student's avatar, name, group and level, and, for staff, *"Tus cursos con {student}: …"*), **Conversación** (who started it and when, the number of messages), and *Horario de atención* for parents writing to a teacher. At the bottom, **Reportar conversación**. The panel remembers whether it was open per user (local storage) and starts open at ≥ 1280 px.
- **FR-COM-006.8**: **Reportar conversación** opens a dialog: *"¿Qué pasó?"* with *Lenguaje inapropiado*, *Acoso o amenazas* and *Otro motivo*, an optional *"Cuéntanos más"* (required for *Otro motivo*), the line *"La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre."*, and *Cancelar* / *Enviar reporte*. Sending reports it as FR-COM-003.20 (BR .6); the dialog closes and the header shows *Reportada*. A reported conversation shows no report button.
- **FR-COM-006.9**: For teachers, **Preferencias** in the page header opens a dialog with *"Recibir mensajes de acudientes"* (switch, with its explanation) and *Horario de atención* (≤ 120 characters), *Cancelar* / *Guardar*. It reads and saves the same fields through `GET/PUT direct/preferences` (COM-004 FR .5 .6); the teacher's own form keeps them too (PPL-003 FR .11), so both places show the same values (Q5). The page no longer links to `/profile/teacher` for them.
- **FR-COM-006.10**: **Nuevo mensaje** opens a dialog (600 px) with folding steps, each showing a one-line summary with *Cambiar* once done:
  - **Parent:** 1. *¿Sobre quién?* (child pills with avatar, skipped with one child) · 2. *¿A quién?* (*Escuela*: *Personal de la escuela* with the crest and *"pagos, documentos, horarios, transporte…"*; *Docentes de {grupo}*: avatar, name, course chips, *Consejero/a de …*, *Atiende: {horario}*) · 3. *Mensaje* (for the school: *Categoría* as pills and *Asunto*; then the message). Picking a recipient folds step 2 and opens step 3.
  - **Staff:** 1. *¿A quién?* (search a student by name, then pick one of their guardians, each with avatar; COM-003 FR .12) · 2. *Mensaje*.
  The footer says what happens (*"Si ya hablaste con este docente sobre {child}, se abre esa conversación."* / *"Te responde el personal de la escuela, sin nombre propio."*), with *Cancelar* and *Enviar*, disabled until a recipient is picked and the required fields are filled. Sending starts or reopens the conversation (COM-003 FR .12, COM-004 FR .2 .7), closes the dialog and selects it in the list.
- **FR-COM-006.11**: Every dialog closes with its close button, *Cancelar*, Escape or the backdrop, returns focus to the control that opened it, and keeps the page behind as it was (BR .4).

### Phone
- **FR-COM-006.12**: Mensajes keeps one list of channels and direct conversations with its filters (FR-MOB-003.4, unchanged). Direct rows gain the avatars of FR .1–.3 (photo, not only initials); channel rows keep the level tile (BR-COM-005.7).
- **FR-COM-006.13**: **Escribir** opens the recipient sheet (FR-MOB-005.10–.14). Confirming a recipient (*"Escribir a {nombre}"*):
  - a teacher with a conversation about that child already: the sheet closes and that conversation opens, as today;
  - a new teacher conversation, or the school: the recipient list folds to one line (*Para · {avatar} {nombre} · Cambiar*) and the **message is written in the sheet**: *Atiende {horario}* when set; for the school, the category pills and *Asunto*; the message box; the line *"Solo lo ven tú y {nombre}."* / *"Te responde el personal de la escuela."*; and **Enviar** in the sheet's footer. Sending creates the conversation, closes the sheet and opens the conversation.
  This **amends FR-MOB-005.15**: the full-screen composer (`/messages/new`) is no longer used for a new conversation (BR .7).
- **FR-COM-006.14**: In a direct conversation, the bar (avatar, name, *"Sobre {child} · {label}"*) is a button that opens **Detalles** in a sheet (fit size): the large avatar, name and label, the child (*Sobre {child}*, group and school), *Horario de atención* when set, and **Reportar conversación**, which unfolds inside the same sheet (the reasons of FR .8 and the note) with *Enviar reporte* in the footer. Otherwise the footer has *Listo*.

## 4. Business rules
- **BR-COM-006.1**: **Avatar resolution** follows FR-PPL-001.9, decided on the server for the caller:
  - a **teacher**: their official photo (`Teacher.photoKey`), which the other participant of a conversation with them may see (BR-PPL-001.3; staff of the organization see it as today); else `User.image`; else initials on `User.color`;
  - a **parent or staff member**: `User.image`; else initials on `User.color`;
  - a **student**: their official photo only when the caller may see it: the student's guardians and admins always, teachers and other staff only with consent *Autorizado* (BR-PPL-001.8, `seesUnconsentedPhoto`); else initials on `User.color` of the student's user, or a colour derived from the student id when there is none.
  A photo URL is never sent to a caller who may not see it: the field is `null`, and the UI shows initials.
- **BR-COM-006.2**: **The school inbox stays anonymous.** For a parent, every staff side of a `SCHOOL_INBOX` conversation carries the school's logo and name, never a handler's photo, `image` or colour (BR-COM-004.14). Tests assert that no handler `imageUrl` reaches a parent payload. Staff see handlers' avatars as resolved by BR .1.
- **BR-COM-006.3**: **Photo URLs** are the short-lived signed URLs the profile-photos services already issue (PPL-001 §6). They are resolved in one batch per response (one query for the page's teachers, one for its students, one for its users), never per row. The phone's offline cache keeps the last response; an expired URL falls back to initials (FR .4) until the next refresh.
- **BR-COM-006.4**: **What changes the route.** Only opening a conversation changes the address. *Detalles*, *Nuevo mensaje*, *Preferencias* and *Reportar* change no route and survive no reload. On the web they use `ui-sheet` (MOB-005 FR .1–.5), which is a bottom sheet below 640 px and a centred dialog at 640 px and wider, except the *Detalles* side panel at ≥ 1024 px. Closing a dialog with a typed but unsent message keeps the draft in memory until the page is left, and restores it when the same recipient is picked again; there is no confirmation prompt (Q1).
- **BR-COM-006.5**: **The counterpart's label** is computed on the server: for a parent writing to a teacher, *"Consejero/a de {grupo}"* first when it applies, then the courses the teacher teaches the child (as COM-004 FR .1); for staff, *"Acudiente · {school}"*; for the inbox, the category. It is plain text, at most 80 characters, cut with *"…"*.
- **BR-COM-006.6**: **Report reason.** The dialog sends the existing `POST direct/:id/report` with `reason` = the chosen option's label, followed by `": "` and the text when there is one (≤ 500 characters, as today). *Otro motivo* without text keeps *Enviar reporte* disabled. All of BR-COM-003.14 applies unchanged. Reporting on the phone uses the same endpoint (no change to who may report).
- **BR-COM-006.7**: **First message in the sheet** (phone). Sending uses the calls `/messages/new` makes today (`POST direct/teachers`, `POST direct/inbox`) with the same validation and messages (BR-COM-004.1–.5, .12, BR-MOB-005.1). If sending fails, the sheet stays open with the draft and the error above the footer. Without a connection *Enviar* is disabled with *"Sin conexión: podrás hacerlo cuando vuelvas a tener señal."* (FR-MOB-005.16). The `/messages/new` route redirects to Mensajes with the sheet open (as `?escribir=1` does today).
- **BR-COM-006.8**: **Colours** are tokens only (BR-DSG-001.4): the person's `User.color` maps to the avatar palette (`CHILD_COLORS` in `libs/ui`); `accent` only for unread and *Por responder*; *Leído* in `success`; the report action in `danger`. No raw palette colour in a component.

## 5. Data
- **No migration.** Photos, `User.image` and `User.color` exist (PPL-001).
- `CommPerson` (`libs/shared/src/lib/communication.ts`) gains `imageUrl: string | null` and `color: string | null`, set by BR .1 and `null` where not resolved. `SCHOOL_STAFF` keeps both `null`.
- `DirectConversationSummary` gains `counterpartLabel: string | null` (BR .5); `student` gains `group: string | null`, `imageUrl: string | null`, `color: string | null`; `school` gains `logoUrl: string | null` and `primaryColor: string | null`.
- `DirectConversationDetail` gains `startedBy: 'ME' | 'COUNTERPART'`, `startedAt` and `messageCount` for *Detalles*; and, for staff, `studentCourses: string[]` (the caller's courses with the student, BR-COM-003.8).
- `DirectTeacher` (COM-004 FR .1) gains `imageUrl` and `color`. The staff recipients (`GET direct/recipients`) gain them for each student and guardian.
- Tenancy unchanged: every read is scoped as COM-003 §5 and COM-004 §5. Photo visibility is decided per caller (BR .1, .2).

## 6. API surface
All under `/api/v1/communication`. No new endpoint; existing ones gain the fields of §5.

| Method & path | Change | Permission | FRs |
|---|---|---|---|
| `GET direct` | Avatars, student, school crest, `counterpartLabel` | `COMMUNICATION_DIRECT` | .1–.3 .6 .12 |
| `GET direct/:id` | The same, plus `startedBy`, `startedAt`, `messageCount`, `studentCourses` | `COMMUNICATION_DIRECT` | .7 .14 |
| `GET direct/teachers?studentId=` · `GET direct/recipients?q=` | Avatars for teachers, students and guardians | `COMMUNICATION_DIRECT` | .10 .13 |
| `POST direct/:id/report` | Unchanged; now also called from the phone | `COMMUNICATION_DIRECT` | .8 .14 |
| `GET/PUT direct/preferences` | Unchanged; now called from the web dialog | `COMMUNICATION_DIRECT` (teachers) | .9 |

Events / side effects: none new.

## 7. UX
- Design: the [approved canvas](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND): 1 teacher inbox with *Detalles* and the *Reportar* / *Preferencias* dialogs, 2 parent *Nuevo mensaje* dialog, 3 phone list, 4 phone *Nuevo mensaje* sheet, 5 phone conversation with the *Detalles* sheet. Every artboard is interactive in Play.
- Components: `ui-avatar` (with `src`), `ui-sheet`, `ui-option-row`, `ui-tabs` (pill), `lib-composer` (reply size, COM-005 FR .8), `ui-recipient-sheet` (gains the in-sheet message step), `mob-row-avatar` (gains `imageUrl` from the API). New in `libs/ui`, with Storybook stories: **`ui-step-disclosure`** (a folding step: number, title, summary, *Cambiar*; states open, done, pending, disabled), and **`ui-person-row`** (avatar with an optional corner avatar, title, subtitle, preview, time, unread badge), used by the web list, the phone list and *Nuevo mensaje*.
- Avatar sizes: 32 thread · 40 web list · 44 recipient rows · 48 phone list · 64 web *Detalles* · 72 phone *Detalles*. Corner avatar 20 (web) / 22 (phone) with a 2 px `surface` ring.
- Thread: the counterpart's avatar and name only on the first message of a run; *"{hora} · Leído"* under the caller's last read message; day separators (*Hoy*, *Ayer*, date).
- States: list loading (skeleton rows with avatar circles), error with *Reintentar*, empty (*"Aún no hay conversaciones."*), no match (*"Ninguna conversación coincide con «{q}»"*), filter empty (*"Nada sin leer"*, *"Nada por responder"*), closed conversation (banner of FR-COM-004.4, no composer), reported (*Reportada* badge).
- Copy is Spanish; long names wrap to two lines in *Detalles* and recipient rows, and cut with an ellipsis in list rows.

## 8. Non-functional
- **Privacy:** photos of minors follow PPL-001 BR .7 .8 on the server; never trust the client to hide them. The inbox anonymity test (BR .2) covers list, detail and recipient payloads. Message bodies stay out of logs (COM-003 §8).
- **Accessibility:** avatars are decorative (`aria-hidden`; the name is next to them); *Detalles* is a button with `aria-expanded` and `aria-controls`; sections are `<details>`/`<summary>`; dialogs and sheets trap focus and return it (FR .11); steps are buttons with `aria-expanded`; targets ≥ 44 px on phones; WCAG 2.2 AA.
- **Performance:** `GET direct` p95 ≤ 400 ms for 50 conversations with avatars (three batched lookups, BR .3); dialogs open from loaded data within one frame, except the recipients of a child not loaded yet.
- **Mobile:** the phone app ships the avatar fields and the in-sheet first message in the same release as the API; older app builds ignore the new fields.

## 9. Out of scope
- The handlers' *Bandeja de la escuela* page (`/communication/inbox`): it gets avatars and the same dialogs in a later slice or FRD (Q3).
- The teacher phone app (MOB-006): it reuses these components in its own slices (FR-MOB-006.12).
- Uploading or changing photos (PPL-001), attachments, group messages, typing indicators, real-time updates beyond MOB-002.
- Channels: unchanged (COM-005).

## 10. Open questions
- [x] **Q1 — Unsent draft on close.** Closing *Nuevo mensaje* (web) or the sheet (phone) with text typed. **Decided (2026-12-08):** keep it in memory until the page is left, and restore it when the same recipient is picked again; no confirmation prompt.
- [x] **Q2 — Parent's own photo.** Parents have only `User.image` (set by sign-in providers); there is no way to upload one. **Decided (2026-12-08):** use it when present, initials otherwise; a parent photo upload is not part of this FRD.
- [x] **Q3 — Inbox page.** Should *Bandeja de la escuela* get the same treatment now? **Decided (2026-12-08):** not in this FRD; a follow-up slice after S04 reuses `ui-person-row` and the dialogs.
- [x] **Q4 — Report reasons.** The three options (*Lenguaje inapropiado*, *Acoso o amenazas*, *Otro motivo*) are stored as text in `reason`. **Decided (2026-12-08):** keep them as text; a `reasonCode` column only if admins ask to filter by it.
- [x] **Q5 — Where teachers edit their message preferences.** Today the page links to `/profile/teacher` so they are edited in one place (PPL-003 FR .11). **Decided (2026-12-08):** a *Preferencias* dialog on the page (FR .9), and the profile form keeps the same fields; both use the same stored values.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [COM-006-S01](../slices/COM-006-S01-avatars-web.md) | Avatars in direct messages on the web (API fields, list, header, thread, corner student avatar, inbox crest) | .1–.4, BR .1–.3 .8 | Done (#232) |
| [COM-006-S02](../slices/COM-006-S02-avatars-phone.md) | Avatars in the phone app (rows, bar, thread, recipient sheet) | .1–.4 .12, BR .3 | Done (#233) |
| [COM-006-S03](../slices/COM-006-S03-web-list.md) | Web list search and *Todas · Sin leer · Por responder*; `ui-person-row` | .5 .6 | Done (#234) |
| [COM-006-S04](../slices/COM-006-S04-web-details-dialogs.md) | Web *Detalles* side panel, *Reportar* dialog, *Preferencias* dialog | .7–.9 .11, BR .4–.6 | Done (#235) |
| [COM-006-S05](../slices/COM-006-S05-web-new-message.md) | Web *Nuevo mensaje* dialog with folding steps (parent and staff); `ui-step-disclosure` | .10 .11, BR .4 | Done (#236) |
| [COM-006-S06](../slices/COM-006-S06-phone-sheet-message.md) | Phone: first message written in the recipient sheet; `/messages/new` retired (amends FR-MOB-005.15) | .13, BR .7 | Done (#237) |
| [COM-006-S07](../slices/COM-006-S07-phone-details-sheet.md) | Phone: *Detalles* sheet with *Reportar* inside | .14, BR .4 .6 | Done (#238) |
