# MOB-004-S01 — One link builder with `?org=`

| | |
|---|---|
| **FRD** | [MOB-004](../frd/MOB-004-deep-links.md) |
| **Implements** | FR-MOB-004.2 · BR-MOB-004.1, .3 (no organization on authentication links), .4 · FR-MOB-004.3 (the push payload carries the link) |
| **Status** | In review |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 1 day |

## User-visible outcome
"As a guardian, every Skooltrak link I receive about a school item (a channel reminder email, a push about a message) names the organization it belongs to, so the app can open it in the right school; on the web it opens the same page as before."

## Acceptance criteria
```gherkin
@FR-MOB-004.2
Given a reminder email for an unconfirmed channel post
Then its link is "{APP_URL}/communication/channels/{id}?org={organizationId}"

@FR-MOB-004.2 @FR-MOB-004.3
Given a teacher writes to Paula
Then the push to her phone has deepLink "{APP_URL}/communication/direct/{id}?org={her organization}"

@BR-MOB-004.3
Given a password reset, email verification, magic link, child-connect or invitation link
Then it carries no org parameter, and its query values are URL-encoded

@BR-MOB-004.4
Then every link is built by buildAppLink() from DASHBOARD_URL or APP_URL
And no server file reads APP_URL or DASHBOARD_URL to build a link by hand (a test fails if one does)
```

## Layers touched
- [x] `libs/shared/src/lib/app-link.ts`: `buildAppLink(path, { organizationId?, query? })` and `appBaseUrl()`. The base is `DASHBOARD_URL`, else `APP_URL`, else `http://localhost:4200`. It only accepts app paths (no absolute or protocol-relative URLs, no inline query) and has no Node types, so the web and mobile builds compile it too. It lives in `shared`, not `auth`: importing a value from the `@/auth` barrel pulls better-auth into the Jest specs of every service that imports it.
- [x] Converted to it:
  - with `?org=`: the channel confirmation reminder email (`confirmation-reminders.service.ts`) and the push payload's new `deepLink` (`push.service.ts`, MOB-002-S01);
  - without: the email-verification, password-reset (two places), magic-link and child-connect links (`auth.service.ts`, `resend.service.ts`), the IAM-001 organization invitation (`orgInvitationLink`) and Better Auth's member invitation (`better-auth.ts`).
- [x] No API, Prisma or client change. The web pages already ignore unknown query parameters; the app's resolver for `?org=` is MOB-004-S02/S03.
- [x] Tests:
  - Jest `links/app-link.spec.ts`: org param, auth links without it, encoding, ordering, base precedence, path validation, and the **one-builder rule** (scans `apps/dashboard-backend`, `apps/admin-backend` and `libs/auth` for hand-built links). `push.service.spec.ts` checks the `deepLink`.
  - Playwright `mobile/push-direct.after.spec.ts`: the push's `deepLink` points to the conversation with `?org=` set to Paula's organization.
  - The web onboarding and communication e2e still pass, except the existing IAM-001 "Nombre" label failure, which is unrelated.

## Out of scope for this slice
- Opening links in the app: association files, supported destinations, push taps (S02); sign-in first, no-access and missing-content screens, links without `org` (S03).
- In-app alert links in the parent home (`action.link`) stay relative web routes; the app resolves them itself.

## Done checklist
- [x] Acceptance criteria pass (unit + e2e; emails are not sent in e2e, so the reminder link is unit-tested)
- [x] Cross-tenant: the parameter is a hint only (BR .1); every destination is already checked by the API
- [x] FRD slice table + `capabilities.md` updated
