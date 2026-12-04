# MOB-001-S09 — Taps answer at once

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.18 |
| **Status** | In progress |
| **Branch** | `feat/MOB-001-S09-pressed` |
| **Estimate** | 0.5 day |
| **Source** | Motion audit of the family app, 2026-12-04 (item 2) |

## User-visible outcome
"As a guardian, everything I tap shows it was touched the moment my finger lands, so I don't tap twice while the next screen loads."

## Acceptance criteria
```gherkin
@FR-MOB-001.18
Given Paula presses a row (a course, an assignment, a conversation, a notification, a Más row, an alert)
Then the row darkens slightly while her finger is on it, and returns when she lifts it or scrolls away

Given Paula presses a button, a chip, a tab or a day in the strip
Then it shrinks slightly (to about 97 %) or darkens while pressed

Given Paula scrolls a list by dragging over its rows
Then no row stays darkened

Given Paula's phone is set to reduce motion
Then pressed controls still darken, but nothing shrinks
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile (`styles.css`): `:active` states for the app's row and control classes (`.row`, `.shortcut`, the tabs, the day strip, chips, alert actions), with a short `background-color` / `transform` transition on `--ui-ease`. The tap highlight stays off (`-webkit-tap-highlight-color: transparent`); iOS needs a `touchstart` listener on the document (passive, empty) for `:active` to apply in a web view.
- [ ] `libs/ui`: only if `uiButton` / `uiChip` lack a pressed state, without changing the web app's look on hover.
- [ ] Tests: e2e that a pressed row and button get the pressed style (`page.mouse.down()` and computed style). Feel checked on a phone.

## Out of scope for this slice
- Haptics (audit item 8, needs `@capacitor/haptics`).
- Screen transitions (S08) and swipe back (S07).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Tap targets: `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 and checked on a phone before merge
- [ ] FRD slice table + `capabilities.md` updated
