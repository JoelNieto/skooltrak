# MOB-001 — Mobile app foundation

| | |
|---|---|
| **Status** | In build |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-30 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) · [IAM](../capabilities.md#iam-identity--access) · [HOM-001](HOM-001-persona-home-dashboards.md) · [COM-003](COM-003-channels-and-direct.md) · [FIN-001](FIN-001-financing-module.md) · [MOB-002](MOB-002-notifications-and-live-updates.md) · [MOB-003](MOB-003-family-mobile-experience.md) · [MOB-004](MOB-004-deep-links.md) · `apps/mobile` |

## 1. Problem & outcome
Guardians follow their children through the web app only. On a phone they have to open a browser, sign in again and find the right page, and the web app can't tell them anything while it's closed. Families with children at more than one school have to switch between them by hand.

When this ships, a guardian installs one app, **Skooltrak**, from the App Store or Google Play, signs in with the account they already use on the web, and stays signed in. They pick among their schools, and the app updates itself without waiting for store review. Everyone else who signs in is told clearly that their role is web-only for now.

**Success metric (proposal):** 60 % of guardians with a linked child at a launched school open the app at least once a week, 8 weeks after that school's launch.

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent / guardian | Install, sign in and out, choose the active school, delete their account | existing session; role `PARENT` | Linked children, possibly across organizations |
| School admin, Teacher, School office staff, Student | Sign in and see a "web only" screen | — | — |
| Prospective user (no organization or role yet) | Sign in and see a "finish setting up on the web" screen | — | — |

Role and permissions are the ones already seeded (see [personas](../personas.md)). No new `Perm.*` key.

## 3. Functional requirements

### Install and session
- **FR-MOB-001.1**: A person can install **Skooltrak** from the App Store (iOS 16+) or Google Play (Android 8+, API 26). It is one app for every school.
- **FR-MOB-001.2**: A guardian signs in with the same email and password they use on the web.
- **FR-MOB-001.3**: The session survives closing and reopening the app, until the user signs out or the session expires. The credential is kept in the phone's secure storage.
- **FR-MOB-001.4**: A user signs out from the app. The session ends on the server, and the cached data and the push registration of that phone are removed.
- **FR-MOB-001.5**: *"¿Olvidaste tu contraseña?"* opens the web page `/forgot-password` in the phone's browser. The app has no reset screen in this release.

### Schools
- **FR-MOB-001.6**: A guardian with linked children in more than one organization sees them in a school picker and chooses the **active** organization. The app remembers the last choice. A guardian with only one organization skips the picker.
  - *Decided (2026-12-02):* the picker lists **schools** (the schools the guardian's children attend, each with those children); choosing one makes its organization the active one. A guardian whose children all attend one school skips the picker.
- **FR-MOB-001.7**: Every screen that belongs to a school shows that school's name and logo, and uses its theme colors where the school has set them. Items from several schools in one list each show their own school.
- **FR-MOB-001.8**: A user whose role has no mobile experience yet (any role other than `PARENT`) or who hasn't finished onboarding sees a screen that says the feature is available on the web, with a link to the web app and a sign-out button. They never see data in the app. (*Teachers get the app with [MOB-006](MOB-006-teacher-mobile-experience.md)-S01 and students with [MOB-007](MOB-007-student-mobile-experience.md)-S01; until those ship, this holds for them.*)

### Updates
- **FR-MOB-001.9**: Changes to the web layer of the app reach users without a store release: the app downloads an update in the background and applies it the next time it opens.
- **FR-MOB-001.10**: If an update breaks the app so that it can't start, the phone returns to the previous working version by itself.

### Account
- **FR-MOB-001.11**: A guardian can request **deletion of their account** from the app's account screen, after a confirmation. They are signed out at once, see that the request was received and when the account will be deleted, and get an email confirming it. Signing in again before then offers to keep the account, which cancels the request.

### Feeling like a phone app (*added 2026-12-04, from the mobile design audit*)
- **FR-MOB-001.12**: When the guardian brings the app back from the background after **at least 1 minute** away, the open screen reloads its data. What was on screen stays visible while it loads, without a loading placeholder, and is replaced when the new data arrives. A shorter switch reloads nothing. Offline, the screen keeps what it shows (MOB-003 FR .11). *Decided 2026-12-04.*
- **FR-MOB-001.13**: Every screen that shows loaded data can be refreshed by **pulling down** from its top: Inicio, Cursos and a course, an assignment, Tareas, Horario, Mensajes, a conversation or channel, and Notificaciones. A spinner shows while it reloads. Offline, the pull ends at once and the offline banner stays. *Decided 2026-12-04.*
- **FR-MOB-001.14**: On Android, the system back button (or back gesture) goes back one screen within the app. On the main screen of Cursos, Mensajes or Mi cuenta it goes to Inicio, and on Inicio it **sends the app to the background** (it doesn't close it, so coming back is instant). The sign-in screen and the school picker before a school is chosen also send the app to the background. *Decided 2026-12-04.* With the *Más* grid open (MOB-003 FR .23), back closes it and does nothing else. (*Amended 2026-12-28*.)
- **FR-MOB-001.15**: Going back to a screen returns to where the guardian had scrolled (e.g. from an assignment back to Tareas or a course). Opening a new screen starts at its top.

### Motion (*added 2026-12-04, from the motion audit*)
- **FR-MOB-001.16**: On iOS, swiping from the left edge of the screen goes back one screen, with the previous screen following the finger; letting go early cancels it. It goes where Android's back button goes within a stack (FR .14). *Confirmed 2026-12-04: missing today.*
- **FR-MOB-001.17**: Opening a deeper screen (a course, an assignment, a conversation, Tareas, Horario, Notificaciones) slides it in from the right; going back slides it out. Switching between the tabs' main screens cross-fades. The tab bar, which floats over the page (MOB-003 FR .23, *amended 2026-12-28*), stays still. With *reduce motion* on, or on a web view without view transitions, screens change at once.
- **FR-MOB-001.18**: Everything the guardian taps (rows, buttons, chips, tabs, days) shows it is pressed the moment the finger lands: rows darken, buttons darken or shrink slightly. Scrolling over a list leaves nothing pressed.
- **FR-MOB-001.19**: Changes inside a screen settle in instead of jumping: loaded lists fade in over their placeholder, a reload dims the list until the new one arrives, a chosen child, day, period or filter eases into place, and a badge whose count goes up pops once. With *reduce motion* on, everything changes at once (a reload still dims).
- **FR-MOB-001.20**: Opening a conversation slides the tab bar away and moves the message box down with it; going back slides it up. A sent message rises into place and the conversation scrolls smoothly to it, but only when the guardian was already at the bottom.
- **FR-MOB-001.21**: The phone gives a light haptic tap when an action takes effect: a pull to refresh starts, a message or reply is sent (an error tap if it fails), a reading is confirmed, and a child, day or period is chosen.
- **FR-MOB-001.22**: Scrolling past either end of a page stretches it and it springs back, with the phone's own effect: the rubber band on iOS, the system's overscroll effect on Android (a stretch on Android 12+, a glow on older versions). Nothing moves while the *Más* grid is open. *Decided 2026-12-30.*

## 4. Business rules
- **BR-MOB-001.1**: The session credential is stored only in the operating system's secure storage (Keychain on iOS, Keystore on Android). It is never written to web storage, logs or crash reports.
- **BR-MOB-001.2**: Mobile signs in through Better Auth's bearer-token support, so the existing session (and its active organization) works as on the web. The legacy JWT path in `BetterAuthGuard` is not used by mobile, because it ignores the active organization and is deprecated.
  - *As built (S01):* the API never resolved Better Auth sessions before this slice. `AuthModule` registers the library with `disableGlobalAuthGuard: true`, so `request.session` is never set and the web app authenticates only through the JWT path. S01 adds the `bearer` plugin and a session-token path to `BetterAuthGuard`: a bearer token that isn't a JWT is looked up as a Better Auth session (only the `Authorization` header is passed on, so cookies still don't authenticate anything), and the organization comes from `session.activeOrganizationId`, falling back to the user's organization. An unknown, expired or signed-out token gets 401 `Invalid session`. The web JWT path is unchanged.
- **BR-MOB-001.3**: Organization context is decided on the server (`session.activeOrganizationId`, set through the existing `POST /v1/organizations/active`). Any organization id sent by the client is only a hint, and every request is still checked against the user's memberships and linked children.
- **BR-MOB-001.4**: In this release the only role with a mobile experience is `PARENT`. A user holds one role today (`User.role`), so a person who is a teacher in one organization and a guardian in another is not supported and sees the web-only screen.
- **BR-MOB-001.5**: Each build talks only to its own environment (production, staging or dev), and to its own push project. Staging and dev hold test data only, never copies of production data.
- **BR-MOB-001.6**: An update may change only the web layer. Anything that adds or changes native code, permissions or entitlements ships through the stores. Each update declares the minimum native version it needs, and older installs don't receive it.
- **BR-MOB-001.7**: A deletion request doesn't delete anything by itself. It is recorded, confirmed to the user, and carried out 30 days later (BR .10); every platform admin (`SYSADMIN`) gets an in-app notification of it.
- **BR-MOB-001.8**: Only a guardian (role `PARENT`) can request deletion from the app. Other roles get 403 *"Solo las cuentas de acudiente pueden eliminarse desde la app."* A user has at most one pending request; asking again returns the pending one.
- **BR-MOB-001.9**: Requesting deletion ends all the user's sessions, on every device. While the request is pending, signing in shows the date it will be carried out with *Conservar mi cuenta* (cancels it) and *Cerrar sesión*. A user can only see or cancel their own request.
- **BR-MOB-001.10**: When a request is due, the server deletes the account: its sessions, credentials, push devices, notifications and memberships go, and its name, email and photo are replaced (name *"Usuario eliminado"*, an unusable email), and it is blocked. The account row stays, so the guardian's messages and replies remain in the school's history under *"Usuario eliminado"*. The school's guardian records (`Parent`) are the school's data: they stay, detached from the account. The user gets an email that the account was deleted.
- **BR-MOB-001.11**: Swiping back on iOS is off where there is nothing to go back to within a stack: Inicio and the main screens of Cursos, Mensajes and Mi cuenta (as in other iOS apps), while the *Más* grid is open (*amended 2026-12-28*), and the screen shown right after signing in or choosing a school (it never returns to sign-in or the school picker). Violated: the swipe does nothing.
- **BR-MOB-001.12**: A screen change animates once. When the system already animated it (iOS swipe back: `hasUAVisualTransition`), the app's own transition is skipped, as it is for the first screen, sign-in, the school picker and a change of child, week or day on the same screen.
- **BR-MOB-001.13**: Haptics follow the phone's own setting (system haptics on iOS, touch feedback on Android) and never fail: off a phone, or in an install built before the haptics plugin (updated by live update), they do nothing.

## 5. Data
- Entities touched: `User`, `Session` and `Member` (Better Auth, unchanged); `Parent` (linked children per organization), read-only.
- New: `AccountDeletionRequest` (`id`, `userId`, `requestedAt`, `dueAt`, `status` `PENDING | CANCELLED | DONE | REJECTED`, `resolvedAt`, `resolvedById`). `REJECTED` is reserved for platform admins (not built yet).
- Tenancy: the organization list contains only organizations where the user has a `Parent` profile with a linked child, or is a member. The user can only act on their own deletion request.
- Audit: deletion requests are recorded with their status changes. Sign-ins are already logged by Better Auth.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `POST /api/auth/sign-in/email` | Sign in (existing). With the bearer plugin enabled, the response carries the session token (`token` in the body, `set-auth-token` header) | public | .2 |
| `POST /api/auth/sign-out` | End the session (existing) | session | .4 |
| `GET /api/v1/auth/me` | Current user, role and onboarding step (existing); the app uses it to choose between the family app and the web-only screen | session | .3 .8 |
| `GET /api/v1/me/organizations` *(new, S02)* | Organizations where the user has linked children, each with the schools those children attend (name, signed logo URL, theme colours), the children, and which one is active | session | .6 .7 |
| `POST /api/v1/organizations/active` | Set the active organization (existing). *As built (S02):* forwards the phone's bearer session token, and refuses with 403 *"No perteneces a esta organización"* an organization the caller isn't a member of, before Better Auth runs (Better Auth clears the active organization before refusing) | session | .6 |
| `GET /api/v1/me/account-deletion-request` *(new, S04)* | The caller's pending request, or `null` | session | .11 |
| `POST /api/v1/me/account-deletion-request` *(new, S04)* | Record a deletion request and end the caller's sessions | session, guardians only | .11 |
| `DELETE /api/v1/me/account-deletion-request` *(new, S04)* | Cancel the caller's pending request (*Conservar mi cuenta*) | session | .11 |

Events / side effects: confirmation email through the existing Resend sender; an in-app notification to each platform admin about a new deletion request; an hourly job carries out due requests and emails the user.

## 7. UX
- Screens: splash, sign-in, school picker (only with more than one organization), web-only screen, account (name, email, version, sign out, delete account).
- The rest of the app is described in [MOB-003](MOB-003-family-mobile-experience.md).
- States: loading, offline (sign-in needs a connection), wrong credentials, session expired (back to sign-in, nothing else lost), no permission (web-only screen).
- All text is in Spanish.

## 8. Non-functional
- **Privacy:** students are minors (Ley 81 de 2019). Collect only what the app needs, and no advertising or tracking SDKs. Crash reporting, if any, must not include personal data.
- **Store requirements:** privacy labels (App Store) and Data safety form (Play), in-app account deletion, and demo accounts for reviewers (a guardian with children in two organizations).
- **Environments:** production `app.skooltrak.com`, staging `staging.skooltrak.com` and dev `dev.skooltrak.com`. Staging and dev don't exist yet (see prerequisites).
- **Performance (proposal):** the sign-in screen is usable within 3 seconds of launch on a mid-range Android phone.
- **Touch targets** (*added 2026-12-04*): every control the guardian taps (buttons, links, chips, tabs, alert actions) has a tap area of at least **44 × 44 points**, with at least 8 points between neighbouring targets. A control may look smaller as long as its tap area meets this.
- **Bundle size:** the app is a client-rendered Angular build with lazy-loaded routes, so updates stay small. *As built (S01):* 523 kB initial (111 kB transferred). The app imports `libs/ui` components one by one (`#/ui/<component>`) because the `#/ui` barrel pulls in the rich-text editor and doubles the bundle.

## 9. Out of scope
- Mobile experiences for admins, teachers, students and office staff (later phases, separate FRDs).
- White-label apps per school (decided against: a guardian can have children at several schools).
- Biometric unlock, password reset inside the app, sign-in with magic link, tablet layouts.
- Offline sign-in.

## 10. Open questions
- [x] One app for all schools. **Decided (2026-12-01).**
- [x] Minimum OS: iOS 16 and Android 8 (API 26). **Decided (2026-12-01).** Checked against Capacitor 8 (2026-12-02): it supports iOS 15+ and Android API 24+, so both minimums hold. Set in the native projects.
- [x] Hosts and bundle id. **Decided (2026-12-01):** `app.skooltrak.com`, `staging.skooltrak.com`, `dev.skooltrak.com`; `io.quadratics.skooltrak`.
- [x] Account deletion: who handles the request, within how many days, and what happens to a guardian's data when the school still holds records about the child (FR .11, BR .7)? **Decided (2026-12-03): automatically after 30 days, platform admins notified; the login and personal data are deleted and messages anonymized; the school's records stay; requesting signs out everywhere and signing in again offers to cancel (BR .7–.10).**
- [ ] Force update: what should an old install do when the API changes in a way it can't handle (block with an "update the app" screen)?
- [x] Branding: the school picker shows **schools**, and the app takes the chosen school's branding. **Decided (2026-12-02).**
- [ ] Per-environment bundle ids (`.staging`, `.dev`) so a staging build can sit next to production?
- [ ] Apple seller name (Quadratics or Skooltrak) and crash-reporting tool.
- [ ] A person can't hold two roles today (BR .4). Is that acceptable for guardians who are also staff?
- [ ] *Found in S01:* `GET /api/v1/auth/me` returns the user's `password` hash (`AuthService.getUser` includes every `User` column, and the `libs/auth` Prisma client has no default `omit`). The web app gets it too. Proposed: an IAM fix slice that selects the fields the clients need. It blocks shipping the app to stores.
- [ ] *Found in S01:* should cookie-only Better Auth sessions also authenticate API requests on the web? Today they don't (see BR .2 as built); S01 leaves that unchanged.

## 11. Slices
Prerequisite (platform work, not a slice): build the `staging` and `dev` environments (DNS, Caddy, Compose stacks, separate databases, deploy workflows), and add the Capacitor origins (`capacitor://localhost`, `https://localhost`) to `CORS_ORIGINS` and `TRUSTED_ORIGINS` on the dashboard API. Without the second part, sign-in on a phone fails with Better Auth's 403 `INVALID_ORIGIN`.

| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-001-S01](../slices/MOB-001-S01-sign-in-and-out.md) | Sign in and out on the phone (app shell, bearer sign-in, secure storage, web-only screen) | .1 .2 .3 .4 .5 .8 | In review |
| [MOB-001-S02](../slices/MOB-001-S02-choose-my-school.md) | Choose my school (organizations list, active organization, school branding) | .6 .7 | In review |
| [MOB-001-S03](../slices/MOB-001-S03-updates-without-the-store.md) | Updates without the store (Capgo channels, automatic rollback) | .9 .10 | In progress (live updates verified on iPhone; environments, CI and rollback drill to do) |
| [MOB-001-S04](../slices/MOB-001-S04-delete-my-account.md) | Delete my account (30 days, then automatic; keep it by signing in) | .11 · BR .7–.10 | Done |
| MOB-001-S05 | Store-ready build (TestFlight and Play internal testing, privacy labels, demo accounts) | .1 | Proposed |
| [MOB-001-S06](../slices/MOB-001-S06-feels-like-a-phone-app.md) | Feels like a phone app (fresh data on return, pull to refresh, Android back, scroll position, 44-point taps) | .12 .13 .14 .15 · §8 touch targets | Done |
| [MOB-001-S07](../slices/MOB-001-S07-swipe-back-on-ios.md) | Swipe back on iOS | .16 · BR .11 | Done |
| [MOB-001-S08](../slices/MOB-001-S08-screen-transitions.md) | Screens move like a phone app (slide in and out, tabs fade) | .17 · BR .12 | Done |
| [MOB-001-S09](../slices/MOB-001-S09-taps-answer.md) | Taps answer at once (pressed states) | .18 | Done |
| [MOB-001-S10](../slices/MOB-001-S10-screens-settle.md) | What changes on a screen settles in (lists, reloads, choices, badges) | .19 | Done |
| [MOB-001-S11](../slices/MOB-001-S11-conversations-move.md) | Conversations move smoothly (tab bar, sent messages) | .20 | Done |
| [MOB-001-S12](../slices/MOB-001-S12-haptics.md) | A light touch back (haptics; needs a store build) | .21 · BR .13 | Done |
| [MOB-001-S13](../slices/MOB-001-S13-rubber-band.md) | Pages stretch past their ends (rubber band; iOS needs a store build) | .22 | In review |
