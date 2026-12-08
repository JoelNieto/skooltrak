# ACA-003-S07 — `#` suggestion sheet in the mobile composer

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.9; BR-ACA-003.11 |
| **Status** | In progress: built, awaiting review (missed #200, which merged at S04; to ship in a follow-up PR) |
| **Branch** | `claude/inspiring-mendel-7zc8eb`  |
| **Estimate** | 1–2 days |
| **Depends on** | [ACA-003-S03](ACA-003-S03-mention-suggestions.md) (`GET /assignments/mentionable`) · [ACA-003-S04](ACA-003-S04-mobile-mention-chips.md) (chips in the app) · [MOB-005-S01](MOB-005-S01-sheet-primitives.md) (sheet, option rows) |

## User-visible outcome
"As a parent writing to Ana's teacher in the app, I type `#`, pick *Guía 4: fracciones* from a sheet, and the key goes into my message."

The app serves guardians in this release (MOB-001), so this slice is for parents.

## Acceptance criteria
```gherkin
Scenario: "#" opens the sheet with the child's work first @FR-ACA-003.9
  Given parent P is writing to the teacher of their child Ana in the app
  When P types "Tengo una duda sobre #"
  Then a sheet "Mencionar una tarea" opens with a search field and at most 8 assignments dated for Ana's groups
  And Ana's courses come first, latest due date first
  And each row shows the title, then "KEY · course" below it

Scenario: searching and picking @FR-ACA-003.9
  When P types "guia" in the sheet's search field
  Then "Guía 4: fracciones" is listed
  When P taps it
  Then the sheet closes and the message reads "Tengo una duda sobre MAT7-12 "
  And the caret is after the key, with the keyboard back on the message
  And after sending, the message shows the chip "MAT7-12 · Guía 4: fracciones"

Scenario: closing without picking @FR-ACA-003.9
  When P closes the sheet (swipe down, the backdrop or "Cancelar")
  Then the message still reads "Tengo una duda sobre #"

Scenario: nothing matches @FR-ACA-003.9
  When P searches "zzz"
  Then the sheet reads "Sin tareas que coincidan"

Scenario: offline @FR-ACA-003.9
  Given the phone is offline
  When P types "#"
  Then no sheet opens (the composer is already read-only offline, BR-MOB-003.5)

Scenario: other organizations and children @FR-ACA-003.9
  Then the sheet never lists an assignment none of P's children see
```

## Decisions
- **A sheet, not an inline list.** On a phone, a list under the caret fights the keyboard. Typing `#` (same trigger rule as S03: at the start, or after a space, line break, `(`, `¿`, `¡` or `"`) opens a MOB-005 sheet with its own search field, focused. Anything already typed after `#` pre-fills the search field.
- **What is inserted:** the bare key plus a space, replacing `#` and any query typed after it in the message. This matches S03.
- **Words:** the sheet says *"tarea"* (the app's word for assignments, MOB-003): title *"Mencionar una tarea"*, empty state *"Sin tareas que coincidan"*, *"Cancelar"*.
- **Context:** a direct conversation passes its `studentId`. *Escribir* (new message) passes the chosen child. Channel replies pass the channel's `courseId` and `schoolId`. All go to `GET /v1/assignments/mentionable`, debounced 200 ms.
- **Where:** `mob-composer` (direct replies, channel replies) and the full-screen *Escribir* composer (`new-message.ts`). The trigger logic is shared with S03: reuse `findMention` from `libs/ui` rather than re-implementing it.
- **Accessibility:** the sheet is a dialog with a labelled search field. Rows are buttons with the accessible name *"{title}, {KEY}, {course}"*. Focus returns to the message box on close.

## Layers touched
- [x] **Prisma / Nest:** none (reuses S03's endpoint).
- [x] **`libs/ui`:** none; only if needed, e.g. exporting `findMention` or a helper that replaces the `#query` at the caret.
- [x] **Mobile (`apps/mobile`):**
  - a `MentionSheet` component built on the `libs/ui` sheet and option rows;
  - `composer.ts` and `new-message.ts` detect the trigger, open the sheet, and insert the result into the draft (`[(draft)]` model);
  - context passed in from `direct-view.ts`, `channel-feed.ts` and `new-message.ts`.
- [x] **Tests:**
  - Mobile unit: trigger rules, pre-filled search, insertion and caret, closing leaves the text, no sheet offline, context passed per screen.
  - Playwright (mobile project) `@FR-ACA-003.9`: the parent types `#`, searches, picks, sends, and sees the chip. Run it in the `after-mentions-mobile` project (S04) so counts asserted elsewhere don't move.

## Out of scope for this slice
- Students and teachers on mobile (MOB-006, MOB-007).
- A dedicated "#" button on the keyboard toolbar.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test): the sheet reads only `GET /assignments/mentionable`, which S03's API tests already cover (other organizations, other children); it adds no access path
- [x] FRD slice table + `capabilities.md` updated

## Build notes
- **Files (all in `apps/mobile/src/app/messages/`):** `mention-sheet.ts` (`mob-mention-sheet`: the sheet), `mention-field.ts` (`mobMention`: a directive on the message `<textarea>` that detects the trigger and does the insertion). `composer.ts` gets a `mentions` input and `new-message.ts` a `[mobMention]` binding; `direct-view.ts` passes `{ studentId }` of the conversation, `channel-feed.ts` `{ courseId, schoolId }` of the channel, `new-message.ts` `{ studentId: forChild() }`. No `libs/ui` or API change: `findMention` was already exported, and the sheet is built from `ui-sheet`, `ui-option-row`, `uiField`/`uiInput`, `uiButton`, `uiSkeleton`.
- **Directive, not a component per screen.** `mob-composer` and the full-screen *Escribir* box are different markup, so the logic lives in one directive both use. A `null` or missing context turns it off (so `mob-composer` without `[mentions]` is unchanged). On `input` it runs `findMention` at the caret; a match opens the sheet with `initialQuery` = the text between `#` and the caret. On a pick it replaces the whole `#word` (`start`..`end`, as S03) with `KEY ` , puts the caret after it and dispatches an `input` event, which `mob-composer` turns into `[(draft)]` and *Escribir* into its `body` signal. When the sheet has closed it focuses the box again and re-sets the caret (the keyboard comes back where the browser allows it).
- **The sheet lives on `<body>`, not next to the box.** The directive creates `MentionSheet` with `createComponent`, attaches it to the `ApplicationRef` and appends it to `document.body`. Both screens wrap the box in a `<form>`; inside it, Enter in the sheet's search field would have sent the message.
- **Dismissal.** Closing without a pick ("Cancelar", "Cerrar", backdrop, swipe, Android back) leaves the text and remembers that `#`; it stays shut while the caret is in that word (as Esc does on the web) and opens again for the next one. Opening again programmatically sets `open` on the instance: `ComponentRef.setInput` ignores a value equal to the last one it set, and the sheet closes itself.
- **Only typing and pasting open it** (`inputType` starting with `insert`). Deleting back to a lone `#` does not reopen the sheet in the parent's face. This differs from the web, where any caret move into a `#word` opens the list; a phone's keyboard does not have arrow keys, so there is no equivalent.
- **Search.** `rxResource` keyed on `{ search, context }` with a 200 ms `timer` before the request; a new key unsubscribes from the previous timer or request, so a stale answer never lands (`mention-field.spec.ts` checks `cancelled`). Unlike web's `AssignmentMentionSource`, a failed request shows "No se pudieron cargar las tareas" with *Reintentar*, not "nothing matches": on a phone, a dropped signal should not read as "you have no assignments". Loading is three skeleton rows (`role="status"`). Focus goes to the search field after the sheet's own focus on "Cerrar".
- **Rows** are `ui-option-row`s (so a `radio` in the a11y tree, as in the child switcher and recipient sheet) with `[label]="title, KEY, course"`; the row shows title, then `KEY · course`. They are at least 60 px tall; "Cancelar" is a large ghost button (48 px) in the sheet's footer. Tap feedback comes from the app's global pressed state (MOB-001-S09).
- **Offline.** The directive checks `Connectivity.offline()` and the box's `readOnly`; no sheet opens.
- **Tests.** Mobile unit `mention-field.spec.ts` (24: opens after start, space, line break, `(`, `¿`, `¡`, quote; stays shut for `C#`, no `#`, `MAT#7`, deleting back to `#`, no context; title, focused and labelled search field, pre-filled with the query, skeleton rows while loading; row text and accessible name; 200 ms debounce and cancelled stale request; empty state; pick at the end and in the middle, draft model, caret and focus; "Cancelar" and "Cerrar" leave the text and don't reopen in the same word; opens again after a pick; offline no sheet; context sent for a child and for a channel), plus one context test each in `direct-view.spec.ts`, `new-message.spec.ts` and `channel-view.spec.ts`. Playwright `mobile/mention-sheet.after-mentions.spec.ts` (`@FR-ACA-003.9`, three tests in `after-mentions-mobile`): types `#`, sees the sheet with the focused search and rows (at most 8, 44-point targets), searches, picks, checks text, focus and caret, sends and sees the chip; "zzz" shows the empty state, "Cancelar" and the backdrop leave `#`; offline the box is read-only and no sheet opens. It writes one direct message to Paula (the teacher's first, so the conversation exists), like the S04 spec.
- `bun run openapi`: no change (no API change).
