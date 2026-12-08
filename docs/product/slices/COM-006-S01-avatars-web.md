# COM-006-S01 — Avatars in direct messages on the web

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) |
| **Implements** | FR-COM-006.1 .2 .3 .4; BR-COM-006.1 .2 .3 .8 |
| **Status** | Done (#232) |
| **Branch** | `feat/COM-006-S01-avatars-web` |
| **Estimate** | 2–3 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboard 1 |

## User-visible outcome
"As a teacher, I see each parent's face (or their initials) and a small avatar of the child it's about on every conversation, so I find the right one at a glance."

## Acceptance criteria
```gherkin
Scenario: counterpart avatar in the list, header and thread @FR-COM-006.1
  Given a teacher with a conversation with a parent who has a User.image
  When they open Mensajes directos
  Then the row shows the parent's photo
  And opening the conversation shows the photo in the header
  And the parent's first message of each run shows the photo and name, the teacher's own messages none

Scenario: initials when there is no photo @FR-COM-006.1 @FR-COM-006.4
  Given a parent without User.image, or whose photo fails to load
  Then the avatar shows the parent's initials on their colour

Scenario: student corner avatar and header chip @FR-COM-006.2
  Given a conversation about Sofía Herrera of 6.° A
  Then the row's avatar carries Sofía's avatar on its corner
  And the header shows "Sobre Sofía Herrera · 6.° A"

Scenario: student photo follows consent @FR-COM-006.2
  Given Sofía's image consent is "No autorizado"
  When her teacher lists conversations
  Then student.imageUrl is null and her initials show
  When her guardian lists conversations
  Then student.imageUrl is set

Scenario: the inbox stays anonymous for parents @FR-COM-006.3
  Given a parent with a SCHOOL_INBOX conversation answered by a handler who has a photo
  When the parent lists or opens it
  Then the counterpart shows the school's crest
  And no handler imageUrl, color or name is in the payload

Scenario: cross-tenant refusal unchanged
  Given a teacher of another organization
  When they GET direct/:id of this conversation
  Then the API answers 404
```

## Implementation notes
- `CommPerson.imageUrl` / `color` are optional in `libs/shared` (about 25 producers in channels, the inbox and reports build one without them); direct conversations always set both.
- Pictures resolve in one file, `direct-avatars.ts` (`DirectAvatarsService`): one query each for users, teachers and students per response, plus `StudentPhotoAccessService` for the student rules; the school's logo key is signed with the course-cover storage (the `SchoolsService` is request-scoped). `communication-photos.spec.ts` still bans pictures in every other communication file.
- `ui-avatar` gains size 20 and retries a photo when `src` changes; `ui-avatar-stack` draws the corner avatar; `avatarColor()` maps an `hsl()` or hex colour to a `CHILD_COLORS` token.
- Student photos need object storage, so the e2e stack (none) can only show their initials; the consent matrix is covered by `direct-avatars.spec.ts`.

## Layers touched
- [x] Prisma migration: none.
- [x] Nest (`apps/dashboard-backend/src/app/communication/`): resolve avatars in one batch per response (teachers' `photoKey` through the teacher-photos service, students through `StudentPhotosService.getPhotoUrls` rules, `User.image` / `User.color`); fill `CommPerson.imageUrl`/`color`, `student.group`/`imageUrl`/`color`, `school.logoUrl`/`primaryColor`; anonymise the inbox side for parents (BR .2). Permissions and tenant filters unchanged.
- [x] `libs/shared` `communication.ts`: the new fields of FRD §5 (those used by this slice).
- [x] OpenAPI → `bun run openapi` (ran; the responses are typed by the shared interfaces, so nothing was regenerated).
- [x] Angular (`apps/web-dashboard/src/app/communication/direct.ts`): `ui-avatar` in rows (40, with a 20 px corner `ui-avatar` for the student), header (44) and thread (32, first message of a run); crest (`shape="square"`) for inbox rows seen by a parent.
- [x] Tests (Playwright `@FR-COM-006.1`–`.3` written in `direct-avatars.after.spec.ts` and `school-inbox.after.spec.ts`; they pass with the other direct-message e2e specs): Nest unit for BR .1 (each persona × consent), BR .2 (no handler data in parent payloads, list and detail), one batched query per kind (BR .3); Playwright `@FR-COM-006.1`–`.3` on the teacher and parent personas.

## Out of scope for this slice
- The phone app (S02), search and filters (S03), *Detalles* and dialogs (S04, S05).
- `GET direct/teachers` and `GET direct/recipients` avatars (with S05 and S06).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] No handler photo or name in any parent payload (test)
- [x] FRD slice table + `capabilities.md` updated
