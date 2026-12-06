# DSG-001-S07 — Web tables that read like Stripe's

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.11 · BR-DSG-001.1 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S07-web-tables` |
| **Estimate** | 2–3 days |
| **Source** | Design review, 2026-12-05 (references: Stripe Dashboard, Linear) |

## User-visible outcome
"Tables in Skooltrak are quick to scan: amounts and counts line up on the right, I see more rows without scrolling, and statuses are a quiet coloured dot with a word instead of a row of coloured pills."

## Today (code)
- **One shared table.** Every web table uses the `uiTable` directive (`libs/ui/src/lib/ui/components/table.ts`, styles `libs/ui/src/styles/theme.css` ~474–636), except `communication/channel-replies.ts`, a raw `<table class="w-full text-sm">`.
  - Rows: 14 px text with 12 px / 16 px cell padding (DaisyUI default). `density="compact"` switches to `table-sm`, which drops the text to 12 px.
  - Headers: muted, weight 500, sentence case.
- **Numbers.** No shared numeric cell. Finance tables right-align amounts with `text-right` (`payments-page.ts`, `accounts-page.ts`, `catalog-page.ts`, `generate-page.ts`, `parent-pay.ts`), mostly without `type-num`. Other number columns are left-aligned or centred: course attendance counts (`attendance/course-attendance.ts`, each a `uiBadge` with an icon), attendance reporting (`admin/pages/attendance-reporting.ts`), file size (`files/files.ts`), store totals (`store/pages/orders-list.ts`, `store/admin/orders-admin.ts`), import counts (`admin/pages/imports.ts`), usage counts (`admin/pages/school-periods.ts`, `admin/components/school-habit-metrics.ts`). `courses/course-grades-summary.ts` already uses `text-end type-num`.
- **Statuses** are `uiBadge` pills (`libs/ui/src/lib/ui/components/badge.ts`, soft fill), e.g. "Entregado / Revisada / Pendiente" in `assignments/assignment-submissions-list.ts`, enrollment and email state in `students/students.ts`, "Activo / Aún no ha ingresado" in `admin/pages/parent-management.ts`, "Anulado" and charge states in finance, attendance states, file access. No dot primitive exists.

## What changes
- **Dense rows by default.** `uiTable` rows keep 14 px text, with 8 px vertical / 12 px horizontal cell padding (first and last cells keep their extra inset), so a row is about 36 px instead of 44 px. Headers are 13 px, muted, weight 500, sentence case, never all caps. `density="compact"` stays as the opt-in for 12 px grids. Sticky headers, zebra, hover, sorting and the empty, error and skeleton rows are unchanged.
- **Number columns are right-aligned with tabular figures.** A shared numeric cell (e.g. a `uiNum` attribute or a `.ui-num` class on `th` and `td`) sets `text-align: right` and `type-num`. Sortable headers on number columns sit flush right. It applies to every number column listed above, including the finance amounts that already right-align. Course attendance counts become plain numbers; a count above zero in Ausentes or Tardanzas keeps its meaning through the column header only.
- **A status is a dot plus text.** A new `uiStatus` primitive in `libs/ui` (e.g. `<span uiStatus tone="success">Entregado</span>`) shows an 8 px dot in the tone's colour before the label, with no fill or border. The label is in the normal text colour. The dot is `aria-hidden`, so the accessible text is just the label. Tones match `uiBadge` (neutral, info, success, warning, danger, action).
  - Inside `uiTable` tables, every status cell moves from `uiBadge` to `uiStatus`, keeping its label and tone. That covers the files listed above plus teachers, student attendance, teacher attendance, account detail, parent finances, catalog, store admin, file and course-file access, habit metrics and web-admin organizations.
  - The students list's icon-only email badge becomes a dot with a short word ("Verificado", "Sin verificar").
  - Outside tables (cards, home lists, headers, the family app), `uiBadge` stays as it is.
- **Contrast (BR-DSG-001.1).** Each status dot reaches at least 3:1 against `--ui-surface-1` in light and dark, checked in `theme-tokens.spec.ts`.
- **Channel replies** use `uiTable`.
- **Out of the change:** the gradebook grid (`gradebook/gradebook-grid.ts`) keeps its own layout, inputs and badges (ASM-001); its numbers already use tabular figures.

## Acceptance criteria
```gherkin
Scenario: Rows are dense @FR-DSG-001.11
  Given an admin opens Estudiantes
  Then table cells use 14 px text
  And each body row is at most 40 px tall

Scenario: Number columns line up on the right @FR-DSG-001.11
  Given an admin opens a table with amounts or counts
  Then those cells and their header are right-aligned and use tabular figures

Scenario: A status is a dot plus text @FR-DSG-001.11
  Given a teacher opens an assignment's submissions
  Then each Estado cell shows a coloured dot and its label ("Entregado", "Revisada" or "Pendiente")
  And the cell has no filled pill behind it
  And the accessible text is the label alone

Scenario: The dot is visible in both themes @BR-DSG-001.1
  Then every status dot colour has at least 3:1 contrast on the table surface, light and dark
```

## Layers touched
- [ ] Nest, OpenAPI: none.
- [ ] `libs/ui`: `table.ts` / `theme.css` (dense rows, header size, numeric cell), new `status.ts` (`uiStatus`) exported with the other components, stories for both, `theme-tokens.spec.ts` (dot contrast).
- [ ] `apps/web-dashboard`, `apps/web-admin`: the tables listed above (numeric cells, `uiStatus` in status columns), `channel-replies.ts` to `uiTable`.
- [ ] Tests:
  - `libs/ui` unit tests for `uiStatus` (tone class, dot `aria-hidden`, label text) and the numeric cell, with `table.spec.ts` updated if host classes change;
  - existing web e2e keep passing (they assert row text, not badge classes); update any that select `[uiBadge]` inside a table;
  - new e2e tagged `@FR-DSG-001.11`: cell font size and row height on Estudiantes, a right-aligned tabular number column, and dot-plus-text status cells on a submissions table;
  - full web and mobile e2e on a reset database (shared styles).

## Out of scope for this slice
- The gradebook grid (ASM-001).
- Lists that are not `<table>`s (channels, inbox, join requests, home lists).
- Column resizing, saved views, bulk selection.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots of Estudiantes, an assignment's submissions, finance accounts and course attendance, light and dark, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
