# COM-006-S04 — Web: Detalles side panel, Reportar and Preferencias dialogs

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) |
| **Implements** | FR-COM-006.7 .8 .9 .11; BR-COM-006.4 .5 .6 .8 |
| **Status** | Done (#235) |
| **Branch** | `claude/zealous-gates-xh7g8d` |
| **Estimate** | 3–4 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboard 1 |

## User-visible outcome
"As a teacher or a parent, I see who I am talking to and what the conversation is about in a side panel, I report a conversation from a dialog, and (teachers) I change my office hours in a dialog, all without the page changing underneath me."

## Acceptance criteria
```gherkin
Scenario: Detalles panel @FR-COM-006.7
  Given Marta's conversation with Tomás about Sofía is open at 1400 px
  Then the header has a "Detalles" button with aria-expanded "true" and aria-controls
  And a 300 px panel sits to the right of the thread with a 64 px avatar, the name and the label "Acudiente · Colegio San Agustín"
  And "Sobre" shows Sofía's avatar, name and group, and "Tus cursos con Sofía Herrera: Ciencias, Matemáticas"
  And "Conversación" says "Iniciada por ti el {fecha}" and "12 mensajes"
  When he presses "Detalles"
  Then the panel closes and aria-expanded is "false"
  And the next visit, on any conversation, keeps it closed

Scenario: Detalles remembers per user @FR-COM-006.7
  Given nothing is stored for the user
  Then the panel starts open at 1280 px and wider, and closed below
  And a stored choice wins over the width

Scenario: Detalles below 1024 px @FR-COM-006.7 @BR-COM-006.4
  Given a window of 800 px
  When she presses "Detalles"
  Then the same content opens in a sheet over the conversation, and nothing is stored

Scenario: parent's view @FR-COM-006.7 @BR-COM-006.5
  Given Paula writes to Tomás, who is the homeroom teacher of 6.° A and teaches Ciencias
  Then the label reads "Consejero/a de 6.° A, Ciencias"
  And "Horario de atención" shows his hours when he has set them
  And "Iniciada por Tomás Rivas el {fecha}" when he began it

Scenario: school inbox stays anonymous @FR-COM-006.7 @BR-COM-006.2
  Given Paula's conversation with the school's inbox
  Then Detalles shows the school's crest and name, the category as the label and "Iniciada por la escuela" when staff began it
  And no handler is named

Scenario: Reportar @FR-COM-006.8 @BR-COM-006.6
  When she presses "Reportar conversación" in Detalles
  Then a dialog opens with "¿Qué pasó?": Lenguaje inapropiado, Acoso o amenazas, Otro motivo
  And "Enviar reporte" is disabled until a reason is chosen, and for "Otro motivo" until "Cuéntanos más" has text (500 characters at most)
  And the note "La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre." shows
  When she chooses "Otro motivo", writes "Tono inadecuado" and sends
  Then the report is stored as "Otro motivo: Tono inadecuado", the dialog closes, the address does not change
  And the header shows "Reportada" and "Reportar conversación" is gone

Scenario: Preferencias @FR-COM-006.9
  Given a teacher on Mensajes directos
  When he presses "Preferencias"
  Then a dialog shows "Recibir mensajes de acudientes" with its explanation and "Horario de atención" (120 characters at most) with the stored values
  And "Guardar" saves them, closes the dialog and shows a toast, without leaving the page
  And his profile form shows the same office hours

Scenario: every dialog closes and returns focus @FR-COM-006.11
  Then each dialog closes with its close button, "Cancelar", Escape or the backdrop
  And focus returns to the control that opened it
  And the list, the selected conversation and a half-typed reply are as they were
```

## Implementation notes
- **API, no migration and no new endpoint.** `GET direct` and `GET direct/:id` gain `counterpartLabel`; the detail gains `startedBy`, `startedAt`, `messageCount` and `studentCourses` (shared types, all required).
  - **`startedBy`** compares `DirectConversation.startedById` with the caller (`'ME'` / `'COUNTERPART'`). **Legacy rows** (`startedById` null, from before COM-004) fall back to the sender of the earliest message, one small query made only in that case; with no message either, staff are taken as the starter (before COM-004 only staff started conversations). In a parent's inbox conversation a staff starter is only `'COUNTERPART'`: no handler is named or looked up (BR .2).
  - **`messageCount`** is a `count`, not `messages.length`, which is capped at `MAX_MESSAGES` (200).
  - **`studentCourses`** is one query for a teacher with a student on the conversation: the courses whose teacher is the caller and whose active roster (`ACTIVE_ENROLLMENT`) holds the student. `[]` for admins, staff without a teacher record, parents, and conversations without a student.
- **Label rules** (`direct-labels.ts`, BR .5), plain text, at most 80 characters, cut with `…`:
  - Parent viewing a teacher: *"Consejero/a de {grupo}"* first, only when the teacher is the child's homeroom teacher (`ClassGroup.teacherId`), then the courses that teacher teaches the child (active enrollment, by name), joined with `", "`. It is the rule of `teachers()` **without** its `acceptsParentMessages` filter: a teacher who stopped accepting new messages still has a label in the conversations that exist. `null` when neither applies (no group match, no course).
  - Staff viewing a parent: *"Acudiente · {escuela}"* with the school of the conversation's student; *"Acudiente"* when there is no student. A long school name is cut, never the prefix.
  - Parent's inbox: the category name (or `null`); no staff lookup.
  - **Batched**: `list()` computes every label with at most two queries (teachers of the page by user, then their courses with the page's students), however many rows; the group and school come with the conversation include. No photo logic runs here (labels are text only; the photo guard spec still passes).
- **Web: one component per concern.** `direct-details.ts` (content: avatar 64, name, label, `<details open>` sections *Sobre*, *Conversación*, *Horario de atención*, *Reportar conversación* in `danger`, or the *Reportada* badge), `direct-report-dialog.ts`, `direct-preferences-dialog.ts`, all on `ui-sheet` (BR .4: a bottom sheet below 640 px, a centred dialog above). `Avatar` gains size 64.
- **Panel placement and the 1024–1279 px decision.** The panel is a third sibling of the list and the thread in the flex row. With the app shell's sidebar at 256 px the thread at 1024 px is about 400 px wide before the panel, and about 85 px with it; at 1280 px about 340 px (the rail, 72 px, is the default and gives about 520). So **from 1280 px the panel sits beside the thread; between 1024 and 1279 px it overlays the thread's right edge** (`absolute`, same 300 px, with a shadow) instead of squeezing it. Below 1024 px there is no panel: *Detalles* opens an `expandable` sheet whose content exists only while it is open.
- **Remembering.** `skooltrak.direct.details.{userId}` in `localStorage` (`'1'` / `'0'`, try/catch), written only when the user toggles the panel at ≥ 1024 px. Without a stored value the panel starts open at ≥ 1280 px. The sheet below 1024 px is never stored.
- **Reportar.** The dialog limits the free text to **500 characters** (BR .6) while the server DTO keeps `@MaxLength(1000)`, so `label + ": " + text` (longest label 20 characters) always fits. The old inline form is gone. A failure shows the error in the dialog and keeps it open. The dialog is opened from the panel (or from the *Detalles* sheet: one dialog on top of the other, Escape closes the top one).
- **Preferencias.** The button stays in the list column's toolbar (`data-testid="preferences-button"`, replacing `preferences-link`); the page header's one action is *Nuevo mensaje* and a menu item would lose focus return (its menu closes). The dialog reads `GET direct/preferences` each time it opens and saves with `PUT direct/preferences` (`CommunicationApi.directPreferences` / `updateDirectPreferences`). Copy: switch *"Recibir mensajes de acudientes"* with *"Si lo apagas, solo podrán responder a mensajes tuyos. Las conversaciones abiertas siguen."*; *Horario de atención*, hint *"Máximo 120 caracteres. Solo informativo."*, placeholder *"Ej: Lunes y miércoles 3:00 pm"*. The profile form (`PATCH /teachers/me`, same columns) is unchanged and keeps its own wording (Q5).
- **Focus return (FR .11).** `ui-sheet` already returned focus to the element focused when it opened; no change was needed there, and the web specs check it for both dialogs. One case is added on the page: after a successful report the opener (the report button) no longer exists, so focus goes to *Detalles* (or to the *Detalles* sheet's close button).
- The student's **level** is not part of the payload (§5 lists only the group), so *Sobre* shows avatar, name and group.

## Layers touched
- [x] Prisma: none (no migration). Nest: `direct.service.ts`, `direct-labels.ts`. OpenAPI: none (the direct endpoints return the shared interfaces).
- [x] `libs/shared`: `communication.ts` (`counterpartLabel`, `startedBy`, `startedAt`, `messageCount`, `studentCourses`).
- [x] `libs/ui`: `Avatar` size 64 (+ story, spec).
- [x] Web (`apps/web-dashboard`): `communication/direct.ts`, `direct-details.ts`, `direct-report-dialog.ts`, `direct-preferences-dialog.ts`, `communication-api.ts`.
- [x] Tests: Jest (`direct-labels.spec.ts`, `direct-details.spec.ts`; fixtures of the direct specs); Vitest (`direct-details.spec.ts`, `direct.spec.ts` fixtures, `avatar.spec.ts`); Playwright `direct-reports.after.spec.ts`, `direct.after.spec.ts` (`@FR-COM-006.7`, `.8`, `.9`, `.11`).

## Out of scope for this slice
- *Nuevo mensaje* dialog (S05), the phone's *Detalles* sheet and first-message sheet (S06, S07), the handlers' inbox page.
- A `reasonCode` column for report reasons (Q4): reasons stay text.

## Done checklist
- [x] Acceptance criteria pass: Jest and Vitest; the two Playwright specs in the full e2e suite (447 passed, 1 conditional skip)
- [x] No migration, no new endpoint; labels computed in a constant number of queries
- [x] Tokens only (`danger` for the report action); sections are `<details>`/`<summary>`; the Detalles button has `aria-expanded` and `aria-controls`
- [x] FRD slice table + `capabilities.md` updated
