# MOB-001-S01 — Sign in and out on the phone

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.1 (app and native projects; store builds are S05), .2, .3, .4 (server session and stored token; cached data and push registration arrive with MOB-003/MOB-002), .5, .8 · BR-MOB-001.1, .2, .4, .5 |
| **Status** | In review |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 3 days |

## User-visible outcome
"As a guardian I open the Skooltrak app, sign in with my web email and password, and stay signed in until I sign out. As a teacher, admin, office staff or student I sign in and am told the app is for families for now, with a link to the web."

## Acceptance criteria
```gherkin
@FR-MOB-001.2 @FR-MOB-001.3
Given I am the guardian "Paula Acudiente" with a verified account
When I open the app, enter my web email and password and press "Iniciar sesión"
Then I land on the family home "Hola, Paula"
And the session token is stored only in Keychain/Keystore (in a browser build: memory), never in localStorage, sessionStorage or a cookie

@FR-MOB-001.3
Given I signed in earlier and closed the app
When I open it again
Then the splash checks my stored session and I land on the family home without signing in

@BR-MOB-001.2
Given I signed in on the phone
When the app calls the API with "Authorization: Bearer <session token>"
Then GET /api/v1/auth/me answers 200 with my account

@FR-MOB-001.4
Given I am signed in on the phone
When I open "Mi cuenta" and press "Cerrar sesión"
Then the session ends on the server (the same token now gets 401)
And the token is removed from the phone and I am on the sign-in screen

@FR-MOB-001.2
When I sign in with a wrong password
Then I see "Correo o contraseña incorrectos." and stay on sign-in

Given my stored session expired or was ended elsewhere
When the app checks it
Then I am back on sign-in with "Tu sesión expiró. Inicia sesión de nuevo."

Given a session is stored and the phone has no connection
When I open the app
Then I see "No pudimos conectar con Skooltrak…" with "Reintentar", and my session is kept

@FR-MOB-001.5
When I press "¿Olvidaste tu contraseña?"
Then the web page /forgot-password opens in the phone's browser

@FR-MOB-001.8
Given I am a TEACHER, ORG_ADMIN, STAFF or STUDENT
When I sign in
Then I see "Disponible en la web" with "Abrir Skooltrak en la web" and "Cerrar sesión", and the family screens stay closed

@FR-MOB-001.8
Given my account has no role yet or my onboarding isn't finished
When I sign in
Then I see "Termina de configurar tu cuenta en la web"
```

## Layers touched
- [x] Prisma migration: none.
- [x] Nest (`libs/auth`):
  - `better-auth.ts`: `bearer()` plugin. Sign-in returns the session token in the body and the `set-auth-token` header.
  - `auth.guard.ts`: a bearer token that isn't a JWT is resolved as a Better Auth session through `BEARER_SESSION_RESOLVER`. The organization comes from `session.activeOrganizationId`, falling back to `User.organizationId`; an unknown or ended session gets 401 `Invalid session`. The web JWT path is unchanged.
  - `bearer-session.resolver.ts`: calls `auth.api.getSession` with only the `Authorization` header. It is provided in `AuthModule`.
  - `.env.example`: Capacitor origins in `CORS_ORIGINS` / `TRUSTED_ORIGINS`.
- [x] OpenAPI: no change (no new or changed controller endpoints).
- [x] `apps/mobile` (new Nx app, tag `ctx:mob`): Angular 22, zoneless, client-rendered, lazy routes; Capacitor 8 with `@aparajita/capacitor-secure-storage`, `@capacitor/browser`, `@capacitor/app` and `@capacitor/keyboard`.
  - `core/token-store.ts`: Keychain/Keystore on a phone, memory elsewhere (BR .1).
  - `core/api.interceptor.ts`: per-environment API origin, bearer header, `credentials: 'omit'`; a 401 on a request that carried a token signs out locally.
  - `core/session.ts`: restore, sign-in, sign-out, expiry and unreachable states, Spanish error messages.
  - `core/mobile-access.ts`: `family` / `web-only` / `finish-setup` (FR .8, BR .4).
  - `core/guards.ts`, `app.routes.ts`, and the screens `sign-in`, `web-only`, `home` (placeholder for MOB-003) and `account`.
  - `environments/`: `local`, `e2e`, `dev`, `staging` and `production`, selected by build configuration (BR .5).
  - `capacitor.config.ts` (`io.quadratics.skooltrak`, "Skooltrak"). The native projects are in `android/` (minSdk 26, `allowBackup=false`) and `ios/` (deployment target 16.0).
  - `mobile:cap-sync` target. `libs/ui` components are imported one by one through the `#/ui/*` path; the barrel pulls in tiptap.
- [x] Tests:
  - Vitest (`apps/mobile`): `mobile-access.spec.ts` (every role and onboarding step), `session.spec.ts` (sign-in stores the token, restore, expiry, unreachable, every error message, sign-out online and offline, 401 mid-use), `api.interceptor.spec.ts` (bearer, no cookies, 401 only with a token). 27 tests.
  - Jest (`dashboard-backend` `auth-guards.spec.ts`): session token accepted with the session's organization, fallback organization, unknown/ended token → 401, resolver failure → 401, JWTs still take the JWT path.
  - Playwright `web-dashboard-e2e/src/mobile/sign-in.spec.ts` (new `mobile` project, Pixel 7, app served on :4400 against the e2e API with `http://localhost:4400` trusted): 8 tests tagged `@FR-MOB-001.2/.3/.4/.5/.8`, `@BR-MOB-001.2`.

## How to run it
```bash
bun nx serve mobile                                  # browser, against the local API on :3000
bun nx run mobile:cap-sync:production                # build + copy into the native projects
cd apps/mobile && bunx cap open ios                  # or: bunx cap open android
bun nx e2e web-dashboard-e2e -- --project=mobile     # e2e
```

## Out of scope for this slice
- School picker and branding (S02). The family home is a placeholder until MOB-003.
- Live updates (S03), account deletion (S04), store builds, icons, splash art and privacy forms (S05).
- Push registration removal on sign-out (MOB-002) and cached data removal (MOB-003): `Session.#forgetLocally` is where they hook in.

## Done checklist
- [x] Acceptance criteria pass (unit and e2e; the restore-after-relaunch path is covered by unit tests, since the browser build keeps the token in memory)
- [x] Wrong-role access refused (test): teacher, admin, staff and student stay on the web-only screen. An ended session's token gets 401.
- [ ] Verified on a physical iPhone and Android phone (needs Xcode / Android Studio; not possible in CI here)
- [x] FRD slice table + `capabilities.md` updated
