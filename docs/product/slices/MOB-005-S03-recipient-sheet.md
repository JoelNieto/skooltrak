# MOB-005-S03 — *Escribir* picks the child and the recipient in a sheet, then opens the composer

| | |
|---|---|
| **FRD** | [MOB-005](../frd/MOB-005-bottom-sheets.md) |
| **Implements** | FR-MOB-005.10, .11, .12, .13, .14, .15, .16 · BR-MOB-005.1, .4 (the pattern's colours) |
| **Status** | In review |
| **Branch** | `claude/sleepy-hopper-2d2qye` |
| **Estimate** | 2 days |
| **Depends on** | [MOB-005-S01](MOB-005-S01-sheet-primitives.md) (`ui-sheet`, `ui-option-row`, `ui-avatar`), [MOB-005-S02](MOB-005-S02-child-switcher-sheet.md) (the first `patterns/` component and the story kit) |

> **Superseded by [COM-006-S06](COM-006-S06-phone-sheet-message.md):** the full-screen composer (`/messages/new`, `new-message.ts`) described below is retired; the first message is written in the sheet and the old address redirects to Mensajes. What follows is the history of this slice.

## User-visible outcome
As Paula, I tap *Escribir* in Mensajes, or on a course's teacher card, and a sheet titled *"Nuevo mensaje"* opens. With two or more children it starts with **Sobre**: one pill per child, on the child Inicio last showed. Under it I see that child's teachers (what they teach, when they take visitors) and, if the school's inbox has a handler, *Personal de la escuela*. I pick one, the button reads *"Escribir a Tomás Docente"*, and a full-screen composer opens with them in its bar. From the teacher card the child and the teacher are already chosen, so it is one tap more.

Decided 2026-12-07 (the FRD's open question): the search appears with **more than eight** recipients.

## Acceptance criteria
```gherkin
Scenario: Escribir in Mensajes opens the sheet
  When Paula taps "Escribir" in Mensajes
  Then a sheet titled "Nuevo mensaje" opens at half height and can be dragged to full height
  And nothing was requested before she tapped

Scenario: Sobre
  Given Paula has more than one child
  Then the sheet starts with "Sobre" and one pill per child with their avatar and first name, at least 44 px tall
  And the chosen pill is the child Inicio remembered, else the default child, else the first
  And under the pills it names the chosen child's group and school
  Given she has one child
  Then there is no "Sobre" row

Scenario: the teacher card
  Given Paula is on Beto's Matemáticas course
  When she taps "Escribir" on the teacher card
  Then the sheet opens on Beto with the teacher already chosen
  And the button reads "Escribir a <teacher>" and is enabled

Scenario: who she can write to
  Then "Docentes de 7.° A" lists the child's teachers who accept parent messages
  And each shows initials, name, "Consejero/a de …" first when it applies then the courses they teach the child, and "Horario de atención: …" when set
  And "Escuela" lists "Personal de la escuela · <school>" with "Pagos, documentos, horarios, transporte…", only when that school's inbox has a handler

Scenario: one choice, then the button
  Given nobody is chosen
  Then the button reads "Escribir" and is disabled
  When she taps a teacher, or arrows to one and presses Space
  Then that row is the only one chosen and the button reads "Escribir a <name>"
  When she chooses the school it reads "Escribir a la escuela"

Scenario: another child
  Given a teacher is chosen for Ana
  When she taps Beto's pill
  Then Beto's recipients load once (skeleton rows meanwhile) and are kept while the sheet stays open
  And the chosen recipient is cleared unless the same person is in Beto's list

Scenario: search
  Given there are more than eight recipients
  Then a field "Buscar docente o materia" appears
  And typing filters teachers by name or course, ignoring accents and case ("matematicas" finds "Matemáticas")
  And with no match it says "Sin resultados para «…»."
  Given there are eight or fewer
  Then there is no search field

Scenario: confirming opens the composer
  When she taps "Escribir a <name>"
  Then the sheet closes and the composer opens full screen (no tab bar) with the recipient in its bar and "Sobre <child>" under it
  And back returns to Mensajes
  And what she typed is kept until she leaves the composer

Scenario: a conversation already exists
  Given Paula and Tomás already have a conversation about Ana
  When she confirms Tomás for Ana
  Then that conversation opens, with its box ready, instead of an empty composer

Scenario: a new teacher conversation
  Given there is none yet
  Then the composer is empty and the conversation is created when she sends the first message

Scenario: the school
  When she confirms the school
  Then the composer asks for a category and a subject as before

Scenario: the server refuses
  Given the teacher turned off parent messages after the list loaded
  When she sends
  Then the composer keeps her text and shows the server's words ("Este docente no recibe mensajes nuevos de acudientes")

Scenario: closing
  When she closes the sheet with "Cerrar", the backdrop, Escape or Android back
  Then nothing is sent, nothing opens, the choice is forgotten and focus returns to "Escribir"

Scenario: offline
  Given the phone has no connection
  Then "Escribir" still opens the sheet from what was loaded
  And the button is disabled with "Sin conexión: podrás hacerlo cuando vuelvas a tener señal."

Scenario: loading, error, empty
  Then while a child's recipients load the sheet shows skeleton rows and a disabled button
  And when they fail it says "No se pudieron cargar los destinatarios." with "Reintentar"
  And with nobody to write to it says "Por ahora no hay docentes ni personal de la escuela a quien escribir sobre este hijo."

Scenario: Storybook
  Given "Patterns / Recipient sheet"
  Then it has stories: Two children, teachers and school · One child · Teacher pre-chosen · Search, results and none · No recipients · Offline · Loading · Error
  And each runs at 390 × 844, in light and dark, with a school colour and at 200 % text
```

## Layers touched
- [x] `libs/ui/src/lib/ui/patterns/recipient-sheet.ts` (+ spec, stories): `ui-recipient-sheet`, presentational. Inputs `children` (id, name, group, school, colour index), `child` (two-way), `recipients` (id, kind `teacher` / `school`, name, courses, homeroomOf, officeHours), `recipient` (pre-chosen id), `state` (`ready` / `loading` / `error`), `offline`, `open` (two-way); outputs `confirm` (`{ childId, recipient }`), `retry`, `closed`. Built on `ui-sheet` (expandable, `uiSheetFooter`), `ui-option-row` (radio mode) in a `uiOptionGroup` (arrows choose, as a native radio group), `Chip` for **Sobre**, `ui-avatar`, `uiInput` for the search. Exported from `libs/ui/src/index.ts`; its stories are under `Patterns/Recipient sheet`.
- [x] `apps/mobile/src/app/messages/new-message-sheet.ts`: `mob-new-message-sheet` loads `GET home/parent/children` and, per child, `GET communication/direct/teachers?studentId=` and `GET communication/direct/schools?studentId=`; keeps them while the sheet is open (opening it again loads afresh); starts on `forChild`, else Inicio's remembered child, else the default, else the first; `toTeacher` pre-chooses; on confirm navigates to `/messages/new`.
- [x] `apps/mobile/src/app/messages/new-message.ts`: now the composer only. It reads `?forChild=` with `toTeacher=` or `toSchool=` (and `about=`), shows the recipient in `mob-thread-bar`, and keeps the send logic, category and subject, offline note and refusal text as they were.
- [x] Mensajes' *Escribir* and the course teacher card's *Escribir* are buttons that open the sheet.
- [x] Deleted `mob-child-switcher` (`home/child-switcher.ts` and its spec): nothing used it any more. `ALL_CHILDREN` and `HomeSelection` moved to `home/home-selection.ts`.
- [x] Tests: vitest for the pattern, the wrapper, the composer, Mensajes' button and the teacher card; Storybook `play` tests (choose by tap and keyboard, change child, search, button enabling, close keeps nothing); Playwright `recipient-sheet.spec.ts` (`@FR-MOB-005.10` to `.16`) and the updated `compose.after.spec.ts`, `people.spec.ts`, `assignment.spec.ts`.

## Decisions
- **Clearing the choice on another child is the pattern's job.** The pattern owns the chosen recipient (starting from `recipient` each time the sheet opens). When the list changes it keeps the choice only if that id is in the new list (the same teacher, same user id, teaches both children), otherwise clears it; while the list is loading it leaves it alone. The app only swaps lists.
- **Search threshold:** more than eight recipients (teachers and the school together), `RECIPIENT_SEARCH_THRESHOLD`.
- **Cache lifetime:** the lists live while the sheet is open; every opening reloads (a teacher may have turned messages off meanwhile). Offline, the app's saved GET responses (FR-MOB-003.11) answer, so the sheet still opens.
- **The route.** `/messages/new` stays, as the composer: `?forChild=&toTeacher=` or `?forChild=&toSchool=`. MOB-003-S08's *Escribir* on an assignment links to it with `forChild`, `toTeacher` and `about`, so it keeps working (straight to the composer with the note started, without looking for an existing conversation, as before: sending reopens one, COM-004 FR .2). A bare `/messages/new` goes to `/messages?escribir=1`, which opens the sheet.
- **Existing conversation:** the composer looks it up in `GET communication/direct` (kind `TEACHER`, same teacher and child) and replaces itself with `/messages/direct/:id`, so back returns to Mensajes. Closed conversations open read-only, as everywhere.
- **A teacher who stopped accepting messages** after the sheet loaded is caught twice: the composer reloads the teacher's data and says so (BR-MOB-005.1) when they are gone, and a refusal at send time shows the server's words and keeps the text.
- **Full screen:** `isFullScreen` now includes `/messages/new`, so the composer hides the tab bar as conversations do.

## Out of scope for this slice
- Writing to several people, a group, students or other guardians; attachments in the first message (FRD §9).
- The level (*Primaria*) next to the group: the children call does not return it yet.
- Changing the assignment page's *Escribir* to a sheet (the FRD names Mensajes and the teacher card only).

## Done checklist
- [x] Acceptance criteria pass in the vitest runs and the Storybook `play` tests
- [ ] Playwright (`recipient-sheet.spec.ts` and the updated mobile specs) run against the e2e database
- [ ] a11y addon clean in light, dark, branded and large text
- [ ] The sheet and the composer checked on a phone
- [x] FRD slice table + `capabilities.md` updated
