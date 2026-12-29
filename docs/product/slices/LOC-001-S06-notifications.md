# LOC-001-S06 — In-app notifications in the reader's language

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.10 (in-app notifications), .7 (the Notifications page) · BR-LOC-001.7, .8, .9, .10, .11 |
| **Status** | Done (#277) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As someone who reads Skooltrak in English, my notifications are in English too, even those I received before I switched."

## Acceptance criteria
```gherkin
@FR-LOC-001.10 @BR-LOC-001.9
Given I received "Nueva calificación" while my language was Spanish
When I switch to English and open Notifications
Then the same notification reads "New grade", with its date and values in English formats

@BR-LOC-001.9
Given a notification created before this slice
When I open Notifications in English
Then it shows its Spanish text

@BR-LOC-001.8
Given a notification that quotes a message, a course, an assignment or a reason someone typed
When I read it in English
Then the quoted part is exactly as it was written

@FR-LOC-001.10
Given two people who receive a notification of the same event, one reading in Spanish and the other in English
When each opens Notifications
Then each reads it in their own language

@BR-LOC-001.9
Given an unread notification about a conversation, and a new message in it
When the notification is updated
Then it shows the new message in either language

@FR-LOC-001.7
Given I read Skooltrak in English
When I open Notifications
Then the page's title, buttons, empty and error messages are in English
```

## Design
- **What is saved**: `Notification.params` (nullable JSON) holds the values of the text: names, numbers, dates as ISO, amounts with their currency, and keys instead of words (`ABSENT`, `CONTACTS`). Nothing the text doesn't already show. It is never returned by the API nor logged.
- **What builds the text**: one catalog in `libs/shared`, with a Spanish and an English version per type. Creating a notification builds the Spanish text from the same values, so the text saved and the text read can't drift apart. The type system requires both languages for every type.
- **`title` and `message`** are still saved, in Spanish. They are what old rows show, what a row with unknown or damaged values falls back to, and what the pushes keep using.
- **Language**: the `Accept-Language` our apps send, else the user's own choice, else their active organization's default, else Spanish; the rule the API errors follow (BR .11).
- **Formats**: dates and money as in BR .7. Grades keep their point and one decimal in both languages.

## Out of scope for this slice
- Emails (S07, S08) and pushes (S27): still in Spanish.
- The alerts on the home pages: with their screens, the parent's in S09.
- The mobile app: it asks for Spanish until its screens are translated, so its list doesn't mix languages (S24).

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish texts are the same as before, except store amounts from 1,000 (`$1,250.00`, BR .7)
- [x] The Notifications page checked at 390 px and desktop width in both languages
- [x] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
