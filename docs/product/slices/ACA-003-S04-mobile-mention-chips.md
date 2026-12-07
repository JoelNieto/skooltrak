# ACA-003-S04 — Mention chips in the mobile app

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.7 (mobile); BR-ACA-003.10 |
| **Status** | In progress: built, awaiting review |
| **Branch** | `claude/inspiring-mendel-7zc8eb` (added to PR #200 with S01–S03) |
| **Estimate** | 1–2 days |
| **Depends on** | [ACA-003-S02](ACA-003-S02-message-mentions.md) (mentions per reader) · [MOB-003-S08](MOB-003-S08-tarea.md) (assignment page in the app) |

## User-visible outcome
"As a parent reading the teacher's message in the app, I see *MAT7-12 · Guía 4: fracciones* as a chip. Tapping it opens that assignment for the right child."

The app is for guardians in this release (MOB-001), so this slice serves parents only. Students and teachers on mobile come with MOB-006 and MOB-007.

## Acceptance criteria
```gherkin
Scenario: a chip in a direct message opens the assignment @FR-ACA-003.7
  Given teacher T wrote "Revisen MAT7-12 antes del viernes" to parent P about Ana
  And "MAT7-12" is dated for Ana's group
  When P opens the conversation in the app
  Then P sees the chip "MAT7-12 · Guía 4: fracciones" inside the message
  And tapping it opens Ana's assignment page for "Guía 4: fracciones"

Scenario: chips in channel posts and replies @FR-ACA-003.7
  Given a course channel post and a reply each mention "#MAT7-12"
  When P reads the channel in the app
  Then both show the chip

Scenario: the right child @FR-ACA-003.7
  Given P has two children, Ana in 7° and Luis in 8°
  And a school-wide post mentions an assignment dated only for 8°
  When P taps the chip
  Then Luis's assignment page opens

Scenario: the conversation's child wins @FR-ACA-003.7
  Given both of P's children see "MAT7-12"
  And the direct conversation is about Ana
  When P taps the chip
  Then Ana's assignment page opens

Scenario: no access, plain text @FR-ACA-003.7
  Given a post mentions an assignment none of P's children see
  Then P sees the plain key, not a chip

Scenario: offline @FR-ACA-003.7
  Given P read the conversation while online
  When P opens it offline
  Then the chips show as last loaded (MOB-003-S06)
```

## Decisions
- **Which child (API):** for a `PARENT` reader, each visible mention also carries `courseId` and `studentId`. `studentId` is the conversation's child when that child sees the assignment; otherwise the first of the parent's children, by first name, who sees it. This reuses `readableAssignments` (one row per child), so it adds no query per mention. Other readers get no `studentId`; `courseId` may be returned to everyone who sees the assignment.
- **Link target:** `courses/{studentId}/{courseId}/assignments/{assignmentId}`, the MOB-003-S08 page. It is not a key route: the app's assignment page is per child.
- **Component:** reuse `lib-message-text` from `libs/ui` (already imported by mobile through `@/ui`). Give it a way to build the link for a mention, such as an input function returning a router path or `null`. The web keeps `/assignments/{key}`. The mobile chip uses the app's tap feedback (MOB-001-S09) and a 44-point hit area (MOB-001-S06).
- **Previews stay plain:** the Mensajes list, Inicio cards and notifications (BR .12).

## Layers touched
- [x] **Prisma:** none.
- [x] **Nest:** `AssignmentMentionsService.forReader` adds `courseId` for visible mentions, and `studentId` for parent readers (decision above). It needs the conversation's child as an optional argument from `direct.get` (and from inbox reads, if the app shows inbox conversations through the same view). Shared type: `MessageMention` gains `courseId?` and `studentId?`.
- [x] **OpenAPI:** `bun run openapi` (likely no diff: communication responses aren't typed there).
- [x] **`libs/ui`:** `lib-message-text` accepts an optional link builder; the default stays the web's `/assignments/{key}`.
- [x] **Mobile (`apps/mobile`):**
  - `messages/channel-feed.ts` (posts and replies) and `messages/direct-view.ts` render `lib-message-text` with the mobile link builder. The inbox reuses `direct-view` if it routes there.
  - Keep `whitespace-pre-wrap`, bubble styles and the existing `<p>` structure so current tests and locators still hold.
  - Optimistic sent messages have no `mentions` until the server replies. Show them as plain text, then swap in the server's message, or refetch, so the chips appear.
- [x] **Tests:**
  - Nest unit: parent with two children (right child, conversation child wins), parent whose children don't see it (key only), teacher reader gets no `studentId`.
  - Mobile unit: the chip renders and links to the right path; plain text without details.
  - Playwright (mobile project) `@FR-ACA-003.7`: parent opens a direct message with a mention, taps the chip and lands on the assignment page.

## Build notes
- **Which child, in one query:** `AssignmentAccessService.readableAssignments` now also returns `students`, the per-student rows its rule is built from (id, first name, organization, group; empty for staff). For a `PARENT` reader, `forReader` adds to its single assignment query each assignment's active enrolments of those children and its dates for their groups, and a child "sees" an assignment when organization, enrolment and group date all match (the same three conditions as the rule). The conversation's child wins if they see it; otherwise the first by first name (then id). A conversation child that isn't one of the parent's own is ignored. Visible mentions get `courseId` (every reader that may see the assignment); only parents get `studentId`; keys-only mentions are unchanged.
- **Threading the child:** `forReader(user, messages, { studentId })`. `direct.get` passes the conversation's child. The school inbox is read by parents through the same `direct.get` (kind `SCHOOL_INBOX`), so that covers it; `inbox.get` is the staff view (the readers there are never parents) and is unchanged, as are channel posts and replies (no conversation child; first by first name).
- **`lib-message-text`:** new inputs `[link]` (`MentionLink`: mention to router commands, a path string, or `null`; default `webMentionLink`, `/assignments/{KEY}`) and `[chipClass]`. A `null` leaves the key as written, in plain text. The web is untouched (same default).
- **Mobile:** `messages/mention-link.ts` builds `['/courses', studentId, courseId, 'assignments', assignmentId]` and returns `null` when any of the three is missing, so a response without them (an older cached one) is plain text. `direct-view.ts` (bubbles) and `channel-feed.ts` (posts and replies, so also a course's *Canal* tab) render `lib-message-text` in place of the old `<p>`/`<span>`, carrying the old classes (`bubble`, `body`, `reply-body`) on its host so styles and the `[data-message] .bubble` locators hold, and `chipClass="tap"`: the chip keeps the badge look (the school's primary, tokens only) and the app's `.tap` layer gives it a 44-point hit area; the pressed tint of MOB-001-S09 applies to every `a[href]`. Previews (Mensajes list, Inicio, notifications) were not touched.
- **Optimistic message:** the server's answer to a send is `{ id, createdAt }` only, so the message is shown at once as plain text and, only when its body has a key (`extractKeys`), the conversation is read again (`conversation.reload()`, which keeps the list on screen), which swaps in the server's message with its chip. Messages without a key cause no extra request. A channel reply already returns the server's replies.
- **Offline:** the offline interceptor stores the body as the server returned it, so `mentions` (with `courseId`, `studentId`) are kept with a conversation or a channel's posts (unit-tested). Channel replies and the replies list aren't kept offline (MOB-003-S06), so only posts and direct messages show chips offline; the e2e checks a direct message offline.
- **Tests:** Nest unit in `assignment-mentions.spec.ts` (two children, conversation child wins, the child who sees it when the conversation's child doesn't, children who don't see it, another family's or organization's child ignored, non-parent readers get no `studentId`, one assignment query per page) and `direct.service.spec.ts` (the child is passed); `libs/ui` `message-text.spec.ts` (default, custom, path string, `null`, `chipClass`); mobile `direct-view.spec.ts`, `channel-view.spec.ts` and `offline.interceptor.spec.ts`; Playwright `mobile/mention-chips.after-mentions.spec.ts` (`@FR-ACA-003.7`): the teacher writes to Paula about Ana, Paula sees the chip (44-point tap area), still sees it offline, taps it and lands on Ana's assignment page. It writes a direct message to Paula, whom other mobile specs count, so it has its own project, `after-mentions-mobile`, after `after-mentions`. The rule between two children is covered by the unit tests, not the e2e (it would need another fixture).
- `bun run openapi`: no change expected (communication responses aren't typed there).

## Out of scope for this slice
- The `#` list in the mobile composer (S07).
- Students and teachers on mobile (MOB-006, MOB-007).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
