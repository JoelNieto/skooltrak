# COM-006-S06 — Phone: the first message is written in the recipient sheet; /messages/new retired

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) · amends [MOB-005](../frd/MOB-005-bottom-sheets.md) FR .15 |
| **Implements** | FR-COM-006.13; BR-COM-006.7 .4 (Q1 drafts) .8 |
| **Status** | In review |
| **Branch** | `claude/zealous-gates-xh7g8d` |
| **Estimate** | 2–3 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboard 4 |
| **Depends on** | [MOB-005-S03](MOB-005-S03-recipient-sheet.md) (the sheet), [COM-006-S02](COM-006-S02-avatars-phone.md) (avatars in the sheet), [COM-006-S05](COM-006-S05-web-new-message.md) (the web's draft keys) |

## User-visible outcome
"From *Escribir* I pick the child and the teacher, the list folds to one line and I write right there, in the same sheet. I don't land on a separate page, and if I close it by mistake my text is still there when I pick the same person again."

## Acceptance criteria
```gherkin
Scenario: a new teacher conversation is written in the sheet @FR-COM-006.13
  Given Paula has no conversation with Tomás about Beto
  When she opens "Escribir", chooses Beto and Tomás, and presses "Escribir a Tomás Docente"
  Then the sheet stays open and the list folds to one line "Para · {avatar} Tomás Docente · Cambiar"
  And "Atiende {horario}" shows when he has hours
  And "Mensaje" is focused, with the line "Solo lo ven tú y Tomás Docente."
  And the footer button is "Enviar", disabled until the message has text

Scenario: sending @FR-COM-006.13 @BR-COM-006.7
  When she presses "Enviar"
  Then the conversation is created (POST direct/teachers), the sheet closes and the conversation opens at /messages/direct/:id
  And a failure keeps the sheet open with her text and the server's words above the button (a 4xx), or "No se pudo enviar. Intenta de nuevo."

Scenario: a conversation about that child already exists @FR-COM-006.13
  Given Paula and Tomás already talk about Ana
  When she presses "Escribir a Tomás Docente" for Ana
  Then the sheet closes and that conversation opens

Scenario: the school @FR-COM-006.13 @BR-COM-006.7
  When she chooses "Personal de la escuela" and presses "Escribir a la escuela"
  Then the sheet folds to "Para · Personal de la escuela · {escuela}" with "Categoría" as radio pills in the school's order, "Asunto" and "Mensaje"
  And the line "Te responde el personal de la escuela."
  And "Enviar" is disabled until a category, a subject of 3 to 120 characters and a message are set

Scenario: Cambiar @FR-COM-006.13
  Given she typed a message to Tomás
  When she presses "Cambiar"
  Then the list is back with Tomás still chosen, and "Escribir a Tomás Docente" brings the text back

Scenario: no connection @FR-COM-006.13 @BR-COM-006.7
  When she is offline in the write step
  Then "Enviar" is disabled with "Sin conexión: podrás hacerlo cuando vuelvas a tener señal."

Scenario: unsent text is kept per recipient @BR-COM-006.4
  Given she typed to Tomás about Ana and closed the sheet
  When she opens "Escribir" again and chooses Tomás about Ana
  Then the message is back; with another teacher, another child or the school it is empty
  And a sent message clears it, and there is no confirmation prompt

Scenario: an assignment's "Escribir" @FR-COM-006.13
  Given Paula is on an assignment of Tomás's course
  When she presses "Escribir"
  Then Mensajes opens with the sheet on that child and Tomás, straight to "Sobre la tarea «{título}»: " in the box

Scenario: the retired address @BR-COM-006.7
  When /messages/new (with or without ?forChild=&toTeacher=&about=) is opened
  Then it redirects to Mensajes, which opens the sheet as above
```

## Implementation notes
- **`ui-recipient-sheet` stays presentational.** New inputs `phase` (`'choose' | 'write'`, owned by the app), `error`, `sendDisabled`, `sending`; new outputs `changeRecipient` (*Cambiar*) and `send` (*Enviar*). In `write` the Sobre pills and the list are replaced by one line (*Para*, the chosen recipient's avatar and name, *Cambiar* as a 44 px button), then the app's fields projected with `[uiRecipientMessage]`; the footer shows the `error` (`role="alert"`, `data-testid="recipient-error"`), the offline note and **Enviar** (`data-testid="recipient-send"`, busy while sending, disabled offline). **Behaviour change:** `confirm` no longer closes the sheet; the parent decides (the pattern's spec and stories were updated; the demo story closes or switches to `write`). The error sits at the top of the footer, not in the scrolling body, so it is on screen whatever the keyboard does.
- **`mob-new-message-sheet`** owns the write step: `phase`, `target` (child and recipient), `body`, `subject`, `categoryId`, `sending`, `failed`. The fields are projected: *Atiende {horario}* (teacher with hours), for the school the category pills (`uiChip radio` in a `uiOptionGroup`, so the arrows choose; 44 px) and *Asunto*, the *Mensaje* box with `[mobMention]="{ studentId }"` (the `#` sheet of ACA-003-S07 opens over it), and the who-sees line (*"Solo lo ven tú y {nombre}."* / *"Te responde el personal de la escuela."*). The box takes focus when the step opens. A school's categories come with `direct/schools` and are kept per child next to the recipients.
- **The existing-conversation check** is the old composer's, moved to `messages/first-message.ts` (`existingTeacherConversation`: `GET direct`, kind `TEACHER`, same teacher and child; a failed list counts as "none" and the send reports what is wrong), run on *Escribir a …* for a teacher, **unless an `about` note is pending** for that teacher (as before: sending reopens one, COM-004 FR .2). `canSendFirst` and `sendFirstMessage` (the two POSTs, `direct/teachers` and `direct/inbox`, the 3 to 120 character subject, the trimmed body) live there too; nothing is duplicated.
- **Drafts (Q1)**: `NewMessageDrafts` (`messages/new-message-drafts.ts`, `providedIn: 'root'`), an in-memory `Map`, keyed as the web's dialog keys it: `teacher:{userId}:{childId}`, `school:{schoolId}:{childId}` (with the category and the subject). Saved when the sheet closes by any route or on *Cambiar*; restored when the same recipient is chosen again; removed when empty or after a successful send. **Scope:** the web's draft lives "until the page is left"; the phone has no page to leave, so the store lives for the **app session** and Mensajes and a course's teacher card (both mount the sheet) share it. It is never written to disk. No confirmation prompt. A body that is only the assignment note is not a draft.
- **Retiring `/messages/new`**: the `NewMessage` page, its spec and the full-screen case in `isFullScreen` are gone. The route is a `redirectTo` function to `/messages?escribir=1` that **carries** `forChild`, `toTeacher` and `about` when present (and drops the rest, `toSchool` included: a school has no pre-chosen state in the sheet). Mensajes reads `escribir`, `forChild`, `toTeacher` and `about`, opens the sheet, cleans all four from the address (`replaceUrl`) and keeps what they said in a `preset` signal until the sheet closes, so the sheet still starts on the child and teacher once the address is clean. The assignment's *Escribir* now links to `/messages?escribir=1&forChild=&toTeacher=&about=` directly (MOB-003-S08), so there is no redirect hop.
- **The about note**: with `about` and `toTeacher` the sheet goes straight to the write step once that child's list is loaded (the choose step shows its skeleton meanwhile), the box starting with *"Sobre la tarea «{título}»: "*. If the teacher is no longer in the list (stopped accepting parent messages), the write step shows *"Este docente no recibe mensajes nuevos de acudientes."* with no box; *Cambiar* returns to the list (BR-MOB-005.1). A refusal at send time shows the server's words above the button.
- Sending calls `Haptics.success()` / `error()` as the old composer did; success navigates to `/messages/direct/:id` as a normal navigation (back returns to Mensajes), not `replaceUrl`.

## Layers touched
- [x] Prisma: none. Nest: none. OpenAPI: none (same endpoints as before).
- [x] `libs/ui`: `patterns/recipient-sheet.ts` (write phase), spec, stories (`Write`, `WriteSchool`, `WriteError`, `WriteOffline`).
- [x] Phone (`apps/mobile`): `messages/new-message-sheet.ts`, `messages/first-message.ts`, `messages/new-message-drafts.ts`, `messages/messages.ts`, `courses/assignment.ts`, `app.routes.ts`, `family/family-shell.ts`; deleted `messages/new-message.ts`.
- [x] Tests: Vitest (`recipient-sheet.spec.ts`, `new-message-sheet.spec.ts`, `messages.spec.ts`, `app.routes.spec.ts`, `assignment.spec.ts`, `family-shell.spec.ts`; the old composer's ten tests were ported to the sheet); Playwright `mobile/recipient-sheet.spec.ts`, `compose.after.spec.ts` (new teacher conversation, school), `assignment.spec.ts`.

## Out of scope for this slice
- *Detalles* in a sheet with *Reportar* inside (S07); the web.
- Making the sheet taller when the keyboard opens (it stays *expandable*, half height until dragged).

## Done checklist
- [x] Acceptance criteria pass: unit specs and the full e2e suite (450 passed, 1 conditional skip)
- [x] Vitest and lint pass for `mobile`, `ui`, `shared`, `web-dashboard`; `nx build mobile` passes
- [x] Tokens only; *Cambiar*, pills and *Enviar* are at least 44 px; the error is `role="alert"`; focus moves to the message box
- [x] No migration, no new endpoint
- [x] FRD slice table, MOB-005 FR .15 and `capabilities.md` updated
