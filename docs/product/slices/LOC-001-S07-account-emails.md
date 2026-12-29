# LOC-001-S07 — Account and invitation emails in the recipient's language

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.11 (account and invitation emails) · BR-LOC-001.4, .7, .8, .10 |
| **Status** | In progress |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 2 days |

## User-visible outcome
"As someone who reads Skooltrak in English, the emails about my account and my invitation are in English."

## Acceptance criteria
```gherkin
@FR-LOC-001.11 @BR-LOC-001.4
Given I chose English and my organization's default is Spanish
When I ask for a new password from a page in Spanish
Then the email is in English: subject, body, dates and `lang`

@BR-LOC-001.4
Given an organization whose default is English
When an administrator who reads in Spanish invites a teacher
Then the teacher's email is in English, and its link opens the page in English

@BR-LOC-001.4
Given an address with no account
When someone signs up with it from a page in English
Then the confirmation email is in English

@BR-LOC-001.4
Given a guardian who reads in English asked to delete their account
When the account is deleted
Then the last email is in English, even though the account no longer has a language

@BR-LOC-001.8
Given an organization or a person's name
When the email is in English
Then the name is exactly as it was written

@FR-LOC-001.11
Given a teacher or student created by importing a file
When their welcome email arrives
Then it names their organization
```

## Emails
Welcome (new account), administrator invitation, member invitation, new password, email confirmation, sign-up confirmation, sign-in link, account deletion requested, account deleted.

## Design
- **Whose language** (BR .4): the recipient's own choice, else the default of the organization, else the language of the signed-out page that asked for the email, else Spanish. One function decides it for every email. For emails about an account, the organization is the account's own.
- **A failed lookup** never stops an email: it goes out with what is known, at worst in Spanish.
- **Texts**: each email has its Spanish and its English version side by side, and the type system requires both. The layout's own sentences and the `lang` attribute follow.
- **Dates and durations** as in BR .7. Expiry days are days in Panama, as in the account deletion emails; until now they followed the server's clock.
- **Links** of the invitation emails carry the email's language, so the page opens in it.
- **No new answer from the API**: who gets an email, and what the request answers, stays the same.

## Out of scope for this slice
- Grade, reminder and store emails (S08): still in Spanish.
- The mobile app's texts (S24). The deletion email quotes its *Conservar mi cuenta* button as the app shows it.

## Done checklist
- [ ] Acceptance criteria pass
- [x] Spanish emails are the same as before, except the two fixes above
- [x] The nine emails looked at in both languages, at phone and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [ ] FRD slice table + `capabilities.md` updated
