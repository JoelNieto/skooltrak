# ACA-003-S03 — `#` suggestions in web composers

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.8; BR-ACA-003.11 |
| **Status** | In progress: built on branch `claude/inspiring-mendel-7zc8eb` (commit `feat(ACA-003-S03): # suggestions in web composers`), awaiting review |
| **Branch** | `claude/inspiring-mendel-7zc8eb` (added to PR #200 with S01–S02) |
| **Estimate** | 2 days |
| **Depends on** | [ACA-003-S02](ACA-003-S02-message-mentions.md) (mentions resolve on send) |

## User-visible outcome
"As a teacher writing in my course channel, I type `#gu` and pick *MAT7-12 · Guía 4: fracciones* from a short list. I don't have to remember or look up the key."

## Acceptance criteria
```gherkin
Scenario: the list opens on "#" with the conversation's course first @FR-ACA-003.8
  Given teacher T is writing a post in the channel of "Matemáticas 7°"
  When T types "Recuerden #"
  Then a list opens under the text box with at most 8 assignments T may see
  And the assignments of "Matemáticas 7°" come first, newest due date first
  And each row shows the key, the title and the course

Scenario: filtering by key or title @FR-ACA-003.8
  When T types "#guia"
  Then "MAT7-12 · Guía 4: fracciones" is listed
  When T types "#mat7-1"
  Then the assignments whose key starts with "MAT7-1" are listed

Scenario: picking with the keyboard @FR-ACA-003.8
  Given the list shows "MAT7-12 · Guía 4: fracciones" first
  When T presses Arrow down, then Enter
  Then "#guia" in the text is replaced by "MAT7-12 " and the list closes
  And after sending, readers see the chip "MAT7-12 · Guía 4: fracciones"

Scenario: leaving the list @FR-ACA-003.8
  When T presses Esc
  Then the list closes and "#guia" stays as typed
  And typing a space or moving the caret out of the "#…" word also closes it

Scenario: nothing matches @FR-ACA-003.8
  When T types "#zzz"
  Then the list reads "Sin asignaciones que coincidan"

Scenario: a parent sees only their children's work @FR-ACA-003.8
  Given parent P is writing to the teacher of their child Ana
  When P types "#"
  Then the list holds only assignments dated for Ana's groups, Ana's courses first

Scenario: a student outside the course @FR-ACA-003.8
  Given student "outsider" is in no group of "Matemáticas 7°"
  When outsider types "#mat7" in a reply
  Then no "Matemáticas 7°" assignment is listed

Scenario: no permission, no list
  Given office staff without VIEW_ASSIGNMENTS answer in the school inbox
  When they type "#"
  Then no list opens
  And GET /v1/assignments/mentionable answers 403 for them

Scenario: other organizations @FR-ACA-003.8
  When a teacher of another organization calls GET /v1/assignments/mentionable?schoolId={our school}
  Then the response holds none of our assignments
```

## Decisions
- **What is inserted:** the bare key plus a space (`MAT7-12 `), replacing `#` and the typed query. Bare keys are mentions (Q2), and the text reads more naturally without `#`.
- **When the list opens:** on `#` at the start of the text or after a space, line break or opening punctuation (`(`, `¿`, `¡`, `"`). It stays open while the caret is inside that `#word` (letters, digits and `-`). `#` inside a word (`C#`) doesn't open it.
- **Context sent with the query (BR .11):**
  - channel: its `courseId` (course and assignment Q&A channels) and `schoolId`;
  - direct conversation: its `studentId` (the child) and school;
  - inbox conversation: its `schoolId` and child, if any.
- **Ranking:** assignments of the context course (or of the child's courses) first, then the rest. Within each group, the latest due date the caller sees first: the most recent `AssignmentDate` of their groups, or `Assignment.date` for staff. Up to 8.
- **Matching:** the query without `#` is compared, case- and accent-insensitively, with the start of the key, or with any part of the title.
- **Visibility:** the same rule S02 uses to draw a chip for a reader (organization, then `courseScope`, then for students and parents a date for one of their groups). The list never offers an assignment that would render as plain text for its author.
- **Hint:** under composers whose author holds `VIEW_ASSIGNMENTS`, a muted line reads *"Escribe # para mencionar una asignación"*.

## Layers touched
- [x] **Prisma:** none.
- [x] **Nest (`assignments`):** `GET /v1/assignments/mentionable?search=&courseId=&studentId=&schoolId=` (`VIEW_ASSIGNMENTS`), declared before `:id`. It returns `{ id, key, title, courseId, courseName, dueDate }[]`, at most 8. `courseId`, `studentId` and `schoolId` only re-rank results and never widen what the caller may see. A `studentId` that isn't the parent's child, or that belongs to another organization for staff, is ignored. Debounced client-side; no server cache.
- [x] **OpenAPI:** `bun run openapi`.
- [x] **`libs/ui`:** a `uiMentionTrigger` directive for `<textarea>`/`<input>` plus a popover listbox component (combobox pattern: `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`; arrow keys, Enter, Tab, Esc). It emits the query and inserts the chosen text at the caret. It has no knowledge of assignments: the app passes the options in. Use or extend an existing `libs/ui` overlay or listbox if there is one (the ⌘K palette has a list pattern). Add a Storybook story if the library has stories for similar components.
- [x] **Angular (`apps/web-dashboard`):** a small `AssignmentMentionSource` (data access: `httpResource`/service, debounce 200 ms) wired into the composers in `communication/channel.ts` (post and reply), `direct.ts` (new conversation and reply) and `inbox.ts`. Not in `direct-reports.ts`: that text box is the admin's resolution note, not a message. Loading shows skeleton rows; empty shows *"Sin asignaciones que coincidan"*.
- [x] **Tests:**
  - Nest unit: ranking (context course first, then due date), key-prefix and title matching with accents, the cap of 8, student and parent scope (dated groups only), `studentId` not a child ignored, other organization returns nothing, `STAFF` gets 403.
  - `libs/ui` unit: the trigger rules (start, after space or `¿`, not inside a word), keyboard navigation, insertion and caret position, Esc.
  - Playwright `@FR-ACA-003.8`: the teacher picks with the keyboard in a course channel and the sent post shows the chip; a parent's list in a direct message holds only the child's work; the outsider's list holds no "Matemáticas 7°" assignment.

## Build notes
- **One reader rule:** `AssignmentAccessService.readableAssignments(user)` returns the rule S02 uses for chips as a Prisma `where` (staff: the course's organization; students and parents: for each of their students, the organization, an active enrollment in the course, and an `AssignmentDate` for the student's group) plus the groups whose dates the caller sees. `AssignmentMentionsService.forReader` (chips) now runs its one query with that `where` instead of checking `courseScope` per course, and `mentionable` (this slice) uses the same `where`, so the list never offers an assignment that would render as plain text. Behaviour of the chips is unchanged (the S02 tests pass against the new query).
- **Endpoint:** `GET /v1/assignments/mentionable?search=&courseId=&studentId=&schoolId=` (class-level `VIEW_ASSIGNMENTS`, so `STAFF` gets 403), declared before `:id`, in `AssignmentMentionsService.mentionable`. `search` is stripped of `#`. Ranking: the context course, or the courses the child is actively enrolled in, then the context `schoolId`, then the rest; within each, the latest due date the caller sees (`AssignmentDate` of their groups; `Assignment.date` for staff), then key. At most 8. `courseId` and `schoolId` only re-rank. `studentId` counts only if it is the parent's child, the student's own record, or (staff) a student of their organization; otherwise it is ignored.
- **Matching without `unaccent`:** no migration creates the extension, so Postgres narrows and the server folds accents. Per scope (all visible, and the context course on its own so a busy school can't push it out) it reads the newest 400 visible assignments and, when there is a query, up to 100 whose key starts with it or whose title contains it (`mode: 'insensitive'`, accents as typed). The union is filtered in JS with accents and case folded (key prefix or title substring). A school with more than 400 visible assignments per scope can miss an old one whose title differs from the query only by an accent; typing the key prefix always finds it.
- **`libs/ui`:** `uiMentionTrigger` (`mention-trigger.ts`, with the pure `findMention` rule), `ui-mention-list` (the popover, a CDK overlay in the top layer so it also shows above dialogs) and `MentionSource`/`MentionOption` (`mention-option.ts`). `ThreadComposer` takes a `[mentions]` source and shows its hint, so every reply and message composer picks it up. Picking sets the value, puts the caret after `KEY `, and dispatches an `input` event, which `ngModel`, signal forms and `(input)` handlers all listen to (unit-tested with each). Story: `Patterns/Mention trigger`.
- **Keyboard:** nothing is highlighted when the list opens. Arrow down/up move (wrapping), Enter or Tab pick the highlighted row, Esc closes and leaves the text; with no highlighted row, or while loading or empty, Enter and Tab keep their usual meaning (Enter sends a message, Tab moves focus). The slice's "Arrow down, then Enter" follows from this.
- **ARIA:** the text box keeps its native role while the list is closed (the e2e specs and screen readers find composers as `textbox`; it still has `aria-autocomplete="list"`). While open it becomes `role="combobox"` with `aria-expanded`, `aria-controls` (the listbox) and `aria-activedescendant`.
- **Web:** `communication/assignment-mention-source.ts` (`AssignmentMentionSource`, `injectAssignmentMentions`): `HttpClient` with `switchMap` and a 200 ms timer (so a newer query cancels the older request), `null` without `VIEW_ASSIGNMENTS` (`Auth.hasPermission`), which also hides the hint. Wired in `channel.ts` (post box; replies through `ChannelReplies` `[mentions]`; the course page's *Canales* tab embeds `channel.ts`, so it gets it too), `direct.ts` (new message and the reply box) and `inbox.ts` (reply box). Context: channel `courseId` + `schoolId`; direct `studentId` (the child) + school; inbox `schoolId` + `studentId`. Not in `direct-reports.ts` (the admin's resolution note) or the report-reason box.
- **OpenAPI:** `bun run openapi` regenerated the client; entity classes have no Swagger properties in this API, so the generated `MentionableAssignment` is an open object and the web uses `MentionableAssignment` from `libs/shared` instead (like the communication types).
- **Tests:** Nest unit in `assignment-mentions.spec.ts` (ranking, accents, cap 8, student and parent scope, non-child `studentId`, other organization, no permission; its Prisma stand-in now evaluates the `where` it receives) and `assignment-access.spec.ts` (`STAFF` refused by the guard); `libs/ui` `mention-trigger.spec.ts`; web `assignment-mention-source.spec.ts`; Playwright `assignment-suggestions.after.spec.ts` (`@FR-ACA-003.8`, in the `after-mentions` project with S02's: it only creates channels, no direct messages, so it changes no count other specs assert).

## Out of scope for this slice
- The mobile composer (S07), ⌘K (S05).
- Suggesting anything other than assignments.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
