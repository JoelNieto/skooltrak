# ACA-003 — Assignment keys and mentions

| | |
|---|---|
| **Status** | In build (S01–S05 built, awaiting review; Q1, Q2 decided 2026-12-07; Q3–Q5 deferred) |
| **Context** | ACA — Academics (see [capabilities](../capabilities.md#aca-academics)); mentions render inside COM surfaces |
| **Owner** | — |
| **Last updated** | 2026-12-07 |
| **Related** | [COM-003](COM-003-channels-and-direct.md) (channels, replies, direct messages, assignment Q&A channels FR .17) · [COM-004](COM-004-parent-initiated-messages.md) (parent → teacher messages, school inbox) · [ACA-001](ACA-001-course-experience.md) (course page, *Asignaciones*) · [DSG-001](DSG-001-premium-visual-pass.md) FR .13 (⌘K palette) · [MOB-003](MOB-003-family-mobile-experience.md) S08 (assignment page in the app) · current code: `prisma/schema.prisma` `Assignment` (:632), `Course.code` (:422, `@@unique([schoolId, code])`); `apps/dashboard-backend/src/app/assignments/` (`assignment-access.service.ts` is the visibility rule); `apps/dashboard-backend/src/app/communication/` (`channels.service.ts`, `direct.service.ts`, `inbox.service.ts`); `apps/dashboard-backend/src/app/courses/course-code.ts`; receipt sequence pattern `finance/payments.service.ts:124` |

## 1. Problem & outcome
Today an assignment has no name people can say or type. It is identified by a cuid (`/assignments/clx…`) and a free-text title, and titles repeat across courses and years (*"Tarea 3"*, *"Proyecto final"*).
- A parent writing to a teacher about a piece of work describes it in words ("la tarea de mate del martes"). The teacher has to go and find which one.
- A teacher announcing a change in a channel ("se extiende la entrega de la guía 4") can't link the assignment. Members search for it themselves.
- Message bodies are plain text everywhere (`ChannelPost.body`, `ChannelReply.body`, `DirectMessage.body`). There is no autolinking and no mention of any kind; composers are plain `<textarea>`s.

When this ships, every assignment has a short, stable **key**, such as **`MAT7-12`**, shown next to its title wherever it appears. Anyone can type that key in a channel post, a reply, a direct message or an inbox message, or pick the assignment from a `#` suggestion list. The key then shows as a chip with the assignment's title. Each reader who may see the assignment can open it with one tap; other readers see only the plain key.

**Success metric:** *proposal:* 8 weeks after S03, at least 25 % of direct conversations that parents start with teachers contain an assignment mention, and the median time to the teacher's first reply in those conversations is lower than in conversations without one. Both are measured from stored mentions (S02) and existing message timestamps.

## 2. Personas & access
No new permission keys. A mention never shows anyone more than they can already see.

| Persona | Can | Permission | Scope |
|---|---|---|---|
| Teacher | See keys on assignments; mention assignments in channel posts, replies and direct messages; open mentioned assignments | `VIEW_ASSIGNMENTS` (+ `COMMUNICATION_CHANNELS` / `COMMUNICATION_DIRECT` to write) | Assignments they can see today (`AssignmentAccessService`): all groups of courses in their organization |
| School admin | Same, for every assignment in the organization | All | Organization |
| School office staff | Mention assignments in inbox answers. They see mentions as plain keys: the seeded `STAFF` role has no `VIEW_ASSIGNMENTS` (Q4) | `COMMUNICATION_INBOX` | Organization |
| Student | See keys; mention in channel replies; open mentioned assignments of their own groups | `VIEW_ASSIGNMENTS` + `COMMUNICATION_VIEW` | Own class groups |
| Parent | See keys; mention in direct messages and inbox messages; open mentioned assignments of their children | `VIEW_ASSIGNMENTS` + `COMMUNICATION_DIRECT` / `COMMUNICATION_INBOX` | Linked children's class groups (may span organizations, BR-HOM-001.9) |

## 3. Functional requirements
**Keys**
- **FR-ACA-003.1**: Every assignment has a key of the form `{PREFIX}-{n}`, e.g. `MAT7-12`, given when it is created (BR .1–.3). Existing assignments get one when this ships (BR .4).
- **FR-ACA-003.2**: The key appears next to the title, in a monospace muted chip, on: the assignment page, the *Asignaciones* list (`/assignments`), the course page (*Resumen* and *Asignaciones*), the student's work list, the assignment's Q&A channel header, and the assignment page in the mobile app. On the assignment page a **Copiar** button copies the key (*"Clave copiada"*).
- **FR-ACA-003.3**: Opening `/assignments/{key}` (e.g. `/assignments/MAT7-12`) opens the same page as `/assignments/{id}`, for anyone who may see that assignment (BR .6, .7).
- **FR-ACA-003.4**: In the *Asignaciones* list, typing a key (or its start, `MAT7-1`) in the search box finds the assignment by key as well as by title.
- **FR-ACA-003.5**: The ⌘K palette (DSG-001 FR .13) finds an assignment by its exact key or title and opens it. Only assignments the user may see are offered.

**Mentions**
- **FR-ACA-003.6**: When a message is sent — channel post, channel reply, direct message, inbox message — every key in its text that matches an assignment the **author** may see becomes a **mention** (BR .8, .9). The text is stored as written.
- **FR-ACA-003.7**: Each reader sees a mention as a chip: key + current title (*"MAT7-12 · Guía 4: fracciones"*). Pressing it opens the assignment (web: `/assignments/{key}`; app: the assignment page of MOB-003-S08 for the matching child). A reader who may not see the assignment, or a mention whose assignment was deleted, sees the plain key text with no title and no link (BR .10).
- **FR-ACA-003.8**: In any web composer, typing `#` opens a suggestion list of assignments the author may see, filtered as they type by key or title. It lists at most 8, the conversation's course first (BR .11), then the newest by due date. Each row shows key, title and course. **Arrow down** highlights a row; **Enter**, **Tab** or a click inserts the highlighted key (with no row highlighted, Enter keeps sending the message); **Esc** closes the list and leaves the `#` as typed.
- **FR-ACA-003.9**: The same suggestion list is available in the mobile composer (MOB-003 *Responder* / *Escribir*) as a bottom sheet of rows opened by `#`.
- **FR-ACA-003.10**: *Proposal (Q3):* staff see on the assignment page a **Mencionada en** section: the channels and conversations they can open where the assignment was mentioned, newest first, with the author and date. Students and parents don't see it.

## 4. Business rules
- **BR-ACA-003.1**: **Prefix** *(decided 2026-12-07, Q1)*. The prefix is the course's `code` at the moment the assignment is created, upper case, letters and digits only. A course whose code has anything else (spaces, accents, dashes) has those characters dropped; if nothing is left, the prefix is `T`.
- **BR-ACA-003.2**: **Number.** `n` counts up from 1 per **school and prefix**, not per course. Two assignments never share a key in a school, even after a course's code changes and the old code goes to another course. Numbers are given in creation order, inside the same transaction as the assignment (row-locked counter, the receipt-number pattern). A failed create may leave a gap; numbers are never reused.
- **BR-ACA-003.3**: **Stable.** A key never changes. Editing the assignment (title, dates, course code) keeps it. Moving an assignment to another course is not possible today; if it becomes possible, the key stays.
- **BR-ACA-003.4**: **Existing assignments** are numbered per school and prefix in `createdAt` order, by the migration that adds keys.
- **BR-ACA-003.5**: **Unique per school.** `(schoolId, key)` is unique. Keys are not unique across schools of one organization: two schools may each have `MAT7-12`.
- **BR-ACA-003.6**: **Looking up a key** (route, search, mention) only considers assignments in the caller's organizations (for parents, their children's), and resolves in this order:
  1. the school of the current context (the channel's or conversation's school, the course page's school, or the selected school);
  2. otherwise, the caller's only match across their schools.

  No match, or more than one, is *"Asignación no encontrada"* (404 from `GET /assignments/by-key/:key`; plain text in a message).
- **BR-ACA-003.7**: **Same visibility as today.** Opening by key applies `AssignmentAccessService` exactly as `GET /assignments/:id` does. An assignment the caller may not see answers like one that doesn't exist (`404 Asignación no encontrada`), so a key can't be used to probe other groups or schools.
- **BR-ACA-003.8**: **What counts as a key in text** *(decided 2026-12-07, Q2: with or without `#`)*. Case-insensitive `PREFIX-n` with an optional leading `#`, bounded by a non-letter/non-digit on both sides (`mat7-12`, `#MAT7-12`, `(MAT7-12).` match; `XMAT7-12`, `MAT7-12a` don't). Text inside a URL is not matched. At most 20 mentions are kept per message; the rest stay plain text.
- **BR-ACA-003.9**: **Resolved by the author, once.** Mentions are resolved when the message is sent, as the author, and stored with the message (assignment and the key as written). Later changes to who may see the assignment don't add or drop mentions; they only change how each reader sees them (BR .10). A key the author may not see stays plain text for everyone, so a mention never reveals that an assignment exists.
- **BR-ACA-003.10**: **Rendered per reader.** For each message the API returns its mentions **only** with the details the reader may see: key, assignment id, title and course name when the reader may see the assignment, and nothing beyond the key otherwise. A deleted assignment is returned as key only. The client never infers titles from anywhere else.
- **BR-ACA-003.11**: **Suggestions are scoped.** `#` suggestions list only assignments the author may see. In a course channel, an assignment Q&A channel or a conversation about a child, that course's (or that child's courses') assignments come first. Suggestions never cross organizations, except a parent's children's organizations.
- **BR-ACA-003.12**: **Plain text stays the source of truth.** Message bodies remain plain strings; mentions are stored alongside them. Emails, push notifications and the digest (MOB-002) show the body as written (the key as text) — no titles, since the recipient isn't checked there.

## 5. Data
- **`Assignment`**: new `key String` and `keyNumber Int`; `@@unique([schoolId, key])`.
- **New `AssignmentKeySequence`**: `schoolId`, `prefix`, `last Int`; `@@id([schoolId, prefix])`. Locked and incremented in the create transaction (BR .2).
- **New `MessageMention`**: `id`, `assignmentId String?` (`onDelete: SetNull`), `key String` (as written, upper-cased), exactly one of `channelPostId`, `channelReplyId`, `directMessageId` (cascade on delete); indexes on `assignmentId` (for FR .10) and on each message id.
- **Tenancy:** keys are unique per school; every lookup is filtered by the caller's organization (parents: children's organizations) and then by `AssignmentAccessService` (BR .6, .7). Mention rows inherit the visibility of their message.
- **Audit:** none beyond the stored mention (author and time come from the message).

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /v1/assignments/:id` | Unchanged, plus `key` in the response | `VIEW_ASSIGNMENTS` | .2 |
| `GET /v1/assignments/by-key/:key?schoolId=` | Resolve a key to the assignment (BR .6, .7) | `VIEW_ASSIGNMENTS` | .3 |
| `GET /v1/assignments`, `by-school`, `by-course` | Add `key`; `GET /v1/assignments` gains an optional `search` (key prefix or title) | unchanged | .2, .4 |
| `GET /v1/assignments/mentionable?search=&courseId=&studentId=&schoolId=` | Up to 8 suggestions (BR .11) | `VIEW_ASSIGNMENTS` | .5, .8, .9 |
| `POST` channel post / reply, direct and inbox send | Unchanged input; server resolves mentions (BR .8, .9) | unchanged | .6 |
| `GET` channel posts / replies, direct and inbox messages | Each message adds `mentions: [{ key, assignmentId?, title?, courseName? }]` per reader (BR .10) | unchanged | .7 |
| `GET /v1/assignments/:id/mentions` | *Proposal (Q3):* where it was mentioned, filtered to what the caller can open | `MANAGE_ASSIGNMENTS` | .10 |

Events / side effects: none. A mention sends no notification of its own (it isn't a person); the message's own notifications are unchanged.

## 7. UX
- **Key chip:** `libs/ui` badge, neutral tone, tabular monospace; placed before the title in lists and above the title on the assignment page.
- **Mention chip** (inside message text): same badge with the title after a middle dot, truncated to one line; course colour dot (ACA-001 BR .11) at the start. Plain-key fallback is ordinary text.
- **Suggestion list:** anchored popover under the caret on web (listbox, arrow keys, Enter, Esc); bottom sheet on mobile (MOB-005 sheet + option rows). Empty: *"Sin asignaciones que coincidan"*. Loading: skeleton rows.
- **States:** a key that doesn't resolve on `/assignments/{key}` shows the existing not-found state *"Asignación no encontrada"*.
- Copy: *"Copiar clave"*, *"Clave copiada"*, *"Mencionada en"*, *"Escribe # para mencionar una asignación"* (composer placeholder hint, web).

## 8. Non-functional
- **Performance:** mention rendering adds one batched lookup per page of messages (all mentioned assignment ids at once, then one visibility check per course/group set), not one per message. Suggestions are debounced 200 ms, like ⌘K.
- **Accessibility:** the mention chip is a link with an accessible name *"Asignación MAT7-12, Guía 4: fracciones"*; the suggestion list follows the combobox/listbox pattern.
- **Privacy (minors):** titles and course names are only sent to readers who may see the assignment (BR .9, .10). Keys themselves carry no personal data.
- **i18n:** UI copy in Spanish; keys are language-neutral.
- **Offline (mobile):** cached messages show the mention chips as last loaded (MOB-003-S06); opening one offline shows the cached assignment if any.

## 9. Out of scope
- Mentioning people (`@nombre`) and notifying them.
- Keys and mentions for other things: quizzes, grades, courses, files (Q5).
- Rich text or markdown in messages; editing sent messages.
- Showing titles in emails and push notifications (BR .12).
- Renaming or re-numbering keys by hand.

## 10. Open questions
- [x] **Q1: Key format.** **Decided 2026-12-07: (a) course code + number** (BR .1). Course codes are generated from the subject's name per school (`course-code.ts`): the math courses of 7°, 8° and 9° get `MAT`, `MATE`, `MATEM`, unless an admin set a code. Options:
  - **(a) Course code + number** (`MAT7-12`; BR .1 as written). Meaningful, but only as good as the course codes. S01 could add a one-time cleanup prompt for admins.
  - **(b) Subject code + group/grade + number** (`MAT-7A-12`). Readable without admin work, but longer, and a course spans several groups.
  - **(c) One school-wide sequence** (`T-482`). Shortest and simplest, but says nothing about the course.
  
  *Recommendation: (a).*
- [x] **Q2: Bare keys.** **Decided 2026-12-07: recognise both** (BR .8). Should a key typed without `#` (BR .8) become a mention, or only `#MAT7-12` and picks from the list? Recognising bare keys is friendlier for parents; false matches are unlikely because only real, visible keys resolve.
- [x] **Q3: "Mencionada en".** Keep FR .10 (backlinks for staff), or drop it? **Decided 2026-12-07: deferred.** Ship S01–S05 and S07 first, then revisit S06 once there's evidence teachers mention assignments often enough for back-links to pay off.
- [ ] **Q4: Office staff.** The seeded `STAFF` role has no `VIEW_ASSIGNMENTS` (`prisma/scripts/seed-roles-permissions.ts:172`), so staff answering the inbox see mentions as plain keys (BR .10). Granting it would also open every assignment page to them. **Deferred:** S02 ships with plain keys for staff.
- [ ] **Q5: Other entities.** Quizzes are the obvious next candidate (`Q-…`). **Deferred.**

## 11. Slices
Listed in build order.

| Slice | Title | FRs | Status |
|---|---|---|---|
| [ACA-003-S01](../slices/ACA-003-S01-assignment-keys.md) | Every assignment has a key, shown in lists and on its page, and opens at `/assignments/{key}` | .1, .2, .3, BR .1–.7 | In progress: built, awaiting review |
| [ACA-003-S02](../slices/ACA-003-S02-message-mentions.md) | Keys typed in web messages (channels, replies, direct, inbox) become mention chips, per reader | .6, .7, BR .8–.10, .12 | In progress: built, awaiting review |
| [ACA-003-S03](../slices/ACA-003-S03-mention-suggestions.md) | `#` suggestion list in web composers | .8, BR .11 | In progress: built, awaiting review |
| [ACA-003-S04](../slices/ACA-003-S04-mobile-mention-chips.md) | Mention chips in the mobile app open the assignment page | .7 (mobile) | In progress: built, awaiting review |
| [ACA-003-S05](../slices/ACA-003-S05-find-by-key.md) | Find by key: *Asignaciones* search and ⌘K | .4, .5 | In progress: built, awaiting review |
| ACA-003-S06 | *Mencionada en* on the assignment page (staff) | .10 | Deferred (Q3, 2026-12-07) |
| [ACA-003-S07](../slices/ACA-003-S07-mobile-mention-sheet.md) | `#` suggestion sheet in the mobile composer | .9 | In progress: built, awaiting review |
