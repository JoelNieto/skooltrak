# PPL-001-S06 — Initials for students in channels for non-staff

| | |
|---|---|
| **FRD** | [PPL-001](../frd/PPL-001-profile-access-and-photos.md) |
| **Implements** | FR-PPL-001.12 · BR-PPL-001.7, .8 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-001-S06-channel-initials` (stacked on S05, #191) |
| **Estimate** | ≤ 1 day |

## User-visible outcome
"As a guardian, I know other families and my child's classmates see only my child's initials in school channels."

## Rules
- **Who decides:** a student's avatar in channels, direct conversations, broadcasts and their notifications follows the S03/S04 resolution.
  - The student's teachers, staff, admins and guardians may see the photo, subject to consent.
  - Other guardians and classmates always see initials.
- **No raw photo data:** communication payloads never carry a student's own `image` or photo storage key. Clients get avatar URLs from the resolving avatar endpoint, which decides per viewer, in one batch per page.
- **Adults:** avatars of teachers, staff and guardians are unchanged.

## Acceptance criteria
```gherkin
Scenario: another family in a course channel
  Given student S has an official photo with consent Autorizado
  And guardian G2 is not linked to S
  When G2 opens a course channel where S posts
  Then G2 sees S's initials

Scenario: the student's teacher
  When S's course teacher opens the same channel
  Then they see S's photo

Scenario: no raw image in payloads
  When any member loads the channel's messages, members or search results
  Then no response contains S's image or photo key
```

## Layers touched
- [ ] Nest (`communication`, notifications): payloads stop carrying student images; avatar URLs only through the resolver
- [ ] Web and mobile conversation views: avatars fetched through the resolver, initials fallback
- [ ] Tests: viewer × consent across the communication endpoints; payload check

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Audit result (2026-12-07)
No change to production code was needed:
- **Backend:** channel, direct-conversation and inbox payloads select only ids and names (`PERSON`). Notifications and push carry no avatar. Nothing in `communication/` signs URLs or stores images.
- **Mobile:** conversation rows render initials from the name.
- **Web:** the web dashboard has no channel or direct-conversation views.

FR .12 therefore holds already. The slice adds regression guards:
- a source scan that fails if `communication/` starts selecting images, photo keys or presigned URLs;
- payload tests against a fake database that returns images, which fail if a payload or query includes one;
- avatar-resolution tests for channel members by viewer and consent;
- mobile unit tests for the initials fallback.

A future UI that shows photos in channels should request member avatars in one batch from `POST /users/avatar-urls`. Students come back as `null` for viewers who may not see them.
