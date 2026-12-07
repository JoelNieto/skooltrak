# ACA-003-S02 — Assignment mentions in web messages

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.6, .7 (web); BR-ACA-003.6, .8, .9, .10, .12 |
| **Status** | Ready |
| **Branch** | `feat/ACA-003-S02-message-mentions` |
| **Estimate** | 2–3 days |
| **Depends on** | [ACA-003-S01](ACA-003-S01-assignment-keys.md) (keys, `resolveKey`) |

## User-visible outcome
"As a parent, when I write *"Tengo una duda sobre MAT7-12"* to my child's teacher, the teacher sees *MAT7-12 · Guía 4: fracciones* as a link and opens the assignment in one click. Anyone who can't see that assignment only sees the plain text."

## Acceptance criteria
```gherkin
Scenario: a key typed in a direct message becomes a mention @FR-ACA-003.6 @FR-ACA-003.7
  Given parent P's child Ana is in a group of "Matemáticas 7°", whose assignment "Guía 4: fracciones" has key "MAT7-12"
  When P sends "Tengo una duda sobre mat7-12, gracias" to Ana's teacher T
  Then the message text is stored as written
  And T sees the chip "MAT7-12 · Guía 4: fracciones" in place of "mat7-12"
  And pressing the chip opens /assignments/MAT7-12

Scenario: with or without "#" @FR-ACA-003.6
  When teacher T posts "Se extiende #MAT7-12 y MAT7-13 hasta el viernes" in the course channel
  Then both keys show as chips to the channel's students

Scenario: the author can't mention what they can't see @FR-ACA-003.6
  Given student S2 is in no group of "Matemáticas 7°"
  When S2 replies "¿Alguien hizo MAT7-12?" in a school channel
  Then no mention is stored
  And every reader, including teacher T, sees the plain text "MAT7-12"

Scenario: the reader only sees what they may see @FR-ACA-003.7
  Given teacher T mentioned "MAT7-12" in a school-level channel post
  When student S2, who is not in "Matemáticas 7°", reads the post
  Then S2 sees the plain text "MAT7-12", with no title and no link
  And the API response for S2 carries the mention's key only

Scenario: deleted assignment @FR-ACA-003.7
  Given a message mentions "MAT7-12"
  When the assignment is deleted
  Then every reader sees the plain text "MAT7-12"

Scenario: title follows the assignment @FR-ACA-003.7
  Given a message mentions "MAT7-12"
  When the teacher renames the assignment to "Guía 4: fracciones y decimales"
  Then the chip shows the new title

Scenario: not a key @FR-ACA-003.6
  When someone writes "XMAT7-12", "MAT7-12a", "MAT7-99" (no such assignment) or "https://x.test/MAT7-12"
  Then none of them becomes a mention

Scenario: office staff see plain keys (Q4)
  Given a parent writes "Sobre MAT7-12" in the school inbox
  When office staff without VIEW_ASSIGNMENTS open the conversation
  Then they see the plain text "MAT7-12"
```

## Decisions
- **Where the school context comes from (BR .6):** a channel's `schoolId` (none for `ORGANIZATION` channels); an inbox conversation's `schoolId`; a direct conversation's child's school when it has one. Without a school context, a key resolves only if the author has exactly one match.
- **Resolution happens once, as the author, on send** (BR .9): channel post, channel reply, direct `send` and every `start*` that carries a first message, inbox `send`. The pinned opening post of a Q&A channel is system text and is not scanned.
- **Rendering per reader (BR .10):** one batched lookup per response. Collect the page's mention rows, load their assignments, then check visibility once per distinct course with `AssignmentAccessService` (not once per mention). A refused or deleted assignment is returned as `{ key }` only.
- **The client renders from `mentions`, never by guessing.** It splits the body at the mentioned keys (case-insensitive, with an optional `#`, same boundaries as BR .8). Keys with details become chips; everything else stays text. No `innerHTML`.
- **Previews stay plain text:** the home's recent posts, the group home, emails and push (BR .12).

## Layers touched
- [ ] **Prisma migration:** `MessageMention` (`id`, `assignmentId String?` → `Assignment` `onDelete: SetNull`, `key String`, exactly one of `channelPostId`, `channelReplyId`, `directMessageId` with cascade; indexes on each foreign key). A `CHECK` constraint makes sure exactly one message id is set.
- [ ] **Nest:**
  - `assignments/assignment-mentions.ts`: `extractKeys(body)` per BR .8 (boundaries, optional `#`, URLs skipped, case-insensitive, de-duplicated, at most 20); `resolveForAuthor(user, keys, schoolId?)` reusing S01's `resolveKey` rules without throwing; `mentionsForReader(user, rows)` batched (decisions above).
  - `communication`: the send paths in `channels.service.ts` (`createPost`, `reply`), `direct.service.ts` (`send`, `start`, `startWithTeacher`, `startInbox`) and `inbox.service.ts` (`send`) write `MessageMention` rows in the same transaction as the message. The read paths (`channels.get`, `replies`, `direct.get`, `inbox.get`, `direct.review` for admins) add `mentions: { key, assignmentId?, title?, courseName? }[]` to each message.
  - Shared types in `libs/shared/src/lib/communication.ts`.
- [ ] **OpenAPI:** `bun run openapi`.
- [ ] **Angular (`apps/web-dashboard`):**
  - A `lib-message-text` (or the existing message-bubble component's body) that takes `body` and `mentions` and renders text with chips: a `uiBadge`-based link to `/assignments/{key}` reading *"MAT7-12 · {title}"*, one line and truncated, with the accessible name *"Asignación MAT7-12, {title}"*.
  - Used by `communication/channel.ts` (posts), `channel-replies.ts`, `direct.ts`, `inbox.ts` and `direct-reports.ts`, and the course page's channel views (ACA-001-S18) if they don't already reuse these.
- [ ] **Tests:**
  - Nest unit: `extractKeys` boundaries and URLs; author resolution (no access, other organization, ambiguous across two schools, school context); per-reader rendering (student outside the course gets the key only, deleted assignment, renamed title); one batched query per response; the transaction writes message and mentions together.
  - Cross-tenant: a key of another organization's school never resolves.
  - Playwright `@FR-ACA-003.6`, `@FR-ACA-003.7`: parent → teacher direct message with a chip; teacher channel post read by an in-course student (chip) and by `outsider` (plain text).

## Out of scope for this slice
- `#` suggestions (S03), mobile rendering (S04), search and ⌘K (S05), *Mencionada en* (S06).
- Re-scanning messages sent before this slice.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
