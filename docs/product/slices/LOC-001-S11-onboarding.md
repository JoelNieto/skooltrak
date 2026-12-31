# LOC-001-S11 — Onboarding for families and students

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9 (these screens and the calls behind them) · FR-LOC-001.1 (part: people without a school) · BR-LOC-001.2, .6, .8, .10 |
| **Status** | Done (merged 2026-12-31, #289) |
| **Branch** | `claude/keen-mccarthy-thhrud` |
| **Estimate** | 2 days |

## User-visible outcome
"As a guardian or student who reads English, I can join my school without meeting a word of Spanish that the school didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a person without a school who reads in English
When they choose a path, find their school, pick a role, and link their account or send their request
Then every label, placeholder, button, validation message, toast, error and tab title is in English

@FR-LOC-001.1 @BR-LOC-001.2
Given a signed-in person without a school
When they pick EN or ES at the top of an onboarding screen
Then the screen changes at once, keeps what they typed, and the choice is saved to their account

@FR-LOC-001.1
Given that the choice can't be saved
Then the previous language comes back and they are told

@FR-LOC-001.9
Given a student or guardian who reads in English
When their ID number or enrollment code is refused
Then the reason is in English

@BR-LOC-001.8
Given a school's name, organization and city
When they are shown in English
Then they are exactly as the school wrote them

@FR-LOC-001.7
Given a guardian whose account has a name and an email
When they correct either one while linking a child
Then the form keeps and sends what they typed

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail
```

## Screens
| Screen | Route | Seen by |
|---|---|---|
| Choose a path | `/onboarding/choose-path` | Everyone without a school |
| Find a school | `/onboarding/join-school` | Everyone who joins one |
| Choose a role | `/onboarding/select-role` | The same |
| Student verification | `/onboarding/verify-student` | Students |
| Link a child | `/onboarding/verify-parent` | Guardians |
| Confirm the request | `/onboarding/confirm-request` | Teachers and administrators |
| Waiting for approval | `/onboarding/waiting-approval` | Teachers and administrators |

Linking a child with a QR code was done in S05.

## Design
- One text area, `onboarding`, for the seven screens. Tab titles are core keys.
- Shared screens are translated whole, with what teachers and administrators see on them.
- The ES / EN switch of the signed-out pages also appears on these screens. Signed in, it saves the choice to the account, as the profile does; the profile can't be opened before joining a school.
- The API's two confirmations (account linked, request sent) join the S04 catalog. Status codes don't change.

## Spanish that changes
- The form to link a child works with the account's name and email filled in once. It rewrote them endlessly, so a correction was lost.
- "Padre / Tutor" is written the same way on every onboarding screen.

## Out of scope for this slice
- Creating a school and the setup wizard, and the page where administrators approve requests (S19).
- A role missing from the database still answers 500 with the general message: it is a configuration error (S04).

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
