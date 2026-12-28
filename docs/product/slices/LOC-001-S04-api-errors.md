# LOC-001-S04 — API errors in my language

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.9 (mechanism; auth, guard and validation errors) · BR-LOC-001.2, .10, .11, .12 |
| **Status** | Done (#274) |
| **Branch** | `feat/LOC-001-S04-api-errors` |
| **Estimate** | 3 days |

## User-visible outcome
"As someone who uses Skooltrak in English, I read sign-in, permission and form errors in English. In Spanish, the errors that came in English are now in Spanish."

## Acceptance criteria
```gherkin
@FR-LOC-001.9 @BR-LOC-001.11
Given my screen is in English
When I sign in with a wrong password
Then I read the error in English, with the same status code as before

@FR-LOC-001.9 @BR-LOC-001.11
Given my screen is in Spanish and my browser is in English
When the API answers with an error
Then I read it in Spanish

@BR-LOC-001.11 @BR-LOC-001.2
Given a request without a supported language header
Then the error follows my own choice, then my active organization's default, then Spanish

@BR-LOC-001.11
Given a form with an invalid value
Then each validation message is in my language, and the body keeps its shape

@FR-LOC-001.9 @BR-LOC-001.11
Given I am linking my child
When I type an enrollment code that doesn't exist
Then I read "Código de matrícula inválido" in my language, not "Internal server error"

@BR-LOC-001.12
Given I chose English
When the platform admin console gets an error
Then it is in Spanish
```

## Design
- An exception filter in `dashboard-backend` translates the message on its way out. `admin-backend` answers in Spanish whatever the header says.
- Errors carry a key and values. The text is chosen by the filter. Extra body fields (`state`, `code`, `fields`, `cells`, `missingFields`) stay as they are.
- The guard already loads the user's own choice. The active organization's default is read only when an error needs it.
- Default validation messages are translated by rule (required, too long, not a number…), still as an array of strings.
- The web app sends `Accept-Language: es` or `en` on every call to the API: the interceptor, the direct `fetch` calls and the sign-in library. Any other value, such as the list browsers add on their own, counts as missing. So open tabs, older app versions and scripts keep getting Spanish.
- The phone app sends `es` until S23, so its errors don't turn English because the phone is in English.
- Web code that recognizes an error by its Spanish text (employee code in use, PK students have no access of their own) must use a stable code instead.

- Account and onboarding errors thrown as plain errors answered 500 and lost their text. They get their real 4xx status (D10): 400 invalid or expired value, 403 not allowed, 404 not found, 409 already exists or already handled. Configuration errors stay 500.

## Out of scope
- Errors of each module (store, finance, grades…): the slice of its screens, S10–S21.
- The signed-out language switch (S05).

## Done checklist
- [x] Acceptance criteria pass
- [x] `web-admin` and the mobile app show the same errors as before, except those that were "Internal server error"
- [x] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
