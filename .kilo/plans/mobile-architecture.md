# Skooltrak mobile app — architecture & plan (updated 2026-12-01)

**Status:** Draft for review · **Repo:** JoelNieto/skooltrak · **Specs:** the FRDs in `docs/product/frd/` are the source of truth for behavior (per `docs/product/README.md`, when a plan and an FRD disagree, the FRD wins). This document is the technical plan behind them.
**FRDs:** [MOB-001 App foundation](../../docs/product/frd/MOB-001-mobile-app-foundation.md) · [MOB-002 Notifications and live updates](../../docs/product/frd/MOB-002-notifications-and-live-updates.md) · [MOB-003 Family mobile experience](../../docs/product/frd/MOB-003-family-mobile-experience.md) · [MOB-004 Deep links](../../docs/product/frd/MOB-004-deep-links.md)
**Stack:** Capacitor 8 + Capgo (live updates) · Angular (same version as `web-dashboard`) · existing `dashboard-backend` (NestJS, REST, Prisma, Better Auth)
**Identifiers:** Bundle ID / app ID `io.quadratics.skooltrak` · hosts `app.skooltrak.com` (production), `staging.skooltrak.com`, `dev.skooltrak.com` (staging and dev not built yet)

> **As built so far (2026-12-02)**, where the code now differs from this plan:
> - **Auth (§5):** the API never resolved Better Auth sessions: `AuthModule` sets `disableGlobalAuthGuard: true`, so `request.session` was never populated and the web app runs entirely on the JWT path. MOB-001-S01 added the `bearer` plugin **and** a session-token path in `BetterAuthGuard` (non-JWT bearer tokens only; the organization comes from `session.activeOrganizationId`).
> - **TokenStore (§3, §5):** for now it lives in `apps/mobile/src/app/core/token-store.ts`, not in `libs/client-auth`. Move it when the web app needs the abstraction.
> - **`libs/ui` in mobile:** imported component by component (`#/ui/<component>`); the `#/ui` barrel pulls in tiptap and doubled the bundle.
> - **Push (§8):** FCM HTTP v1 is called directly (service-account JWT signed with `jsonwebtoken`), so `firebase-admin` isn't added. On the app, `@capacitor/push-notifications` returns an APNs token on iOS, so one FCM path needs `@capacitor-firebase/messaging` (open question in MOB-002).
> - **Origins (§4):** `deploy/compose.yml` now adds `capacitor://localhost` and `https://localhost` to the dashboard API's `CORS_ORIGINS` and `TRUSTED_ORIGINS`.
>
> **Corrections from reading the repo (2026-12-01).** An earlier version of this plan assumed `SchoolMembership`, an `x-school-id` header and mixed roles per school. The code works differently, and this version follows the code:
> - The tenant is the **organization** (Better Auth organization plugin; `session.activeOrganizationId`; `POST /v1/organizations/active`). A school belongs to an organization. In the UI, "school" is still the word users see.
> - A guardian has one `Parent` profile **per organization** (`@@unique([userId, organizationId])`), and `GET channels` and `GET direct` already return a parent's items across organizations.
> - A user has **one role** (`User.role`), so mixed roles (teacher in one organization, guardian in another) are not supported.
> - Automatic translation of messages doesn't exist in the web app, so it's not in the mobile scope.
> - The parent home (HOM-001) is organized **per child**, with a child switcher, not as a single feed.

## 1. Decisions (answered)

