# LOC-001-S05 — Signed-out pages and the ES / EN switch

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.5, .7 (signed-out pages) · BR-LOC-001.1, .2, .3, .10 |
| **Status** | Done (#276) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As someone who hasn't signed in, I read the login, sign-up, password and invitation pages in my browser's language, and I can change it with ES / EN."

## Acceptance criteria
```gherkin
@FR-LOC-001.5 @BR-LOC-001.3
Given a browser set to English that has never opened Skooltrak
When I open /login
Then the page arrives from the server in English, and <html lang> is "en"

@BR-LOC-001.3
Given a browser set to French
When I open /login
Then the page is in Spanish

@FR-LOC-001.5
Given I am on /register and typed my email
When I press "EN"
Then the page and its tab title change to English without a reload, and my email is still there

@BR-LOC-001.3
Given I pressed "ES" in a browser set to English
When I reload, or open any other signed-out page
Then it is in Spanish

@BR-LOC-001.3
Given an invitation from an organization whose default is English, and a device with no choice
When I open its link in a browser set to Spanish
Then the page is in English

@BR-LOC-001.2
Given I pressed "EN" on /login and never chose a language in my profile
When I sign in to an organization whose default is Spanish
Then Skooltrak is in Spanish

@BR-LOC-001.2
Given I pressed "EN" while signing up, or while setting my password for the first time
When my account is ready
Then English is saved as my own choice

@BR-LOC-001.2
Given I never pressed the switch
When I sign up in a browser set to English
Then no choice is saved
```

## Pages
`/login`, `/register`, `/forgot-password`, `/reset-password`, `/accept-invitation/:id`, `/invitacion/:token`, `/auth/magic-link`, `/auth/magic-link-callback`, `/onboarding/connect-child` and the page for an address that doesn't exist. They have no shared layout, so each one shows the same switch component. Someone signed in who opens one of them reads it in their own language, with no switch.

## Design
- **The choice on the device** is a cookie written by the switch. It is a cookie, and not `localStorage`, because the server renders `/login` and must know it. It holds only `es` or `en`.
- **On the server**, the language comes from the cookie, then the request's `Accept-Language`, then Spanish. The answer varies by both, so nothing in between may reuse it for someone else. The browser starts from the language the server used.
- **In the browser**, it comes from the cookie, then the invitation, then the browser's list of languages, then Spanish.
- **Invitations**: `GET org-invitations/:token` adds the organization's language. The links in the other invitation emails carry it as `lang`, since those pages know nothing about the organization.
- **Signing in** keeps the language on screen until the account's is known, so the page doesn't change twice.
- **Saving it**: sign-up, accepting an administrator invitation and setting the first password send `language` only when the switch was used on this device. The API saves it on accounts that are new or being activated and have no choice. Resetting the password of an active account never changes its language.
- **No organization yet**: someone who signed up and hasn't joined one follows the signed-out rule.
- Tab titles are translated and follow the switch. So does a message already on screen; when it is the API's own text, the page shows its general message instead, because the API answered in the other language.

## Out of scope for this slice
- The onboarding screens after sign-up (S11) and the emails (S07): still in Spanish.
- The mobile app (S23).

## Done checklist
- [x] Acceptance criteria pass
- [x] Each page checked at 390 px and desktop width in both languages
- [x] `web-admin` and the mobile app look the same as before
- [x] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
