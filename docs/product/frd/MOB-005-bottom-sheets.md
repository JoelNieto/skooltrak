# MOB-005 — Bottom sheets: child switcher and message recipient

| | |
|---|---|
| **Status** | Draft |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-07 |
| **Related** | [MOB-003](MOB-003-family-mobile-experience.md) (FR .2, .3, .8, .9, .14, .16, .18) · [COM-004](COM-004-parent-initiated-messages.md) · [DSG-001](DSG-001-premium-visual-pass.md) (FR .7, avatar switcher) · [MOB-001](MOB-001-mobile-app-foundation.md) (FR .21 haptics, S08 transitions) · `apps/mobile/src/app/home/child-switcher.ts` · `apps/mobile/src/app/messages/new-message-sheet.ts` (the retired `new-message.ts` composer: see COM-006-S06) · `libs/ui` (Storybook) · Design: [Skooltrak móvil — Bottom sheets](https://claude.ai/artifact/SrvirCmQ6MrKKPNzAHyYJq) (*Selector de hijo*, *Nuevo mensaje · destinatario*) |

## 1. Problem & outcome
Two choices in the family app are cramped today:

- **Which child.** Inicio, Cursos, Tareas and Horario show `mob-child-switcher`, a sideways row of avatars (DSG-001 FR .7). With three or more children, or children at two schools, the row scrolls, the first names are cut at 4.5 rem, and the school only appears for the chosen child on a muted line under the row. A guardian can't see at a glance which child has alerts at which school.
- **Who to write to.** *Escribir* (MOB-003 FR .14) is a full page that stacks *¿Sobre quién?*, *¿A quién?* and the message form. The recipient list pushes the form below the fold, and changing the child scrolls the guardian back to the top.

When this ships, both choices open in a **bottom sheet**: the switcher becomes one compact pill in the header that opens a sheet listing every child with their school, group and alerts; *Escribir* opens a sheet to pick the child and the recipient, and only then goes to a full-screen composer. The sheet and the rows it holds are `libs/ui` components with Storybook stories, so the teacher and student apps (MOB-006, MOB-007) reuse them.

**Success metric (proposal):** in a usability check with five guardians of three or more children, each finds "which of my children has something pending, and at which school" from Inicio in under 5 seconds, and no conversation is sent to the wrong teacher (asked in the same check: each guardian writes to a named teacher about a named child, and we count wrong picks, against the current page).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent / guardian | Switch child; choose a child and a recipient, then write | `VIEW_GRADES` (alerts), `COMMUNICATION_DIRECT` (writing) | Linked children, across organizations |

No new `Perm.*` key and no new endpoint: the sheets show the data the switcher and *Nuevo mensaje* already load.

## 3. Functional requirements

### The sheet (`libs/ui`)
- **FR-MOB-005.1**: A sheet slides up from the bottom over a dimmed backdrop, with a grab handle, a title and a close button. It closes by swiping it down, tapping the backdrop, the close button, Android's back button or Escape. Closing never changes the current choice.
- **FR-MOB-005.2**: A sheet opens in one of two sizes: **fit** (as tall as its content, at most 90 % of the screen, the list scrolling inside) or **expandable** (opens at half the screen and drags up to full height; the list scrolls once it's full). The use chooses the size.
- **FR-MOB-005.3**: A sheet can have a footer that stays put while the list scrolls, above the home indicator.
- **FR-MOB-005.4**: While a sheet is open, focus stays inside it, screen readers announce it as a dialog with its title, the page behind can't be scrolled or tapped, and closing returns focus to the control that opened it.
- **FR-MOB-005.5**: At 640 px and wider the same component opens as a centered dialog, so the web can use it.

### Child switcher (amends MOB-003 FR .2, DSG-001 FR .7)
- **FR-MOB-005.6**: Where the avatar row is today (Inicio, Cursos, Tareas, Horario), the header shows one pill with the current choice: the child's avatar and first name, or *Todos los hijos* on Inicio. On Inicio the pill carries a dot when any child other than the chosen one has alerts. Tapping it opens the switcher (fit size). A guardian with one child sees neither pill nor sheet.
- **FR-MOB-005.7**: The switcher, titled *"Ver información de"*, lists:
  - on Inicio only, **Todos los hijos** first, with *"N hijos · N escuelas"* (the schools part only when there are several) and the total alert count;
  - every linked child, grouped under their school (crest and name) when the children are at more than one school, in the order Inicio uses today (their avatar colour, DSG-001-S04). Each row shows the avatar, the full name, the group and level (*"4.° B · Primaria"*, *"Sin grupo"* when unassigned), and, on Inicio, the child's alert count, or *"Al día"* when it is zero.
- **FR-MOB-005.8**: The current choice is marked (a check and a tinted row). Tapping a row closes the sheet, applies the choice, and gives the selection haptic when it changed (MOB-001 FR .21). The choice is remembered per screen as today (MOB-003 FR .3, FR .8, FR .9, FR .16).
- **FR-MOB-005.9**: Choosing a child at another organization makes it the active one before the screen reloads, as the row does today (MOB-001-S02).

### Message recipient (amends MOB-003 FR .14)
- **FR-MOB-005.10**: *Escribir* in Mensajes, and on a course's teacher card (MOB-003 FR .18), opens the recipient sheet (expandable), titled *"Nuevo mensaje"*. From the teacher card it opens with the child and the teacher already chosen.
- **FR-MOB-005.11**: When the guardian has more than one child, the sheet starts with **Sobre**: one pill per child (avatar and first name), starting on Inicio's remembered child or the first. Under the pills, the chosen child's group and school. Changing child reloads the recipients and clears the chosen recipient unless the same person teaches the new child.
- **FR-MOB-005.12**: The sheet lists who the guardian can write to about that child, as the page does today (COM-004 FR .1, .7):
  - **Docentes de &lt;grupo&gt;**: the child's teachers who accept parent messages (`acceptsParentMessages`), each with initials, name, the courses they teach the child (*Consejero/a de …* first when it applies) and their *horario de atención* (`officeHours`) when set;
  - **Escuela**: *Personal de la escuela · &lt;school&gt;*, only when that school's inbox has a handler (COM-004 BR .4), with *"Pagos, documentos, horarios, transporte…"*.
- **FR-MOB-005.13**: With more than eight recipients, a search field (*"Buscar docente o materia"*) filters by name or course, ignoring accents and case.
- **FR-MOB-005.14**: The guardian picks one recipient (a radio row). The footer button reads *"Escribir a &lt;nombre&gt;"* (*"Escribir a la escuela"* for the inbox) and is disabled until one is picked.
- **FR-MOB-005.15**: Confirming closes the sheet and opens the composer full screen, with the recipient in its bar:
  - a teacher with a conversation about that child already: that conversation opens, ready to write (COM-004 BR .1–.3);
  - a new teacher conversation: an empty composer; the conversation is created when the first message is sent, as today;
  - the school inbox: the composer asks for the category and the subject, as today (COM-004 FR .7, .16).
  Back from the composer returns to Mensajes, and anything typed but not sent is kept until the guardian leaves the composer, as today.
  *Amended by [COM-006](COM-006-direct-messages-redesign.md) FR .13 (S06): confirming no longer closes the sheet by itself. A teacher with a conversation about that child still closes it and opens that conversation; a new teacher conversation or the school folds the list to *Para · {nombre} · Cambiar* and the message (category and subject for the school) is written and sent inside the sheet. The full-screen composer is retired: `/messages/new` redirects to Mensajes with the sheet open, carrying `forChild`, `toTeacher` and `about`. What is typed and not sent is kept in memory per recipient until the app is closed (COM-006 BR .4, Q1), not only "until the guardian leaves the composer".*
- **FR-MOB-005.16**: Without a connection, *Escribir* still opens the sheet from what was loaded, but the footer button is disabled with *"Sin conexión: podrás hacerlo cuando vuelvas a tener señal."* (BR-MOB-003.5, FR-MOB-003.11).

## 4. Business rules
- **BR-MOB-005.1**: The sheets list only the guardian's linked children and the recipients the server returns for them. The server keeps enforcing COM-004: a teacher who doesn't teach the child, or who turned messages off after the list loaded, answers as today (*"Este docente no recibe mensajes nuevos de acudientes"*, BR-MOB-003.9), and the composer shows that text. Students are never offered.
- **BR-MOB-005.2**: Alert counts in the switcher are the numbers Inicio already shows per child (FR-HOM-001.19); *Todos* is their sum. Counts are only shown on Inicio (as the dots today).
- **BR-MOB-005.3**: School and child stay visible without opening anything (BR-MOB-003.6): the pill names the child and, when the family spans several schools, a muted line by the pill names that child's group and school (nothing on *Todos los hijos* or with one school); the sheet names the school for every child.
- **BR-MOB-005.4**: Colours are tokens (BR-DSG-001.4): the action colour (the school's when it has one) for the chosen row and the button; the *new* badge tone only for alert counts; *Al día* in the success tone with its word. Nothing new goes in a component.
- **BR-MOB-005.5**: Motion follows MOB-001: the sheet slides up in about 250 ms and follows the finger when dragged; with reduce motion on it fades instead (BR-DSG-001.6).

## 5. Data
- No schema change. Reads what is already loaded: `GET home/parent/children` (children, school, group, alert count), and *Nuevo mensaje*'s teachers and schools calls (§6).
- Tenancy: unchanged; every list still comes from the caller's own `Parent` profiles.

## 6. API surface
None new. Reused: `GET /api/v1/home/parent/children`, the COM-004 recipient calls `new-message.ts` makes today (`GET /api/v1/communication/direct/teachers?studentId=`, teachers who accept parent messages; `GET /api/v1/communication/direct/schools?studentId=`, schools whose inbox has a handler), and the existing calls that start a conversation and send a message.

Events / side effects: none.

## 7. UX
Design: the [canvas](https://claude.ai/artifact/SrvirCmQ6MrKKPNzAHyYJq). Built from `libs/ui` tokens; the design's hex values come from the Skooltrak design system and map to `--ui-*` tokens.

- Sheet: `--ui-surface-0`, rounded top corners (`radius-md`), the one float shadow (`--ui-shadow-float`), backdrop in ink at about 48 %. Handle 36 × 5 px.
- Rows at least 60 px tall with 44 px avatars; the whole row is the target.
- Group headings: caption style, `--ui-ink-muted`, with the school crest in the switcher.
- States: loading (skeleton rows), error with *"Reintentar"*, empty (*"Por ahora no hay docentes ni personal de la escuela a quien escribir sobre este hijo."*), offline (FR .16).
- Copy is Spanish; long names wrap to two lines, never cut.

### New components and their Storybook stories
The generic parts live in `libs/ui` (Storybook runs from `libs/ui/.storybook`, with the theme toolbar, autodocs and the a11y and vitest addons). The two sheets are presentational **patterns** in `libs/ui` too, fed by inputs, so they have stories without a backend; `apps/mobile` keeps the data loading and wraps them.

| Component | Where | Purpose | Stories (minimum) |
|---|---|---|---|
| `ui-sheet` | `libs/ui/.../components/sheet.ts` | The sheet of FR .1–.5, on the native `<dialog>` as `lib-modal` is; `size` *fit* / *expandable*; header, scrolling body, `uiSheetFooter` slot | Fit · Expandable with a long list · With footer · Dialog at 768 px · Reduced motion |
| `ui-option-row` | `components/option-row.ts` | A selectable row: leading slot (avatar, crest, icon), title, subtitle lines, trailing slot; `mode` *check* or *radio* (both single-choice: `role="radio"` in a `radiogroup`); selected, disabled | Default · Check selected · Radio selected · With count badge · With *Al día* · Disabled · Two-line name |
| `ui-avatar` | `components/avatar.ts` | Initials or photo on a colour, circle or rounded square, sizes 32 / 40 / 44 / 48; moves `mob-child-avatar`'s colour rule (`CHILD_COLORS`) into `libs/ui` | Initials in each colour · Photo · Icon · Square crest |
| `ui-selector-pill` | `components/selector-pill.ts` | The header pill of FR .6: avatar, label, chevron, optional dot | Child · *Todos los hijos* · With dot · Long name |
| `ui-child-switcher-sheet` | `libs/ui/.../patterns/child-switcher-sheet.ts` | FR .6–.8 from a list of children (name, group, level, school, alert count) and the current choice | One school, three children · Two schools · Without *Todos* (Horario) · One child (renders nothing) · Loading · Error |
| `ui-recipient-sheet` | `patterns/recipient-sheet.ts` | FR .10–.16 from children, recipients and the chosen ones | Two children, teachers and school · One child · Teacher pre-chosen · Search, results and none · No recipients · Offline |

The existing `Badge` (`tone="new"`) shows the counts, and `Chip` the **Sobre** pills; neither is duplicated.

For every story above:
- the phone viewport (390 × 844) by default, plus 768 px for `ui-sheet`;
- the light and dark themes from the toolbar, and a school colour (*branding* story arg) applied the way `SchoolBranding` does;
- a large-text variant (200 %);
- no violations in the a11y addon;
- `play` interaction tests: open and close by button, backdrop and Escape; choose by tap and keyboard; focus returns to the trigger;
- Spanish copy; every input is a control.

## 8. Non-functional
- **Accessibility:** WCAG 2.2 AA; 44 px targets (MOB-001-S06, `phone-feel.spec.ts`); a child row reads *"Sofía Herrera, 4.° B, Colegio San Agustín, 3 alertas, seleccionado"*; dragging is never the only way to close or resize.
- **Performance:** the sheet opens from data already loaded, so within one frame of the tap; no request on open except *Nuevo mensaje*'s recipients for a child not loaded yet.
- **i18n:** Spanish.
- **Privacy:** no new data; the recipients are staff names and the courses they teach.

## 9. Out of scope
- Writing to several people at once, to a group, to students or to other guardians.
- Attachments in the first message.
- Changing the web's switcher (HOM-001 FR .18); the web may adopt `ui-sheet` later.
- Pickers for teachers and students: MOB-006 and MOB-007 reuse the `libs/ui` components in their own slices. `ui-recipient-sheet` is the guardian's; the teacher's family picker is its own pattern (MOB-006 FR .12).

## 10. Open questions
- [x] The pill replaces DSG-001 FR .7's avatar row on the phone. Keep the row on screens with two children (where it fits), or always use the pill? *Proposal: always the pill, so the header is the same everywhere.* Decided 2026-12-07: always the pill, even with two children.
- [x] Should the switcher on Cursos, Tareas and Horario show the alert counts too, or only on Inicio (as the dots today)? *Proposal: only Inicio.* Decided 2026-12-07: only Inicio.
- [x] At eight-plus recipients the search appears (FR .13). Is eight the right threshold? *Proposal: eight; more than eight recipients shows search.* Decided 2026-12-07: eight.
- [x] Group the switcher by school always, or only when the family spans several schools (FR .7)? *Proposal: only when several.* Decided 2026-12-07: only when several.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-005-S01](../slices/MOB-005-S01-sheet-primitives.md) | `libs/ui`: sheet, option row, avatar and selector pill, with stories | .1 .2 .3 .4 .5 | Done |
| [MOB-005-S02](../slices/MOB-005-S02-child-switcher-sheet.md) | The child switcher in a sheet, on Inicio, Cursos, Tareas and Horario (with its pattern story) | .6 .7 .8 .9 · BR .2 .3 | Done |
| [MOB-005-S03](../slices/MOB-005-S03-recipient-sheet.md) | *Escribir* picks the child and the recipient in a sheet, then opens the composer (with its pattern story) | .10–.16 · BR .1 | In review |
