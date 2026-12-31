# LOC-001-S12 — Channels, direct messages and school inbox

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9 (these screens and the module behind them) · BR-LOC-001.4, .7, .8, .10, .11 |
| **Status** | In review |
| **Branch** | `claude/keen-mccarthy-thhrud` |
| **Estimate** | 3 days |

## User-visible outcome
"As someone who reads Skooltrak in English, I can follow my channels, write to a teacher or a family and attend the school inbox without meeting a word of Spanish that a person didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a guardian, student, teacher, administrator or inbox handler who reads in English
When they open Channels, a channel, its members or its form, Direct messages, the school inbox or the reported conversations
Then every label, filter, status, count, empty, loading and error state, dialog, toast, screen-reader label and tab title is in English

@FR-LOC-001.7
Given a count of one and of several
When it is shown in English or Spanish
Then the sentence reads naturally in both

@BR-LOC-001.8
Given a post, reply, message, subject, category, channel, course or group name
When it is read in English
Then it is exactly as it was written

@FR-LOC-001.9
Given someone who reads in English
When a message, channel, conversation or category is refused
Then the reason is in English, with the same status as before
And a refusal that hides whether something exists still says the same in every case

@FR-LOC-001.7
Given a guardian who reports a conversation in English with one of the listed reasons
When an administrator reviews it
Then each of them reads that reason in their own language

@BR-LOC-001.4
Given an organization whose default language is English
When its inbox gets its starting categories, or an assignment its question channel
Then the starting texts are written in English

@FR-LOC-001.7
Given the mobile app, which asks for Spanish
When someone opens their messages
Then they read as they did before this slice

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail
```

## Screens
| Screen | Route | Seen by |
|---|---|---|
| Channels | `/communication/channels` | Everyone |
| A channel | `/communication/channels/:id` | Its members and managers; also inside the course page |
| Channel form, members | `…/new`, `…/:id/edit`, `…/:id/members` | Teachers and administrators |
| Direct messages | `/communication/direct` | Guardians, teachers, administrators |
| School inbox | `/communication/inbox` | Those who attend it |
| Reported conversations | `/communication/direct-reports` | Administrators |

## Design
- Three text areas: `channels`, `direct` and `inbox`. Tab titles are core keys; these pages had none of their own.
- **Errors** of the communication module join the S04 catalog. Status codes don't change.
- Labels the API composes ("Acudiente", "Consejero/a de …", "Personal de la escuela") follow the reader's language.
- **Texts written once for many readers** (starting inbox categories, the first post of an assignment's channel) are stored, so they use the organization's default language when they are created. Those that exist stay as they are; the school can rename categories.
- **Report reasons** are stored as before, so the mobile app and past reports don't change. The listed ones are shown in the reader's language; what the person adds stays as written.
- The channel inside the course page is in English before the rest of that page (S16).

## Spanish that changes
- When a list, conversation or search can't be loaded it says so, with a retry button. Several showed the empty message, as if there was nothing.
- When a background refresh fails, the open list, conversation or channel stays on screen, with what was being typed.
- With a single reply waiting, the panel's link reads "Ver", not "Ver las 1".
- Tab titles name the screen.

## Out of scope for this slice
- The latest-posts card on the administrator's home, and the inbox settings (S19); the course page (S16); the mobile app (S24); pushes (S27).

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
