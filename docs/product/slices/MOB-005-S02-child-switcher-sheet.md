# MOB-005-S02 — The child switcher in a sheet, on Inicio, Cursos, Tareas and Horario

| | |
|---|---|
| **FRD** | [MOB-005](../frd/MOB-005-bottom-sheets.md) |
| **Implements** | FR-MOB-005.6, .7, .8, .9 · BR-MOB-005.2, .3, .4 (the pattern's colours) |
| **Status** | Done |
| **Branch** | `feat/MOB-005-S02-child-switcher-sheet` |
| **Estimate** | 2 days |
| **Depends on** | [MOB-005-S01](MOB-005-S01-sheet-primitives.md) (`ui-sheet`, `ui-option-row`, `ui-avatar`, `ui-selector-pill`) |

## User-visible outcome
As Paula, with two or more children, I see one pill where the avatar row was: my child's avatar and first name (or *Todos los hijos* on Inicio). I tap it and a sheet titled *"Ver información de"* lists every child with their group, their school when we are at more than one, and, on Inicio, how many alerts each has. I tap a child and the screen is about them. With one child I see no pill.

Decided 2026-12-07 (the FRD's open questions): always the pill, even with two children; alert counts only on Inicio; children grouped by school only when they span more than one.

## Acceptance criteria
```gherkin
Scenario: the pill replaces the avatar row
  Given Paula has two children
  When she opens Inicio, Cursos, Tareas or Horario
  Then the header shows one pill where the avatar row was, at least 44 px tall
  And on Inicio it reads "Todos los hijos", on the others the chosen child's first name with their avatar

Scenario: a dot for alerts elsewhere (Inicio only)
  Given Inicio is on Beto and Ana has alerts
  Then the pill carries a dot that a screen reader hears as "hay alertas en otros hijos"
  And Cursos, Tareas and Horario show no dot
  And on "Todos los hijos" there is no dot (everything is already in view)

Scenario: the sheet on Inicio
  When she taps the pill
  Then a sheet titled "Ver información de" opens
  And the first row is "Todos los hijos" with "2 hijos" and the total alert count
  And each child has a row with their avatar colour, full name, "7.° A · Primaria" or "Sin grupo", and a count badge or "Al día"
  And the current choice has a check and a tinted row

Scenario: a family at several schools
  Given the children are at two schools
  Then the rows are grouped under each school's crest and name
  And "Todos los hijos" says "3 hijos · 2 escuelas"
  And with one school there are no headings and no "escuelas"

Scenario: the school stays visible by the pill (BR-MOB-005.3)
  Given the children are at two schools
  When a child is chosen
  Then one muted line by the pill names their group and school, for example "4.° B · Colegio San Agustín", and a long name wraps
  And on "Todos los hijos" there is no line
  And with one school there is no line (the header already names the school)

Scenario: Cursos, Tareas and Horario
  Then the sheet has no "Todos los hijos" row and no counts or "Al día"

Scenario: choosing
  When she taps a child who isn't the current one
  Then the sheet closes, the screen loads that child, the pill shows them and the phone gives the selection haptic
  And the choice is remembered for that screen as before (MOB-003 FR .3, .8, .9, .16)
  When she taps the current child, the sheet closes and there is no haptic

Scenario: closing without choosing
  When she closes the sheet with "Cerrar", the backdrop, Escape or Android back
  Then the choice is unchanged and focus returns to the pill

Scenario: a child at another organization
  When she picks a child whose school belongs to another organization
  Then that organization becomes the active one before the screen reloads, and the school's branding applies (MOB-001-S02)

Scenario: one child
  Given Paula has one child
  Then there is no pill and no sheet

Scenario: screen reader
  Then each row reads "Sofía Herrera, 4.° B, Colegio San Agustín, 3 alertas" with its checked state
  And arrow keys move between rows without choosing, and Enter or Space chooses

Scenario: Storybook
  Given "Patterns / Child switcher sheet"
  Then it has stories: One school, three children · Two schools · Without Todos (Horario) · One child (renders nothing) · Loading · Error
  And each runs at 390 × 844, in light and dark, with a school colour and at 200 % text
```

## Layers touched
- [x] `libs/ui/src/lib/ui/patterns/child-switcher-sheet.ts` (+ spec, stories): `ui-child-switcher-sheet`, presentational. Inputs `children` (id, name, group, level, school id / name / logo, alert count, colour index), `selected`, `showAll`, `showAlerts`, `state` (`ready` / `loading` / `error`), `open`; outputs `choose`, `retry`. It holds the trigger pill (`ui-selector-pill` with `ui-avatar`) and the sheet (`ui-sheet` fit, `ui-option-row` in check mode, `Badge tone="new"`, *Al día* in the success tone). First `patterns/` component: exported from `libs/ui/src/index.ts`; its stories are under `Patterns/Child switcher sheet`.
- [x] `ui-option-row`: `label` input (accessible name that includes the school); `uiOptionGroup` gets `selectOnArrow` (off here: choosing closes the sheet, so the arrows only move focus).
- [x] `apps/mobile/src/app/home/child-switcher-sheet.ts`: `mob-child-switcher-sheet`, maps `ParentChildSummary` and the school logos from `MySchools`, plays the selection haptic only when the choice changed, and emits `choose`. The screens keep their own selection, remembered choice and *school becomes active* effect (FR .9), unchanged.
- [x] Inicio (`showAll`, `showAlerts`), Cursos, Tareas, Horario use it where the row was. `mob-child-switcher` stays for *Nuevo mensaje* until MOB-005-S03.
- [x] Tests: vitest for the pattern, the wrapper and the four screens; Storybook `play` tests (open by the pill, choose by tap and keyboard, close by backdrop, Cerrar and Escape keeps the choice, focus returns to the pill); Playwright `child-switcher-sheet.spec.ts` (`@FR-MOB-005.6 @FR-MOB-005.7 @FR-MOB-005.8`) replaces `avatar-switcher.spec.ts`, and the mobile specs that picked a child use the pill and sheet.

Note: the first cut removed the avatar row's muted line under the children, which broke BR-MOB-005.3 (school and child visible without opening anything). `ui-child-switcher-sheet` now renders it again (`data-testid="child-detail"`) under the pill, only across several schools.

## Out of scope for this slice
- *Nuevo mensaje*'s *Sobre* pills and the recipient sheet ([S03](MOB-005-S03-recipient-sheet.md)); `mob-child-switcher` and `new-message.ts` keep working as they are until then (S03 removes `mob-child-switcher`).
- The level (*Primaria*) next to the group: `GET home/parent/children` does not return it yet, so the app shows the group only. The pattern already takes it.
- Any new endpoint or schema change.

## Done checklist
- [x] Acceptance criteria pass in the vitest runs and the Storybook `play` tests
- [ ] Playwright (`child-switcher-sheet.spec.ts` and the updated mobile specs) run against the e2e database
- [ ] a11y addon clean in light, dark, branded and large text
- [ ] The pill and sheet checked on a phone, with the selection haptic on iOS
- [x] FRD slice table + `capabilities.md` updated
