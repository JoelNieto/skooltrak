# LOC-001-S02 — School admin sets the organization default

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.3, .4 · BR-LOC-001.1, .2, .5, .6 (organization default) |
| **Status** | In progress |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 1–2 days |

## User-visible outcome
"As a school admin I can make English my organization's default language. Everyone who hasn't chosen a language sees Skooltrak in English the next time they open it."

## Acceptance criteria
```gherkin
@FR-LOC-001.3
Given I am a school admin
When I open Administración → General → Organización
Then "Idioma predeterminado" shows Spanish as the current default
And I read how many people follow the default

@FR-LOC-001.3 @FR-LOC-001.4
Given I never chose a language and the default is Spanish
When I choose English and save
Then my interface changes to English without a page reload
And a toast confirms it

@FR-LOC-001.4
Given the organization default was changed to English
When a teacher who never chose a language opens Skooltrak
Then the interface is in English
And "Use the organization's language (English)" is selected in their profile

@FR-LOC-001.4
Given the organization default was changed to English
When a teacher who chose Spanish opens Skooltrak
Then the interface is still in Spanish

@BR-LOC-001.6
Given I am a teacher
Then the "Organización" section isn't offered and /admin/organization doesn't open
And GET and PATCH /api/v1/organizations/current/language answer 403

@BR-LOC-001.6
Given I am a school admin
When I change the default
Then only my active organization changes
And with no active organization the answer is 403

@BR-LOC-001.1
When I send "fr" or null as the default
Then the answer is 400 and the default does not change

@FR-LOC-001.3
Given saving fails
Then the page keeps my selection, an error toast is shown and the interface language does not change
```

## Decisions
- **Who follows the default:** people of the active organization with no saved choice, the admin included. Someone who belongs to two organizations counts in both. Deleted and suspended accounts don't count.
- **Whose organization:** the caller must administer the active organization itself, not only hold the permission in another one.
- **Only in the dashboard API:** the endpoints aren't added to `admin-backend` (D2).
- **Copy:** the page is written in both languages. Its entry in the settings rail stays in Spanish with the rest of the rail until S19.

## Layers touched
- [ ] Prisma: none (`Organization.defaultLanguage` came with S01)
- [ ] Nest (`apps/dashboard-backend/src/app/organization-language`): `GET` and `PATCH v1/organizations/current/language`, `Perm.MANAGE_SCHOOLS`
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular: `/admin/organization` page, entry in `admin/admin-nav.ts`; the language service applies a new default to the admin who changed it
- [ ] Tests: Nest unit (including another organization, no organization and wrong role), Angular unit, Playwright tagged `@FR-LOC-001.3` and `.4` on an organization no other spec uses

## Out of scope for this slice
- Translating the rest of the admin settings (S19).
- The language of emails, pushes and notifications (S06–S08, S27).
- A default per school (FRD §9).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [ ] FRD slice table + `capabilities.md` updated
