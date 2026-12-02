# MOB-001-S02 — Choose my school

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.6, .7 (single-school screens; combined lists arrive with MOB-003) · BR-MOB-001.3 |
| **Status** | In review |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 2 days |

## User-visible outcome
"As a guardian with children at two schools, I choose which school I'm looking at; the app shows that school's name, logo and colours, remembers my choice, and lets me switch from Inicio or Mi cuenta. With all my children at one school, I go straight in."

## Acceptance criteria
```gherkin
@FR-MOB-001.6 @FR-MOB-001.7
Given my children all attend "Colegio E2E"
When I sign in
Then I land on Inicio showing "Colegio E2E", with no "Cambiar colegio"

@FR-MOB-001.6 @FR-MOB-001.7
Given I have Nico at "Colegio Norte E2E" and Sofi at "Academia Sur E2E" (two organizations)
When I sign in
Then I see "Elige un colegio" with both schools, each listing my child there
When I choose "Academia Sur E2E"
Then its organization becomes my session's active organization
And Inicio shows "Academia Sur E2E" and the app takes its colour
When I press "Cambiar colegio" and choose "Colegio Norte E2E"
Then the app shows Colegio Norte and its colour

@FR-MOB-001.6
Given I last chose "Colegio Norte E2E"
When I sign out and in again
Then I land on Inicio in "Colegio Norte E2E" without the picker
And signing out removed the school colours

@BR-MOB-001.3
Given I am signed in on the phone
When I set as active an organization I'm not a member of
Then the response is 403 "No perteneces a esta organización" and my active organization doesn't change
And GET /api/v1/me/organizations lists only my own organizations, and needs a session (401)

Given my school list fails to load
Then the picker says "No pudimos cargar tus colegios." with "Reintentar"

Given I'm a guardian with no linked child
Then the picker says to link my child on the web, with "Abrir Skooltrak en la web" and "Cerrar sesión"
```

## Layers touched
- [x] Prisma migration: none.
- [x] Nest:
  - `apps/dashboard-backend/src/app/me/` (new `MeModule`): `GET /v1/me/organizations`, session only and self only. It reads the caller's `Parent` profiles that have a linked child, groups their children by school, and signs logo URLs (null when storage fails).
  - `libs/auth` `organizations.controller.ts` `POST /v1/organizations/active`: checks membership first (403; Better Auth would otherwise clear the active organization before refusing). A non-JWT bearer token is forwarded alone (the session the guard authenticated); otherwise the cookie, as before.
  - `OrganizationsService.isMember()`.
- [x] `libs/shared`: `MyOrganization` / `MySchool` / `MySchoolChild` types. The school colour helpers moved here from `web-dashboard/core/school-colors.ts` (the web sidebar and theme service now import them from `@/shared`; the spec moved too).
- [x] OpenAPI regenerated (`bun run openapi`).
- [x] apps/mobile:
  - `core/my-schools.ts`: load, restore (the only school or the remembered one, per user), choose (server first, then branding), reset on sign-out.
  - `core/school-branding.ts`: the web's CSS-variable approach, with the matching rules in `styles.css`.
  - `activeSchoolGuard` on Inicio and Mi cuenta. `Session.signedOut` lets state clear itself.
  - `schools/school-picker.ts` (`/schools`: loading skeleton, error with retry, no-children state) and `schools/school-crest.ts` (logo, or initials on the school colour).
  - The Inicio header shows the school and "Cambiar colegio"; Mi cuenta has a "Colegio" row.
- [x] Tests:
  - Jest `me.service.spec.ts`: own profiles only, grouping and sorting, active flag, logo failure → null, empty list, 401.
  - Vitest `my-schools.spec.ts`: picker needed, choose → server then branding and remembered, restore remembered, single school, server refusal, load error, sign-out reset, branding apply/clear.
  - Playwright `mobile/schools.spec.ts`, with a new seeded guardian `multisede.e2e@skooltrak.test` (two organizations, kept apart from the main e2e organization): single school, picker + branding + switch + remembered choice, server-side refusal and self-only list, 401.

## Out of scope for this slice
- Combined lists showing each item's own school (MOB-003-S01/S02).
- Opening a school from a link's `?org=` (MOB-004).

## Done checklist
- [x] Acceptance criteria pass (unit + e2e: 16 mobile e2e tests). The no-linked-child screen has no automated test yet.
- [x] Cross-tenant access refused (test): another organization → 403 and nothing changes; the list is self-only; 401 without a session
- [x] FRD slice table + `capabilities.md` updated
