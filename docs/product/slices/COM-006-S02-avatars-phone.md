# COM-006-S02 — Avatars in the phone app

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) |
| **Implements** | FR-COM-006.1 .2 .3 .4 .12; BR-COM-006.1 .2 .3 .8 |
| **Status** | Done (#233) |
| **Branch** | `claude/zealous-gates-xh7g8d` |
| **Estimate** | 2–3 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboards 3 and 5 |

## User-visible outcome
"As a parent, I see each teacher's face (or their initials), the child a conversation is about on the corner, and the school's crest for the school's inbox, in Mensajes, in the conversation and when I choose who to write to."

## Acceptance criteria
```gherkin
Scenario: counterpart photo, child on the corner @FR-COM-006.1 @FR-COM-006.2
  Given Paula has a conversation with a teacher about Ana
  When she opens Mensajes
  Then the row shows the teacher's photo (48 pt) with Ana's avatar (22 pt, 2 px ring) on its corner
  And opening it shows the photo in the bar and "Sobre Ana E2E · 7°A E2E" under the name
  And the first message of each run of the teacher's messages shows the photo (32 pt) and the name
  And a later message of the run keeps the avatar's place, and Paula's own messages show none

Scenario: initials when there is no photo, or it fails @FR-COM-006.1 @FR-COM-006.4
  Given a teacher without a photo, or whose photo URL has expired (the 30-day offline cache)
  Then the avatar shows their initials on their colour, without a broken image
  And a new URL for the same avatar is tried again

Scenario: the school's inbox shows the crest @FR-COM-006.3
  Given a parent's conversation with "Personal de la escuela"
  Then the row, the bar and the school's messages show the school's crest (logo, else its initials on its colour)
  And no handler photo, colour or name appears

Scenario: channel rows keep their tile @FR-COM-006.12
  Given a channel in Mensajes
  Then its row shows the level tile or icon, as before, with the school's crest on the corner

Scenario: recipient sheet @FR-COM-006.1 @FR-COM-006.3
  Given Paula taps Escribir
  Then each teacher row shows the teacher's photo or initials on their colour (44 pt)
  And the school row shows the crest in a rounded square
```

## Implementation notes
- **API** (`direct.service.ts`): `DirectTeacher` gains `imageUrl` / `color` (one `resolveFaces` call for all the teachers of `GET direct/teachers`; the child's family sees the teacher's official photo, BR-PPL-001.3) and `DirectInboxSchool` gains `logoUrl` / `primaryColor` (`GET direct/schools`; the logo key is signed in the same resolver). Pictures still resolve only in `direct-avatars.ts`; `communication-photos.spec.ts` is unchanged.
- **`mob-row-avatar`** keeps the channel tint and the crest style and gains: `imageUrl` (bound; the initials stay in the DOM under the photo and show when it fails, FR .4), a person colour (`avatarColor()` token as `--face-bg` / `--face-ink`, never a raw colour, BR .8), `student` (a `ui-avatar` corner) and a `{ crest }` avatar for the inbox. The corner is 22 px by overriding `--ui-avatar-size` on the corner, so `AvatarSize` in `libs/ui` stays 20 | 32 | 40 | 44 | 48 (22 is used once, on the phone). A row with a student shows the student on the corner instead of the school's crest; rows without one (channels) keep the crest. The school is still named in the caption when the parent has children at more than one school (FR-MOB-003.18).
- **List**: every row's avatar is 48 pt (channels too, so the text column and the divider stay aligned: `--inset-divider-start` 4.75 rem). Channel rows are otherwise unchanged.
- **Thread**: `threadRuns()` (in `message-rows.ts`) runs per day, so a run starts again after a day separator. The web helper `threadRuns` in `apps/web-dashboard` was not moved: it does not reset at days and apps can't import each other, so the phone has its own five lines.
- **Recipient sheet**: `SheetRecipient` gains `imageUrl`, `color`, `logoUrl`, `primaryColor`; the school row's avatar is now the crest (logo, else initials) instead of the school icon. `new-message.ts` (S06 retires it) shows the teacher's photo in its bar from the same list.
- **Offline**: the sheet's teacher and school lists are not in the offline cache (`offline.interceptor.ts:17` leaves `direct/teachers` and `direct/schools` out), contrary to what the comment in `new-message-sheet.ts` said; the comment now says so. Caching is unchanged. The conversation lists and threads are cached, so their photo URLs may be expired offline; they fall back to initials (BR .3).
- Student photos and school logos need object storage, so the e2e stack (none) shows initials for them; the photo paths are in unit specs. The teacher's photo is tested through an http `User.image`, as in S01.

## Layers touched
- [x] Prisma migration: none.
- [x] Nest (`apps/dashboard-backend/src/app/communication/direct.service.ts`): `teachers()` and `inboxSchools()` fill the avatar fields in one batched call each.
- [x] `libs/shared` `communication.ts`: `DirectTeacher.imageUrl/color`, `DirectInboxSchool.logoUrl/primaryColor`.
- [x] OpenAPI: responses are typed by the shared interfaces (nothing regenerated, as in S01).
- [x] `libs/ui` `recipient-sheet.ts`: photo, colour and crest on the recipient rows.
- [x] Mobile (`apps/mobile/src/app/messages/`): `message-rows.ts`, `row-avatar.ts`, `messages.ts`, `direct-view.ts`, `new-message-sheet.ts`, `new-message.ts`.
- [x] Tests: Nest (`direct-avatars.spec.ts`: one batch for 1 or 40 teachers, signed crest, no raw keys); Vitest for rows, `mob-row-avatar`, the bar and thread, the sheet and `ui-recipient-sheet`; Playwright `apps/web-dashboard-e2e/src/mobile/thread-avatars.after.spec.ts` (`@FR-COM-006.1`–`.4`, `.12`).

## Out of scope for this slice
- The first message written in the sheet (S06) and the *Detalles* sheet (S07).
- Search and filters (S03); the web dialogs (S04, S05); `GET direct/recipients` avatars for staff (S05).
- The offline cache rules.

## Done checklist
- [x] Acceptance criteria pass: unit specs, and `thread-avatars.after.spec.ts` with the other direct-message web and phone e2e specs (45 + 25 passing)
- [x] No handler photo or name in any parent payload (S01 test, unchanged)
- [x] Expired or broken photo falls back to initials (test)
- [x] FRD slice table + `capabilities.md` updated
