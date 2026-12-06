# DSG-001-S03 — Inicio: quiet alerts with child avatars

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.6 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S03-quiet-alerts` |
| **Estimate** | 1–2 days |
| **Source** | Design review, 2026-12-05 (references: Monzo and Revolut, where the row is the action) |

## User-visible outcome
"On Inicio, each alert is a short row I tap to open. I can tell at a glance which child it's about from their avatar, without reading 'Ana E2E · Colegio E2E' every time."

## Today (code)
`apps/mobile/src/app/home/attention-list.ts` renders each alert in four lines:
1. "Child · School" (`data-testid="alert-child"`), on Todos only;
2. the title;
3. the detail;
4. a separate "Ver …" button that emits the alert's link.

On Todos, `home.ts` (`allAlerts`) gives every alert its child's name and school. The one-child view (`child-detail.ts`) passes no child. The family API has no student photo (`ParentChildHomeResponse.student`: id, name, firstName, classGroup, school).

## What changes
- **The row is the action.** Each alert is one button (or link) covering the whole row, with a chevron at the end. Its accessible name is the title, plus the child's name on Todos. The separate "Ver …" line is removed. The pressed state is the one from MOB-001-S09.
- **At most three lines.** A row has the title (one line, ellipsis), the detail (up to two lines, numbers in `type-num`), and nothing else. The child is shown by the avatar.
- **Child avatar** (Todos only, where `child` is set):
  - a 28 pt circle at the start of the row, in place of the kind icon;
  - the kind icon becomes a small badge on the avatar's corner, keeping the tone colour and the S01 tint in dark mode;
  - the avatar shows the child's initials (first letters of first name and surname) on a colour tied to the child;
  - the colour is chosen by the child's order in the family, from the course colour tokens, so Ana and Beto keep their colours wherever they appear (the S04 switcher reuses this);
  - the family API has no student photo, so this slice uses initials only (see *Out of scope*).
- **School name only when it helps.** The school appears, as small muted text after the detail, only when the guardian's children are in more than one school. The decision is made once, in `home.ts`.
- **One child** (`child-detail.ts`): no avatar. The kind icon stays on the tinted tile, and the row is still the action.
- **Danger tone keeps its signal.** The red bar and light tint (S15) stay. The warning bar stays too.

## Acceptance criteria
```gherkin
Scenario: An alert row is the action @FR-DSG-001.6
  Given Paula is on Inicio with an overdue-work alert for Ana
  When she taps anywhere on the row
  Then the alert's screen opens
  And the row has no separate "Ver …" line

Scenario: Each alert is at most three lines and names the child by avatar @FR-DSG-001.6
  Given Paula is on Todos with alerts for Ana and Beto
  Then each alert row shows the child's initials avatar ("AE", "BE") with the kind icon on its corner
  And the row's accessible name includes the child's name
  And no row shows "Colegio E2E", because both children are in one school

Scenario: The school appears when children are in different schools @FR-DSG-001.6
  Given Marta's children are in Colegio Norte E2E and Academia Sur E2E
  When an alert for one of them shows on Todos
  Then the row shows that child's school

Scenario: One child keeps the kind icon @FR-DSG-001.6
  Given Paula opens Ana on Inicio
  Then Ana's alerts show their kind icon on a tinted tile, with no avatar, and each row opens its screen
```

## Layers touched
- [ ] Nest, OpenAPI: none.
- [ ] `apps/mobile`:
  - `home/attention-list.ts`: row as button, avatar, corner icon, three lines;
  - `home/home.ts`: child initials, colour index and the several-schools flag on `AttentionItem`;
  - `home/child-detail.ts`: unchanged inputs;
  - a small shared `ChildAvatar` (e.g. `family/child-avatar.ts`) that S04 will reuse.
- [ ] Tests:
  - mobile unit tests for initials, the colour by order, and the school shown only for several schools;
  - existing Inicio e2e (`mobile/home.spec.ts`) updated to tap rows instead of "Ver …";
  - new e2e tagged `@FR-DSG-001.6` for Paula (one school) and Marta (two schools).

## Out of scope for this slice
- Student photos. The family API has none, so adding one is a backend change. Proposed for S04 if photos exist for students.
- The child switcher (S04).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots of Todos and one child, light and dark, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