- **One Skooltrak app** in the App Store and Google Play. No white-label apps, because a parent can have children at more than one school.
- **Multiple organizations per guardian:** one identity, one `Parent` profile per organization. The app keeps an **active organization** (Better Auth session) and also offers combined views across all of them.
- **Combined views by default** (2026-12-01): Inicio opens on "Todos los hijos" and Mensajes lists everything together, with a school filter.
- **Minimum OS versions:** iOS 16+ and Android 8+ (API 26). Checked against Capacitor 8 (iOS 15+, API 24+) at scaffold time: fine.
- **Routine digest at a fixed 6 pm, `America/Panama` time**, not configurable.
- **Deep links carry the organization** as `?org=<organizationId>` (decided as `?school=<id>`; renamed because the code's tenant is the organization, confirm the name).
- **Real-time: server-sent events (SSE) from NestJS**, one stream per signed-in user, ids only.
- **Environments and hosts:** production `app.skooltrak.com`, staging `staging.skooltrak.com`, dev `dev.skooltrak.com` (staging and dev don't exist yet).
- **Mobile audience in order:** guardians first; teachers and students later; admins and staff stay on web. In the first release only `PARENT` has a mobile experience, and every other role sees a web-only screen.
- **`apps/mobile` is a new Nx app:** a client-rendered Angular build (no SSR) on the same Angular version and shared libraries as `web-dashboard`.
- **Capgo** handles live updates (OTA) of the web bundle. Native changes go through store releases.
- **Bundle ID:** `io.quadratics.skooltrak`, also the iOS bundle identifier, Android `applicationId`, Capacitor `appId` and Firebase app id for production. It can't be changed after the store records exist.
- **Data layer: REST + Prisma.** Verified at commit 7865c8d: 49 NestJS controllers, `HttpClient` and `rxResource` in Angular, Prisma 7, and no GraphQL or Apollo code. The October "Drizzle + GraphQL" decision was not implemented.

## 2. Scope & phasing

| Phase | Audience | Scope | FRDs |
|---|---|---|---|
| **M0: Foundations** | — | `apps/mobile` scaffold, Capacitor 8, Capgo updater, bearer sign-in with secure storage, school picker, CI to the Capgo `staging` channel, TestFlight and Play internal testing | MOB-001 |
| **M1: Families** | Parents/guardians | Inicio, Mensajes, Horario, Calificaciones, notification center, push by urgency, daily digest, live updates, deep links, offline reading | MOB-001 to MOB-004 |
| **M2: Finances** | Parents/guardians | The FIN-001 parent pages inside the app | FIN-001 (new slice) |
| **M3: Teachers** | Teachers | Attendance, channel messaging, quick grading, schedule | FRD to write |
| **M4: Students** | Students (not PK) | Scoped channels, assignments, schedule. No DMs | FRD to write |

## 3. Repo structure

```
apps/
  mobile/                 # Angular, client-rendered build → www → Capacitor (appId io.quadratics.skooltrak)
    android/  ios/        # native projects (committed)
    capacitor.config.ts
  web-dashboard/          # unchanged (SSR)
libs/
  client-auth/            # existing token + bearer interceptor; add a TokenStore abstraction (web: browser storage, mobile: secure storage)
  shared/                 # DTOs, enums, types, utils
  ui/                     # design system, theming tokens (per-school brand at runtime)
  feature-*/              # feature code extracted from web-dashboard as slices need it
    feature-messaging/    # channels, DMs
    feature-parent/       # parent home, schedule, progress
    feature-finance-family/
  mobile-platform/        # NEW: wrappers for Capacitor plugins (push, deep links, network, app lifecycle)
```

Per the product README, slices are vertical and user-visible, so there is no standalone "move code into libraries" slice. Each slice extracts what it needs from `web-dashboard` into a `libs/feature-*` library, with the web app consuming the same library, in the same PR. Platform differences (storage, push, file download) are injection tokens in `libs/mobile-platform`; the web app supplies browser or no-op versions.

## 4. Runtime & environments

### Environments

| Environment | Host | Mobile build | Bundle / app ID | Capgo channel | Firebase project |
|---|---|---|---|---|---|
| Production | `app.skooltrak.com` | Store release | `io.quadratics.skooltrak` | `production` | skooltrak-prod |
| Staging | `staging.skooltrak.com` | TestFlight / Play internal | `io.quadratics.skooltrak.staging` | `staging` | skooltrak-staging |
| Dev | `dev.skooltrak.com` | Local and internal builds | `io.quadratics.skooltrak.dev` | `dev` | skooltrak-dev |

- Each build points at its own host and ships with its own Firebase config, through Xcode build configurations and Android product flavors. The names above are a proposal.
- **Staging and dev aren't built yet.** Each needs DNS, a Caddy block, its own Compose stack with its own database (a separate Neon branch or project, never production data), and a deploy workflow. Today `.github/workflows/deploy.yml` only deploys `main` to production. Until then, the first mobile builds can point at a local backend.
- Production Caddy sends `/api/*` on `app.skooltrak.com` to `dashboard-backend` and everything else to `web-dashboard`. Staging and dev should be set up the same way.
- Staging and dev hold test data only, since students are minors.

### Runtime

- `nx build mobile` outputs static files to `dist/apps/mobile/browser`, which become Capacitor's `webDir`. The API base URL comes from the build flavor's environment config.
- Bundle size matters because Capgo downloads it on every update. Use lazy-loaded routes per role and feature, and keep the store directory and admin code out.
- The app runs at `capacitor://localhost` on iOS and `https://localhost` on Android. `deploy/compose.yml` sets `CORS_ORIGINS` and `TRUSTED_ORIGINS` for `dashboard-backend` (both Capacitor origins added in MOB-001/MOB-002-S01). Add both Capacitor origins in every environment, and make sure Better Auth's `trustedOrigins` picks them up.
- The generated OpenAPI clients (`libs/api-client-dashboard`) return untyped responses today (`docs/api-clients.md`), so mobile uses hand-written `HttpClient` services like the web. A slice that touches a controller adds `@ApiOkResponse` types and regenerates with `bun run openapi`.
- Planned native plugins: `@capgo/capacitor-updater`, `@capacitor/push-notifications`, `@capacitor/app`, `@capacitor/splash-screen`, `@capacitor/status-bar`, `@capacitor/keyboard`, `@capacitor/network`, `@capacitor/preferences`, `@capacitor/camera`, `@capacitor/filesystem` and `@capacitor/share` (for later phases, such as payment receipts), and a secure-storage plugin backed by Keychain/Keystore (e.g. `@aparajita/capacitor-secure-storage`).

## 5. Authentication

- The web app uses Better Auth with cookies, and cookies don't work reliably cross-origin in the WebView. Better Auth is configured today with the `magicLink` and `organization` plugins only. Enable the **`bearer` plugin** on `dashboard-backend`: after `POST /api/auth/sign-in/email` the app reads the session token from the response header and sends `Authorization: Bearer …`. Because it is still a Better Auth session, `activeOrganizationId` works exactly as on the web.
- **Don't use the legacy JWT path.** `BetterAuthGuard` also accepts a JWT signed with `JWT_SECRET`, but that path ignores the active organization (it uses `dbUser.organizationId`) and is marked deprecated.
- The token lives in **secure storage**, never in localStorage or Preferences. `libs/client-auth` has a bearer interceptor and an access-token helper today. Add a `TokenStore` interface with a browser implementation (unchanged behavior) and a mobile one.
- Startup: read the token → fetch the session → fetch `me/organizations` → restore the last active organization → open Inicio. A user whose role isn't `PARENT`, or who hasn't finished onboarding, sees the web-only screen.
- Sign-out ends the session, closes the live stream, unregisters the push token and clears cached data.
- Apple requires in-app account deletion: `POST me/account-deletion-request` records a request (`AccountDeletionRequest`) that an admin processes (open question in MOB-001).
- The mobile build has no password reset, magic-link sign-in or invitation screens in the first release. "¿Olvidaste tu contraseña?" opens the web page.

## 6. Organizations ("schools")

- **Data model (existing):** `User` → `Parent` (one per organization, linked to `Student`s) and `Member` (Better Auth). A user has one `User.role`.
- **Active organization:** server-side, in the session. The app calls `POST /v1/organizations/active` when the guardian picks a school. There is no `x-school-id` header, so nothing the client sends decides access, and every service still scopes by the session's organization or by the user's own `Parent` profiles.
- **New endpoint:** `GET /api/v1/me/organizations` lists the organizations where the user has linked children, each with its schools (name, logo, theme) and children.
- **Combined views:** `GET channels` and `GET direct` already return a parent's items across organizations, with unread counts, so Mensajes merges the two lists on the phone and labels each row with its school. Inicio's "Todos los hijos" needs the alerts of every child. Use the existing per-child home calls, and add one aggregate endpoint only if they prove too chatty (open question in MOB-003).
- **Per-organization views** (schedule, grades, finance statement) use the child's organization. Opening one from a combined item sets the active organization first.
- **Branding:** school name, logo and theme colors load at runtime and apply through `libs/ui` tokens. Branding lives on the school, and an organization can have several, so combined lists show each item's own school (open question in MOB-001).
- **Mixed roles** are not supported (single `User.role`). Supporting them is a larger change to roles and permissions, outside this plan.

## 7. Data & offline

- Mobile uses the same `dashboard-backend` REST endpoints as the web, through `HttpClient` and the existing `rxResource` pattern. It adds no new data-fetching library.
- Offline is a **read-only cache**: an interceptor plus storage keeps the last successful `GET` responses for Inicio, the Mensajes list and recent conversations, Horario and Calificaciones, keyed by user, organization and URL. Persist it with `@capacitor/preferences` or SQLite, depending on size. Writes need a connection, and the UI shows an offline banner based on `@capacitor/network`.
- Entries carry a timestamp so screens can say "actualizado hace…". Clear everything on sign-out.
- **`since` cursor:** list endpoints for channels, direct conversations and notifications accept a `since` cursor and return only what changed after it. The live stream and the cache use it to catch up after a gap.

## 8. Real-time & push notifications

### Live updates in the foreground: SSE

The Socket.IO gateways were deliberately removed in COM-003 and the web UI polls today (`UNREAD_POLL_MS`). The `socket.io` packages in `package.json` are leftovers and unused. Mobile adds one SSE endpoint and keeps everything else on REST.

- **Endpoint:** `GET /api/me/events` (a NestJS `@Sse()` handler, `text/event-stream`). One stream per signed-in user covers all that user's organizations, which fits the combined views.
- **Auth:** `EventSource` can't send an `Authorization` header, so the client uses a fetch-based SSE client (such as `@microsoft/fetch-event-source`) with the bearer token. The server closes the stream when the session ends.
- **Events carry only ids and counts**, for example `message.created { organizationId, channelId, messageId }`, `unread.changed`, `notification.created`, `charge.updated`. The client then refetches through REST, so authorization stays in the existing endpoints. Each event has an id, and `Last-Event-ID` or the `since` cursor catches up after a gap.
- **Server:** an in-memory event bus (an RxJS subject or `@nestjs/event-emitter`), filtered per user by organization and role. One `dashboard-backend` container runs today, so in-memory is enough. With more than one instance, publish through Postgres `LISTEN/NOTIFY` (direct, non-pooled connection on Neon) or Redis.
- **Heartbeat:** a comment line every 25 seconds.
- **Caddy:** `reverse_proxy` streams, but the shared `common` snippet sets `encode zstd gzip`. Check on staging that compression doesn't buffer the stream. If it does, exclude `text/event-stream` and set `flush_interval -1` on that route.
- **Lifecycle:** open in the foreground, close in the background (`@capacitor/app`), and catch up on resume. If it can't reconnect a few times in a row, fall back to polling as the web does.

### Push in the background

- **Transport:** FCM for Android and iOS (one sending path), via `firebase-admin`, which isn't a dependency yet. COM-003 removed the earlier push and Novu stub and sends only an email reminder (existing Resend sender), so mobile push is new infrastructure. *(As built: FCM HTTP v1 directly; see the note at the top.)*
- **Firebase:** one project per environment (see the table), each backend holding only its own service-account key.
- **New backend pieces:** `DeviceRegistration`, `NotificationPreference`, `urgency` on `ChannelPost`, and extra fields on the existing in-app `Notification` (`organizationId`, `urgency`, `targetType`, `targetId`, `pushedAt`, `digestedAt`), all as Prisma migrations, and an adapter that sends pushes.
- **Payload:** `{ organizationId, type, entityId, urgency, deepLink }` with no message text (`deepLink` built by the shared link builder, MOB-004). Tapping switches the active organization, then opens the screen.
- **Urgency tiers:** *Emergencia* (immediate, high priority, can't be muted), *Importante* (immediate), *Rutina* (held for the digest). The default tier by event is the table in MOB-002 BR .3, and channel posts get an `urgency` chosen by the author. This amends COM-003.
- **Digest:** a `@nestjs/schedule` job (already a dependency) runs at 18:00 `America/Panama`, builds one digest per guardian across organizations, and skips days with nothing new. Panama has no daylight saving, so the schedule never shifts.
- Read receipts are recorded when the item is viewed in the app, not when the notification arrives.

## 9. Deep links (MOB-004)

Each environment's host serves `web-dashboard`, so a link opened without the app lands on the matching web page.

- Universal Links (iOS) and App Links (Android) on each environment's host. A build only verifies the domain in its own entitlements: `applinks:app.skooltrak.com` for production, and the staging and dev hosts for those builds.
  - `/.well-known/apple-app-site-association` lists `<TEAM_ID>.<that environment's bundle id>` and the allowed paths (JSON, no redirect, no extension).
  - `/.well-known/assetlinks.json` lists that environment's package name and the SHA-256 fingerprints of its signing keys.
  - The files differ per environment, so generate them at deploy time. `web-dashboard` is SSR with a catch-all `**` route, so check on each host that both files return 200 with the right content type and don't fall through to the not-found page.
- **The organization travels in the link** as `?org=<organizationId>`, added by one shared backend function used by notifications, invitation and reminder emails and share links. It is a hint only; the backend still checks access. No access → "No tienes acceso" screen.
- **Supported paths** are existing web routes (`/communication/channels/:id`, `/communication/direct/:id`, `/communication/inbox/:id`, `/notifications`, `/parent/notifications`, `/parent/finances`, `/parent/finances/pay`, `/parent/finances/receipts/:id`, `/parent/portal`, `/parent/progress`, `/parent/schedule`, `/courses/:id`, `/assignments/:id`).
- Admin routes and authentication links (`/login`, `/reset-password`, `/accept-invitation/:id`, `/invitacion/:token`, `/auth/magic-link-callback`) are never opened by the app in the first release.

## 10. Capgo live updates

- **App:** one Capgo app per bundle ID, or one app with channels, depending on Capgo's plan limits (decide in MOB-001-S03). Each build listens only to its own channel.
- **Channels:** `dev`, `staging`, `production`, plus optional `pilot` channels.
- **Flow:** CI on merge to `main` builds `apps/mobile` and runs `npx @capgo/cli bundle upload --channel staging`. After QA, promote to `production`, ideally as a gradual rollout. If the API host is baked into the bundle, production needs its own build, or the host has to come from runtime config. Settle this in S03.
- **Safety:** call `CapacitorUpdater.notifyAppReady()` right after Angular bootstraps, so a bundle that never calls it is rolled back automatically. Each bundle declares the minimum native version it needs. Enable end-to-end bundle encryption (key in CI secrets) and delta updates.
- **OTA covers** web-layer changes only. A new plugin, a changed permission or entitlement, or a Capacitor upgrade needs a store release. OTA updates must not change the app's core purpose (store rules).
- **Versioning:** native `MAJOR.MINOR`, bundle `MAJOR.MINOR.PATCH`. A PATCH bump is OTA-only.

## 11. Native release

- Register the bundle IDs in the Apple Developer portal (Push Notifications and Associated Domains) and as Play Console package names. Only production is public. Staging goes to TestFlight and Play internal testing.
- Organization store accounts (Apple needs a D-U-N-S number, so start early). Decide whether the seller is Quadratics or Skooltrak.
- Native builds come from CI: GitHub Actions with a macOS runner, or Capgo's cloud native builds (evaluate in M0).
- Store review needs demo accounts in production: a guardian with children in two organizations.

## 12. Security & privacy

- Students are minors (Ley 81 de 2019). Collect only what the app needs, no ad or tracking SDKs, and crash reports without personal data. Prepare the App Store privacy labels and the Play Data safety form before the first submission.
- Staging and dev never hold copies of production data.
- Mobile follows the web's message rules: no DMs with students, students only in scoped channels.
- Pushes and the live stream carry no message text.
- Payment receipt photos are uploaded through signed URLs and never kept in the gallery cache.

## 13. Testing

- Unit tests live in the feature libraries and are shared with web. Each slice proves cross-tenant refusal for any endpoint it adds, as the product README requires.
- Playwright e2e is tagged with the FR it proves (for example `@FR-MOB-003.4`), against the mobile web build in a mobile viewport (as built: the `mobile` and `mobile-after` projects in `web-dashboard-e2e`, app on :4400). Before release, smoke-test on real devices (BrowserStack or physical phones): push, deep links, the live stream, OTA apply and rollback, with one device at each minimum OS (iOS 16, Android 8).
- Live stream: events only for what the user can see, closes on sign-out and expiry, catches up without gaps or duplicates, works through Caddy with compression on (check on staging).
- Digest: test the job with an injectable clock (two organizations produce one digest; nothing to send produces nothing; it runs at 18:00 `America/Panama`).
- Deep links: a link to an organization the user doesn't belong to shows the no-access screen and loads nothing. Each environment's association file lists only that environment's bundle ID.
- Environments: a staging build can't reach production's API or push project.
- OTA drill before launch: ship a deliberately broken bundle and confirm automatic rollback.

## 14. Slices and suggested build order

The slices are defined in the FRDs (each one vertical, per the product README). Suggested order:

0. **Environments** (platform work): `staging` and `dev` hosts, Compose stacks, databases, deploy workflows, Capacitor origins in `CORS_ORIGINS` and `TRUSTED_ORIGINS`.
1. MOB-001-S01 Sign in and out on the phone (scaffold, `bearer` plugin, secure storage, web-only screen) — *in review*
2. MOB-001-S02 Choose my school (`me/organizations`, active organization, branding) — *in review; the picker lists schools*
3. MOB-001-S03 Updates without the store (Capgo, rollback drill) — *in progress: Capgo app `io.quadratics.skooltrak` with a `production` channel; OTA verified on an iPhone (2026-12-02). `apps/mobile/package.json` marks the Capacitor project root for Capgo. Next: environment channels, min native version, CI upload, rollback drill*
4. MOB-003-S01 Inicio for guardians — *in review (web parent home now shares its types and labels through `libs/shared/parent-home.ts`)*
5. MOB-003-S02 Mensajes: one list, read channels, confirm reading — *in review (channel/direct summaries gained `organizationId`)*
6. MOB-004-S01 One link builder with `?org=` (backend, can run in parallel) — *in review: `buildAppLink` in `libs/shared/app-link.ts`*
7. MOB-002-S01 Push for a new direct message (device registration, FCM) — *in review: server + app (`@capacitor-firebase/messaging`); needs Firebase files and an APNs key per environment*
8. MOB-003-S03 Reply in channels and direct messages
9. MOB-002-S02 Urgency on channel posts · MOB-002-S03 Daily digest · MOB-002-S04 Notification settings
10. MOB-004-S02 and S03 Open the app from links; sign-in and no-access flows
11. MOB-002-S05 Live updates (SSE, `since` cursor, fallback)
12. MOB-003-S04 Horario and Calificaciones · S05 Notification center · S06 Offline reading
13. MOB-001-S04 Delete my account · S05 Store-ready build → **M1 release**
14. Then M2 (FIN-001 pages in the app), M3 teachers, M4 students, each with its own FRD.

## 15. Open questions

Tracked in each FRD's section 10. The ones that block the earliest slices:
1. Account deletion process: who handles it, within how many days (MOB-001, needed before store submission).
2. Is `urgency` on channel posts approved, and who may send *Emergencia* (MOB-002)?
3. Push preview: no message text on the lock screen, as proposed (MOB-002)?
4. Should Inicio default to "Todos los hijos" even though HOM-001 BR .9 defaults to one child (MOB-003)?
5. Can guardians start conversations from the app in the first release (MOB-003)?
6. ~~Is `?org=` the right parameter name~~ (confirmed 2026-12-02), and do links also need the school inside an organization (MOB-004)?
7. Apple seller name (Quadratics or Skooltrak) and the crash-reporting tool.
8. Per-environment bundle IDs (`.staging`, `.dev`) and whether Capgo gets one app per ID or one app with channels.
