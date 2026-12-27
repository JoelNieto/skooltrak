# LOC-001-S01 — Choose English in my profile

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.1, .2, .4 (the default is always Spanish until S02), .7 (app frame and profile page only), .15 · BR-LOC-001.1, .2, .5, .6 (own language), .10, .12, .14 |
| **Status** | In progress |
| **Branch** | `feat/LOC-001-S01-choose-my-language` |
| **Estimate** | 3 days |

## User-visible outcome
"As any signed-in user I can switch Skooltrak to English in my profile. The menu, the top bar and my profile change at once, and they are still in English when I sign in on another device."

## Acceptance criteria
```gherkin
@FR-LOC-001.1
Given I am signed in as a teacher who never chose a language
When I open /profile
Then the "Idioma" field offers "Español", "English" and "Usar el idioma de la organización (Español)"
And the last one is selected

@FR-LOC-001.2
Given I am on /profile and typed a new first name without saving
When I choose "English"
Then the sidebar, the top bar and the profile page show in English without a page reload
And <html lang> is "en"
And the first name I typed is still in the form

@FR-LOC-001.2
Given I chose "English"
When I sign in from a browser that has never opened Skooltrak
Then the sidebar shows in English

@FR-LOC-001.15
Given I chose "English"
When I look at the language field
Then I read "Translation is in progress. Some screens are still in Spanish."
And a screen that isn't translated yet opens and works, in Spanish

@FR-LOC-001.4
Given I chose "English"
When I choose "Use the organization's language (Spanish)"
Then the interface is in Spanish and my saved language is empty

@FR-LOC-001.1
Given I am signed in
When I call PATCH /api/v1/auth/me/language with "fr"
Then the response is 400 and my language does not change

@FR-LOC-001.2
Given saving my language fails
When I choose "English"
Then the interface goes back to Spanish and an error toast is shown
```

## Layers touched
- [x] Prisma migration: `User.language String?`, `Organization.defaultLanguage String @default("es")` (added now so the BR .2 order is complete; editable in S02)
- [x] Nest (`libs/auth`): one function for the BR .2 order, using the active organization from the request; `PATCH v1/auth/me/language` (signed in, self only, takes no user id); `language`, `effectiveLanguage`, `organizationLanguage` on `GET v1/auth/me`; account deletion clears `language`
- [x] OpenAPI → `bun run openapi`
- [x] Angular: confirm the runtime translation library (FRD §8); a language service like `core/theme.service.ts`, but reverting on failure instead of ignoring it; Spanish as the fallback language
- [x] Angular UI: *Idioma* field in `profile.ts`; copy of `profile.ts`, `core/sidebar.ts` and the rest of the app frame moved to translation files
- [x] `frd/_template.md`: replace "UI is Spanish" with the two-language rule
- [x] Tests:
  - Nest unit: BR .2 order (own choice, active organization different from the home one, no organization); `400` for other values; the endpoint only ever writes the caller's row
  - Unit: Spanish and English files have the same keys; a missing key shows the Spanish text
  - Playwright tagged `@FR-LOC-001.1`, `.2`, `.4`, `.15`, using a user no other spec depends on, since the choice is saved to the account

## Out of scope for this slice
- Changing the organization default (S02).
- Shared `libs/ui` text, dates and money (S03), API errors (S04), signed-out pages (S05).
- Every other screen, and the mobile app.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test): signed out → 401; another user's language can't be changed
- [ ] `web-admin` still shows in Spanish for a user who chose English
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [ ] FRD slice table + `capabilities.md` updated
