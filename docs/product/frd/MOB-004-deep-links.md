# MOB-004 — Deep links

| | |
|---|---|
| **Status** | In build |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-01 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) · [MOB-001](MOB-001-mobile-app-foundation.md) · [MOB-002](MOB-002-notifications-and-live-updates.md) · [MOB-003](MOB-003-family-mobile-experience.md) · `apps/web-dashboard/src/app/dashboard.routes.ts` · `docs/DEPLOYMENT.md` |

## 1. Problem & outcome
Links in emails, notifications and shared messages point to web pages. A guardian who has the app tapping one should land in the app, on the right screen and in the right school, and a person without the app should still land on the right web page. A guardian with children at several schools must never end up looking at the wrong school's data.

**Success metric (proposal):** 90 % of taps on a Skooltrak link from a phone with the app installed open the intended screen in the app without extra steps.

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent / guardian | Open links and push notifications straight into the app | session; role `PARENT` | Linked children across organizations |
| Everyone else | Their links open the web page as today | — | — |

No new `Perm.*` key. A link grants nothing: access is always decided by the normal checks.

## 3. Functional requirements
- **FR-MOB-004.1**: With the app installed, tapping a Skooltrak link of the supported kinds (BR .2) on the phone opens the app on that screen. Without the app, it opens the same page on the web.
- **FR-MOB-004.2**: Every link the platform generates for a school item (notification payloads, emails, shared links) carries the organization it belongs to, as `?org=<organizationId>`. The app makes that organization the active one before it opens the screen.
- **FR-MOB-004.3**: Tapping a push notification, or the digest, goes through the same resolver and opens the same destinations.
- **FR-MOB-004.4**: If the user isn't signed in, the app asks them to sign in and then continues to the destination.
- **FR-MOB-004.5**: If the user has no access to the organization or the item, the app shows a *"No tienes acceso a este contenido"* screen and loads nothing from it.
- **FR-MOB-004.6**: A link that the app doesn't support (admin pages, authentication links) opens in the phone's browser as it does today.
- **FR-MOB-004.7**: A link without the organization parameter (for example in an old email) opens in the active organization if the user has access there, and shows the no-access screen otherwise.

## 4. Business rules
- **BR-MOB-004.1**: The `org` parameter is a hint, never a permission. The backend still checks the user's linked children and memberships on every request.
- **BR-MOB-004.2**: **Supported destinations** (existing web routes, from `dashboard.routes.ts`):
  - Messages: `/communication/channels/:id`, `/communication/direct/:id`, `/communication/inbox/:id`
  - Notifications: `/notifications`, `/parent/notifications`
  - Family finances: `/parent/finances`, `/parent/finances/pay`, `/parent/finances/receipts/:id`
  - Parent pages: `/parent/portal`, `/parent/progress`, `/parent/schedule`
  - Courses and work: `/courses/:id`, `/assignments/:id`
- **BR-MOB-004.3**: Admin routes (`/admin`, `/financial-module`) and authentication links (`/login`, `/reset-password`, `/accept-invitation/:id`, `/invitacion/:token`, `/auth/magic-link-callback`) are never opened by the app in this release.
- **BR-MOB-004.4**: One shared function builds every link, and it builds them from the environment's own base URL (`APP_URL`). Nothing assembles links by hand.
- **BR-MOB-004.5**: Each environment publishes its own association files (iOS and Android) at its own host, listing only that environment's app identifiers, so a staging build never claims production links.
- **BR-MOB-004.6**: The files are served by `web-dashboard` as JSON, with no redirect, and must not fall through to the not-found page or a sign-in redirect.

## 5. Data
- No entities. Link-building reads the organization of the item being linked.
- Tenancy: links name an organization, and the destination is still protected by the normal organization and ownership checks.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /.well-known/apple-app-site-association` (served by `web-dashboard`) | iOS Universal Links association | public | .1 |
| `GET /.well-known/assetlinks.json` (served by `web-dashboard`) | Android App Links association | public | .1 |

Backend: a shared link-building helper used by notifications, the invitation and reminder emails and the share buttons. *As built (S01):* `buildAppLink(path, { organizationId?, query? })` in `libs/shared/src/lib/app-link.ts`; every existing link site was converted, and a test fails if a server file builds a link from `APP_URL`/`DASHBOARD_URL` by hand.

Events / side effects: none.

## 7. UX
- The app opens straight on the destination, with its back button leading to the matching tab (for example Mensajes).
- The no-access screen explains the situation and offers to go to Inicio or switch school.
- States: not signed in, loading the destination, no access, item no longer exists (*"Este contenido ya no está disponible"*).

## 8. Non-functional
- **Security:** a link can't be used to read anything the user couldn't already read, and a link to another tenant's item shows nothing from it.
- **Reliability:** association files are checked on each deployed environment as part of releasing (status 200, JSON, no redirect).
- **Privacy:** links contain ids only, no names or message text.

## 9. Out of scope
- Authentication links (sign-in, password reset, invitations and magic links) opening in the app.
- Deferred deep links (installing the app from a link and then continuing to the destination).
- Links for roles other than guardians, admin routes, and custom URL schemes.
- QR codes.

## 10. Open questions
- [x] Links carry the school/organization. **Decided (2026-12-01).** The parameter is `org`, because the tenant in the code is the organization. **Name confirmed (2026-12-02).**
- [ ] Do links need the specific school inside an organization too, for organizations with several schools?
- [ ] Should authentication links open in the app later (magic-link sign-in, invitations)?
- [ ] Where do emails and shared links get their base URL in staging and dev? *S01: from that backend's `DASHBOARD_URL` or `APP_URL`, so each environment links to itself once its variables are set.*

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-004-S01](../slices/MOB-004-S01-link-builder.md) | One link builder that adds `?org=` to emails, notifications and share links | .2 | In review |
| MOB-004-S02 | Open the app from a link (association files per environment, supported destinations, push taps) | .1 .3 .6 | Proposed |
| MOB-004-S03 | Sign-in first, no-access and missing-content screens, links without `org` | .4 .5 .7 | Proposed |
