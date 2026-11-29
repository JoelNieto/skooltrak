# IAM-001-S02 — Close self-service organization creation

| | |
|---|---|
| **FRD** | [IAM-001](../frd/IAM-001-org-invitation-onboarding.md) |
| **Implements** | FR-IAM-001.17 · BR-IAM-001.1 (existing `/organizations` CRUD), .2, .3 (legacy endpoint), .15 |
| **Status** | In progress |
| **Branch** | `feat/IAM-001-S02-close-self-service` |
| **Estimate** | 1–2 days |

## User-visible outcome
"As a platform admin I'm the only one who can create organizations: the 'Crear una Escuela' option is gone, the API refuses self-service creation, and only platform admins can open the console. People who want Skooltrak for their school email info@skooltrak.com."

## Acceptance criteria
```gherkin
@FR-IAM-001.17
Given I signed up without an invitation and I'm on /onboarding/choose-path
Then I see "Unirme a una escuela" and "Tengo un código de mi hijo"
And I don't see "Crear una Escuela"
And "Solicitar una demostración" is a mailto link to info@skooltrak.com

@FR-IAM-001.17
When I open /onboarding/create-school
Then I'm sent to /onboarding/choose-path

@FR-IAM-001.17
When I call POST /api/v1/auth/create-school-with-organization
Then the response is 403 "La creación de organizaciones es por invitación."
And no organization is created

@FR-IAM-001.17
Given I'm signed in as ORG_ADMIN (or any role but SYSADMIN)
When I call POST, GET, PATCH or DELETE on /api/v1/organizations
Then the response is 403

@FR-IAM-001.17
Given my account is not SYSADMIN
When I sign in to web-admin
Then I see "Esta consola es solo para el equipo de Skooltrak." and stay signed out
```

## Layers touched
- [x] Nest (`libs/auth`): `OrganizationsController` create/findAll/findOne/update/remove use `@UseGuards(BetterAuthGuard, RoleGuard)` + `@RequireRoles('SYSADMIN')`; the better-auth member and invitation routes are unchanged. `create-school-with-organization` always returns 403 (marked deprecated in OpenAPI). `AuthService.createSchoolWithOrganization`, `generateSlug` and `CreateSchoolWithOrgInput` are removed.
- [x] OpenAPI regenerated (`bun run openapi`).
- [x] web-admin: `Auth` signs out any non-SYSADMIN after `/auth/me` with "Esta consola es solo para el equipo de Skooltrak.". `authGuard` waits for `/auth/me` (`isUserReady`) and requires `isPlatformAdmin`. Sign-in navigates to `/home` only after `me` confirms SYSADMIN.
- [x] web-dashboard: `choose-path` per board 9 (join a school; link a child → `/onboarding/verify-parent`; "Solicitar una demostración" → `mailto:info@skooltrak.com`). `/onboarding/create-school` and `/onboarding/acknowledge` redirect to `choose-path`. `create-school.ts` and the unrouted `school-acknowledgment.ts` are deleted.
- [x] BR .15: no code change needed. Legacy admins mid-setup already have their school, so step 1 only sets the year (S01).
- [x] Tests:
  - Nest unit: `organizations/organizations-access.spec.ts` (each CRUD route refuses ORG_ADMIN, ADMIN and TEACHER with 403 and allows SYSADMIN; better-auth routes unchanged; legacy endpoint 403).
  - web-admin unit: `auth/guards/auth.guard.spec.ts` (platform admin in, anyone else to `/login`, waits for `/auth/me`; `isPlatformAdmin`).
  - Playwright: `web-dashboard-e2e/src/onboarding/closed-self-service.spec.ts` `@FR-IAM-001.17`, with a seeded `prospect` user. Not yet run, same as S01.

## Out of scope for this slice
- Removing the `create-school-with-organization` route entirely (one release from now).
- A form that sends the demo request from Skooltrak's servers. The card is a `mailto:` link for now.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
