# MOB-005-S01 — Sheet, option row, avatar and selector pill in `libs/ui`

| | |
|---|---|
| **FRD** | [MOB-005](../frd/MOB-005-bottom-sheets.md) |
| **Implements** | FR-MOB-005.1, .2, .3, .4, .5 · BR-MOB-005.4, .5 |
| **Status** | Proposed |
| **Branch** | `feat/MOB-005-S01-sheet-primitives` |
| **Estimate** | 2–3 days |

## User-visible outcome
As Joel building the family app, I can open Storybook and see a bottom sheet, a selectable row, an avatar and a header pill, in both themes and at large text, and use them in `apps/mobile` with no app code of their own. Paula sees nothing new yet; S02 and S03 put them on screen.

## Acceptance criteria
```gherkin
Scenario: a fit sheet
  Given the "Sheet / Fit" story at 390 × 844
  When I press "Abrir"
  Then a sheet slides up over a dimmed backdrop with a handle, a title and "Cerrar"
  And it is as tall as its content
  And focus is inside it and the page behind doesn't scroll

Scenario: ways to close
  Given an open sheet
  When I press "Cerrar", tap the backdrop, press Escape or drag it down past a third of its height
  Then it closes and focus returns to "Abrir"

Scenario: an expandable sheet with a footer
  Given the "Sheet / Expandable with footer" story with 30 rows
  Then the sheet opens at half the screen and the footer button stays visible
  When I drag the handle up
  Then the sheet fills the screen and the rows scroll under a fixed footer

Scenario: wide screens
  Given the "Sheet / Dialog at 768 px" story
  Then the same content opens as a centered dialog

Scenario: reduced motion
  Given prefers-reduced-motion is on
  Then the sheet fades in and out without sliding

Scenario: option rows
  Given the "Option row" stories
  Then a row in check mode shows a check when selected and a tinted background
  And a row in radio mode shows a filled radio when selected
  And each row is at least 60 px tall, the whole row is one button, and a screen reader reads its title, subtitle and state

Scenario: accessible in every theme
  When I run the stories in light, dark, with a school colour and at 200 % text
  Then the a11y addon reports no violations
```

## Layers touched
- [ ] `libs/ui/src/lib/ui/components/sheet.ts` (+ `sheet.spec.ts`, `sheet.stories.ts`): native `<dialog>` like `lib-modal`; `size` input (`fit` | `expandable`); `uiSheetFooter` directive; drag on the handle with pointer events; `@media (min-width: 640px)` dialog layout; `prefers-reduced-motion`.
- [ ] `components/option-row.ts` (+ spec, stories): `mode` (`check` | `radio`), `selected`, `disabled`; content slots `[uiOptionLead]`, `[uiOptionTrail]`; both modes are single-choice, so each row is `role="radio"` with `aria-checked` inside a `role="radiogroup"` (never `aria-pressed`), with arrow keys moving between rows.
- [ ] `components/avatar.ts` (+ spec, stories): initials, photo, icon; circle or square; sizes. Move `CHILD_COLORS`, `childInitials` and `childColor` from `apps/mobile/src/app/family/child-avatar.ts` into it and make `mob-child-avatar` a thin wrapper (no visual change).
- [ ] `components/selector-pill.ts` (+ spec, stories).
- [ ] Export from `libs/ui/src/index.ts`; tokens only (BR-DSG-001.4), any new value in `theme.css`.
- [ ] Storybook: a 390 × 844 viewport as the default for these stories, a `branding` arg that sets the school's action colour, a 200 % text decorator.
- [ ] Tests: vitest specs for each component; Storybook `play` tests for open/close/focus/keyboard (run by `@storybook/addon-vitest`).

## Out of scope for this slice
- Using the components in `apps/mobile` (S02, S03).
- The two patterns (`ui-child-switcher-sheet`, `ui-recipient-sheet`), which ship with S02 and S03.

## Done checklist
- [ ] Acceptance criteria pass in Storybook and in the vitest run
- [ ] `mob-child-avatar` looks the same on Inicio (screenshot before/after)
- [ ] a11y addon clean in light, dark, branded and large text
- [ ] FRD slice table + `capabilities.md` updated
