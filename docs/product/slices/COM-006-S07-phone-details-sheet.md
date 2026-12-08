# COM-006-S07 — Phone: Detalles in a sheet, with Reportar inside

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) |
| **Implements** | FR-COM-006.14; BR-COM-006.4 .6 (and BR .2 for the inbox) |
| **Status** | Done (#238) |
| **Branch** | `claude/zealous-gates-xh7g8d` |
| **Estimate** | 2 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboard 5 |
| **Depends on** | [COM-006-S02](COM-006-S02-avatars-phone.md) (the bar's avatar), [COM-006-S04](COM-006-S04-web-details-dialogs.md) (the data and the report reasons), [COM-006-S06](COM-006-S06-phone-sheet-message.md) (sheets in the phone's messages) |

## User-visible outcome
"In a conversation I press the bar on top and see who I am talking to and what it is about, without leaving the conversation. If something is wrong I report it right there, in the same sheet."

## Acceptance criteria
```gherkin
Scenario: the bar opens Detalles @FR-COM-006.14 @BR-COM-006.4
  Given Paula has a conversation with Olga about Ana
  Then the bar shows Olga's avatar, her name and "Sobre Ana E2E · Consejero/a de 7°A E2E"
  And the bar is one button of at least 44 px with aria-haspopup "dialog", aria-expanded "false" and aria-controls
  When she presses it
  Then a "Detalles" sheet opens over the conversation, the address does not change and aria-expanded is "true"
  And it shows a 72 px avatar, "Olga Docente" and "Consejero/a de 7°A E2E"
  And "Sobre Ana E2E" shows Ana's avatar, her group and the school
  And "Conversación" says "Iniciada por ti el {fecha}" and "1 mensaje"
  When she presses "Listo"
  Then the sheet closes and focus is back on the bar

Scenario: what each side sees @FR-COM-006.14 @BR-COM-006.2
  Given a teacher with courses with the student, on the staff side
  Then "Tus cursos con {niño}: …" shows only when there are courses
  And "Horario de atención" shows only for a parent writing to a teacher who has set hours
  Given Paula's conversation with the school's inbox
  Then the sheet shows the school's crest and name, the category as the label and "Iniciada por la escuela"
  And no handler's name or photo appears

Scenario: Reportar unfolds in the sheet @FR-COM-006.14 @BR-COM-006.6
  When she presses "Reportar conversación"
  Then the report form unfolds inside the same sheet (no second sheet) and the button has aria-expanded "true"
  And "¿Qué pasó?" offers Lenguaje inapropiado, Acoso o amenazas and Otro motivo, the first one focused
  And "Cuéntanos más" (500 characters at most) and the note "La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre." show
  And the footer is "Cancelar" and "Enviar reporte", the latter disabled until a reason is chosen
  When she chooses "Otro motivo"
  Then "Enviar reporte" stays disabled until "Cuéntanos más" has text
  When she presses "Cancelar"
  Then the form folds back, nothing is kept or sent, and the footer is "Listo"

Scenario: sending @FR-COM-006.14 @BR-COM-006.6
  When she chooses "Otro motivo", writes "Tono inadecuado" and presses "Enviar reporte"
  Then POST direct/:id/report stores "Otro motivo: Tono inadecuado"
  And the sheet folds back to the details with "Reportada" and no "Reportar conversación"
  And the conversation is reported when she opens it again

Scenario: sending fails @FR-COM-006.14
  When the server refuses the report (a 4xx)
  Then the form stays with its choice and the server's words show above the buttons
  And any other failure shows "No se pudo enviar. Intenta de nuevo."

Scenario: no connection @FR-COM-006.14
  When she is offline with the form unfolded
  Then "Enviar reporte" is disabled with "Sin conexión: podrás hacerlo cuando vuelvas a tener señal."

Scenario: already reported @FR-COM-006.14
  Given the conversation is reported
  Then the sheet shows "Reportada" from the start and no "Reportar conversación"
```

## Implementation notes
- **The bar is one button.** `mob-thread-bar` gains `detailsOpen` (`null` keeps the bar a plain bar, which is what channels and the loading state use), `detailsControls` and the output `details`. The avatar, name and line stay as they were (the title is still the page's `h1`, which a `<button>` could not hold); a transparent button is laid over them (`position: absolute; inset: 0`, at least 44 px high, `data-testid="details-open"`, `aria-label="Detalles de {nombre}"`, focus ring in `--ui-action`). The back link and the inbox status badge stay outside it.
- **`mob-direct-details-sheet`** (`messages/direct-details-sheet.ts`) is a `ui-sheet size="fit"` titled *Detalles*. Inputs: `conversation`, `school` (the view's `rowSchool`), `offline`; model `open` (the view owns it, `detailsOpen`); output `reported`. Closing, by *Listo*, *Cerrar*, the backdrop, Escape or a swipe, is the sheet's own, and it already returns focus to the bar. The sheet resets the report form on `closed`.
- **Content** follows the web's panel (S04) in the same order, with `<details open>` sections of 44 px summaries: a 72 px `mob-row-avatar` (`--avatar-size: 4.5rem`, decorative) with the counterpart's name and label; *Sobre {hijo}* with the child's avatar, group and the school's crest and name (the web's panel shows no school; FR .14 asks for it on the phone) and, for staff, *Tus cursos con {hijo}: …* when `studentCourses` is not empty; *Conversación* (*Iniciada por ti / por {nombre} / por la escuela el {fecha}*, *{n} mensajes*); *Horario de atención* only on the parent side of a teacher conversation with hours. **Inbox (BR .2):** for a parent's `SCHOOL_INBOX` the face is `counterpartFace` (the school's crest, never a handler's photo), the name is the school's, the label is the category, and the starter is *la escuela*; no handler is named anywhere.
- **Reportar stays in the sheet.** *Reportar conversación* (`danger`, `aria-expanded`, `aria-controls`) toggles a local `reporting` signal that unfolds the form under it: `div[uiOptionGroup]` with three `ui-option-row mode="radio"`, *Cuéntanos más* (`maxlength` 500, counter, required for *Otro motivo*) and the note. Focus goes to the first radio once it renders. The footer is *Cancelar* (folds back, clears the form) and *Enviar reporte* (disabled until valid, busy while sending, disabled offline with the `recipient-sheet` note); otherwise it is *Listo*. A failure shows the server's 4xx words or *"No se pudo enviar. Intenta de nuevo."* (`sendErrorText`, as the composer) in a `role="alert"` at the top of the footer (`report-error`) and keeps the form; `Haptics.error()`. Success: `Haptics.success()`, the sheet folds back, shows *Reportada* (`details-reported`) and tells the view (`reported`), which sets `reported` on the loaded conversation as the web's `onReported` does, with no new request.
- **One set of reasons.** `REPORT_REASONS`, `OTHER_REASON`, `REPORT_TEXT_MAX` and `composeReason` moved from the web's `direct-report-dialog.ts` to `libs/shared/src/lib/communication.ts` (spec: `communication-report.spec.ts`); both apps import them, so BR .6 has one definition. `reason` is the label, or `label: text` with the trimmed text. The endpoint is unchanged (`POST direct/:id/report`); the phone uses `HttpClient` directly, like the rest of `direct-view`.
- **The bar's line (FR .14).** With a `counterpartLabel` it reads *"Sobre {hijo} · {rol}"* (for a teacher, *Consejero/a de 7°A, Matemáticas*; for staff, *Acudiente · {escuela}*); without one it keeps the former *subject · Sobre {hijo} · {grupo} · {escuela}*. The school inbox keeps its subject line (its label is the category, which *Detalles* shows).
- **E2E triple.** A report cannot be taken back and `POST direct/teachers` reopens a conversation of the same teacher, parent and child, so the phone spec owns **Olga–Paula–Ana**: Tomás–Paula–Ana and Tomás–Paula–Beto are used by many specs (`direct-reports.after`, `direct.after`, `thread-avatars.after`…) and `compose.after` writes to Olga about Beto. Olga teaches none of Paula's children, so she is the 7°A homeroom teacher for the spec (as in `compose.after`; ASM-001-S08) and cleared in `afterAll`. Paula starts the conversation in `beforeAll` through the API (so no notification reaches her), the spec fails loudly if Olga already has a conversation about Ana, or it is new but reported, and `afterAll` resolves the report as admin so no spec that lists the organization's reports sees it open. It runs in `mobile-after` (one worker, after `compose.after`, which restores the homeroom teacher it set).

## Layers touched
- [x] Prisma: none. Nest: none. OpenAPI: none (the same endpoint and shared types).
- [x] `libs/shared`: `communication.ts` (the report constants and `composeReason`), `communication-report.spec.ts`.
- [x] Web (`apps/web-dashboard`): `communication/direct-report-dialog.ts` imports the shared constants (behaviour unchanged).
- [x] Phone (`apps/mobile`): `messages/direct-details-sheet.ts` (new), `messages/thread-bar.ts`, `messages/direct-view.ts`.
- [x] Tests: Vitest (`direct-details-sheet.spec.ts`, `direct-view.spec.ts`, shared spec; the web's specs unchanged and passing); Playwright `mobile/details-report.after.spec.ts` (new), `mobile/thread-avatars.after.spec.ts` (the bar's line).

## Out of scope for this slice
- *Preferencias* on the phone (teachers use the web) and the handlers' inbox page.
- Resolving a report, reading a reported conversation (admins, on the web, COM-003-S04).
- Remembering whether *Detalles* was open: it is a sheet, so it is never stored (BR .4).

## Done checklist
- [x] Vitest and lint pass for `mobile`, `ui`, `shared`, `web-dashboard`; `nx build mobile` passes
- [x] Tokens only; the bar button, the summaries, the report button and the footer buttons are at least 44 px; the error is `role="alert"`; the avatar is decorative
- [x] No migration, no new endpoint; the photo guard spec (`communication-photos.spec.ts`) still passes
- [x] FRD slice table and `capabilities.md` updated
- [x] Acceptance criteria pass: unit specs and the full e2e suite (454 passed, 1 conditional skip)
