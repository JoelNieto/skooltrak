# LOC-001-S08 — Grade, message-reminder and store emails in the recipient's language

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.11 (grade, reminder and store emails; completes it) · BR-LOC-001.4, .7, .8, .10 |
| **Status** | Done (#280) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 2 days |

## User-visible outcome
"As a guardian who reads Skooltrak in English, the emails about grades, channel posts and store orders are in English."

## Acceptance criteria
```gherkin
@FR-LOC-001.11 @BR-LOC-001.4
Given a student with two guardians, one reading in English and one in Spanish
When a teacher publishes a grade
Then each guardian gets the email in their own language

@BR-LOC-001.4
Given a guardian without an account, in an organization whose default is English
When a grade is published
Then their email is in English

@FR-LOC-001.11
Given a buyer who reads in English
When their order is ready, is cancelled, or their tickets are issued or voided
Then the email is in English, with the event's date and the refund too

@BR-LOC-001.4
Given a store manager who reads in English
When they mark as ready the order of a buyer who reads in Spanish
Then the buyer's email is in Spanish

@BR-LOC-001.7
Given a post published at 8 p.m. in Panama
When its reminder is sent
Then the email says that day, not the next one

@BR-LOC-001.8
Given a course, a channel, a store, a product or a cancellation reason
When the email is in English
Then it is exactly as it was written
```

## Emails
Grade published, reminder to confirm a post, order ready (pickup and classroom), order cancelled, tickets, tickets voided, store open again.

## Design
- **Whose language**: as in S07. The organization is the one of the course, the channel or the store. A guardian without an account has no choice of their own, so they follow the organization. It comes in the queries that already load the recipients: no query per person.
- **Texts**: Spanish and English side by side, both required by the type system, as in S07. Every template has a language now, so the layout's is required too.
- **Same words as the in-app notice** of the same event (S06), including the refund sentence, which is shared.
- **Dates and money** as in BR .7, on the school's clock for events and Panama's for posts.

## Spanish that changes
- An event's time in the tickets email: "7:00 p. m." instead of "19:00", as everywhere else.
- The day in the reminder is Panama's; it followed the server's clock.
- Refunds of a thousand or more: "$1,250.00" instead of "$1250.00", as in the in-app notice. A school that bills in another currency (none can yet) gets the notice's format too: "B/. 1,250.00" instead of "1250.00 PAB".

## Out of scope for this slice
- Pushes for the same events (S27): still in Spanish.
- The pages the emails open.

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish emails are the same as before, except the three changes above
- [x] The seven emails looked at in both languages, at phone and desktop width
- [x] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
