# COM-006-S05 — Web: Nuevo mensaje dialog with folding steps (parent and staff); ui-step-disclosure

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) |
| **Implements** | FR-COM-006.10 .11; BR-COM-006.1 .2 .3 .4 .8 |
| **Status** | Done (#236) |
| **Branch** | `claude/zealous-gates-xh7g8d` |
| **Estimate** | 3–4 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboard 2 |

## User-visible outcome
"As a parent or a member of the staff, I start a conversation from a dialog that folds as I answer — who it is about, who it is for, then the message — and the page behind keeps its list and its open conversation."

## Acceptance criteria
```gherkin
Scenario: parent with several children @FR-COM-006.10
  Given Paula has Beto and Ana
  When she presses "Nuevo mensaje"
  Then a 600 px dialog opens with three steps: "¿Sobre quién?" (open), "¿A quién?" and "Mensaje" (both disabled)
  And "Acudido" shows a pill with avatar per child
  When she chooses Beto
  Then step 1 folds to "Beto E2E" with "Cambiar" and step 2 opens

Scenario: parent with one child @FR-COM-006.10
  Then there is no "¿Sobre quién?" step and the steps are "¿A quién?" and "Mensaje"

Scenario: choosing a teacher @FR-COM-006.10
  Given step 2 lists "Escuela" and "Docentes de 7.° E2E" as radio groups
  Then each teacher row has a 44 px avatar, the name, "Consejero/a de …" and the courses, and "Atiende: {horario}" when set
  When she chooses a teacher
  Then step 2 folds with the teacher's avatar and name, step 3 "Mensaje" opens with the message box focused
  And "Atiende {horario}" shows above the message box when the teacher has hours
  And the footer says "Si ya hablaste con este docente sobre Beto E2E, se abre esa conversación."
  And "Enviar" is disabled until the message has text

Scenario: choosing the school @FR-COM-006.10
  When she chooses "Personal de la escuela · {escuela}" (crest, "Pagos, documentos, horarios, transporte…")
  Then step 3 shows "Categoría" as radio pills in the school's order (inactive ones absent), "Asunto" and the message
  And "Enviar" is disabled until a category, a subject of 3 to 120 characters and a message are set
  And the footer says "Te responde el personal de la escuela, sin nombre propio."

Scenario: sending @FR-COM-006.10
  When she presses "Enviar"
  Then the conversation is started or reopened (same teacher, parent and child: the existing one), the dialog closes, the list reloads and the conversation is selected
  And an error stays in the dialog with what she typed

Scenario: staff @FR-COM-006.10
  Given a teacher opens "Nuevo mensaje"
  Then step 1 "¿A quién?" has a search "Buscar estudiante o acudiente" and one block per student (avatar, name, group) with a radio row per guardian (avatar 44)
  When he chooses a guardian
  Then step 2 "Mensaje" opens, the footer says "Si ya hablaste con este acudiente sobre {estudiante}, se abre esa conversación."
  And "Enviar" starts or reopens the conversation with that first message

Scenario: unsent text is kept @FR-COM-006.10 @BR-COM-006.4
  Given she typed a message to a teacher
  When she closes the dialog with Escape
  Then there is no confirmation, and the page and its address are as they were
  When she opens it again and chooses the same teacher about the same child
  Then the message is back; with another recipient the box is empty
  And a sent message, or leaving the page, clears the draft

Scenario: every dialog closes and returns focus @FR-COM-006.11
  Then it closes with its close button, "Cancelar", Escape or the backdrop
  And focus returns to the "Nuevo mensaje" button
  And no route change happens while it is open
```

## Implementation notes
- **`ui-step-disclosure`** (`libs/ui`, exported, story `Patterns/StepDisclosure`). Inputs `number`, `title`, `state` (`open` | `done` | `pending` | `disabled`), `summary`; output `toggled`; the owner decides which step opens. The header is a `<button>` with `aria-expanded` and `aria-controls` (the content is a `role="region"` labelled by it). Done and folded, it shows the summary (with an optional `[uiStepLead]` avatar) and *Cambiar*, and its accessible name is *"{título}: {resumen}. Cambiar"*. `disabled` is a disabled button (not focusable, not pressable); `pending` can be pressed. The content stays in the DOM while folded (`hidden`), so a half-typed message is not lost.
- **`ui-sheet` `width`.** New input `width: 'default' | 'wide'`; `wide` is `min(37.5rem, 100% - 2rem)` (600 px) from 640 px up, the bottom sheet below 640 px is unchanged. The dialog uses `size="fit"`: the steps change its height as they fold, so a fixed half-screen sheet would not fit.
- **`uiChip` `radio`.** The category pills are `button[uiChip] radio`: `role="radio"` and `aria-checked` instead of `aria-pressed`, inside a `uiOptionGroup` (arrow keys choose).
- **`direct-new-message-dialog.ts`** (`app-direct-new-message`, `role` `parent` | `staff`, `drafts`, `[(open)]`, `(sent)`). The page's in-pane picker is gone: the conversation pane no longer swaps and *Nuevo mensaje* (the header button and the empty state) only sets `newMessageOpen`. The dialog loads the parent's children, teachers and inbox schools (and staff's recipients, with the same 250 ms debounce) only while it is open. `data-testid="parent-new-message"` / `"staff-new-message"` sit on the form with the steps; *Cancelar* and *Enviar* are in the sheet's footer (`form="direct-new-message-form"`), so e2e finds *Enviar* from the dialog, not from that test id.
- **Radios.** School and teachers are `ui-option-row mode="radio"` in `uiOptionGroup` radiogroups named by their heading (*Escuela*, *Docentes de {grupo}*; the group is the homeroom teacher's `homeroomOf`, *Docentes* without one). The school row keeps *"Personal de la escuela · {escuela}"* in its name. The child pills stay `uiChip` toggles in the `Acudido` group.
- **Step logic.** With several children step 1 stays open until a child is chosen (the switcher's child is only the highlighted one); with one it is not shown and the steps are numbered from 1. Changing the child clears the recipient. After a pick the message box takes focus.
- **Staff's first message.** The step *Mensaje* is new for staff: `POST direct` now carries `body` (`CommunicationApi.startDirect(parentUserId, studentId?, body?)`). **No backend change was needed**: `DirectService.start` already appends `body` to the conversation it reuses (a unit test now covers a reopened conversation). No second call.
- **Drafts (Q1).** `Direct` owns `drafts: Map<string, {body, subject, categoryId}>` and passes it in. Keys: `teacher:{userId}:{childId}`, `school:{schoolId}:{childId}`, `guardian:{userId}:{studentId}`. A draft is saved when the dialog closes or another recipient is picked, restored when the same key is picked again, removed when empty or after a successful send. The key is fixed when the recipient is chosen (once closed, the child is no longer resolved). The map lives and dies with the page component.
- **Focus (FR .11).** `ui-sheet` already returns focus to the element focused when it opened; nothing was added. After a send the dialog closes and the page navigates to the conversation.
- **API.** `GET direct/recipients`: `DirectRecipient.student` gains `imageUrl` and `color`, and each guardian `imageUrl` and `color`, all from **one** `resolveFaces` call for every student and guardian of the response (the same lookups for 1 or 30 students). The student's photo follows BR .1: an admin always, a teacher only with consent *Autorizado*, else `null` (initials on the stable colour). The photo guard spec still passes (only `direct-avatars.ts` touches photo keys and signing).
- Children's pills use the family colour (`childColor` by position) as the phone sheet does: `parent/children` carries no photo.

## Layers touched
- [x] Prisma: none. Nest: `direct.service.ts` (`recipients`). OpenAPI: none (the direct endpoints return the shared interfaces).
- [x] `libs/shared`: `communication.ts` (`DirectRecipient.student.imageUrl`, `.color`).
- [x] `libs/ui`: `StepDisclosure` (new, story, spec), `Sheet` `width`, `Chip` `radio`.
- [x] Web (`apps/web-dashboard`): `communication/direct-new-message-dialog.ts`, `direct.ts`, `communication-api.ts`.
- [x] Tests: Jest (`direct-avatars.spec.ts`, `direct.service.spec.ts`); Vitest (`step-disclosure.spec.ts`, `sheet.spec.ts`, `chip.spec.ts`, `direct-new-message-dialog.spec.ts`, `direct.spec.ts`); Playwright `direct.after.spec.ts` (updated, plus the `@FR-COM-006.10 @FR-COM-006.11` draft case), `school-inbox.after.spec.ts`, `assignment-mentions.after.spec.ts`, `assignment-suggestions.after.spec.ts` (moved to the dialog).

## Out of scope for this slice
- The phone's first-message sheet (S06) and *Detalles* sheet (S07); the handlers' *Bandeja de la escuela* page.

## Done checklist
- [x] Acceptance criteria pass: Jest and Vitest, and the full e2e suite (448 passed, 1 conditional skip)
- [x] No migration, no new endpoint; avatars for recipients in one batch
- [x] Tokens only; steps are buttons with `aria-expanded`
- [x] FRD slice table + `capabilities.md` updated
