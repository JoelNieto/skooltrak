# MOB-001-S03 — Updates without the store

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.9, .10 · BR-MOB-001.6 (partially: one `production` channel so far) |
| **Status** | In progress: live updates set up and verified on an iPhone; per-environment channels, minimum native version and CI upload still to do |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 2 days |

## User-visible outcome
"As a guardian, the app picks up web changes on its own: it downloads them in the background and uses them the next time I open it, without a store update. A broken update never strands me: the app goes back to the last working version."

## What was done (Capgo's guided Live Updates onboarding, 2026-12-02)
- Capgo app **`io.quadratics.skooltrak`** ("Skooltrak") registered in the "Quadratic Solution" organization, with a **`production`** channel (iOS and Android). Bundle encryption skipped: the bundle holds no secrets, and the API authorizes every call.
- `@capgo/capacitor-updater` added (root `package.json` and `apps/mobile/package.json`), configured in `apps/mobile/capacitor.config.ts` (`CapacitorUpdater`, `autoUpdate: 'atBackground'`) and synced into the iOS project.
- `CapacitorUpdater.notifyAppReady()` runs right after Angular bootstraps (`apps/mobile/src/main.ts`), so a bundle that never starts is rolled back (FR .10). The onboarding first wrote it into the repo-root `index.ts` (the API-client barrel); moved by hand.
- `apps/mobile/package.json` (new): marks `apps/mobile` as the Capacitor project root in the monorepo, so Capgo finds `ios/` and `android/`. Dependencies are still installed from the root; keep the versions in sync. Its `build` script runs `nx run mobile:build:production`.
- Verified end to end: a test bundle (`0.0.1`, sign-in heading "Inicia sesión (Capgo test)") uploaded to `production` reached the iPhone over the air and was applied (FR .9). The test change was reverted in the repo; the device keeps that bundle until the next upload.
- Cloud environment `skooltrak`: `api.capgo.app` and `files.capgo.app` allowed (the CLI and uploads); Node needs `NODE_USE_ENV_PROXY=1` behind the session proxy.

- Mi cuenta → *Versión* shows the live update a phone runs next to the store version (`1.0 (1) · actualización 1.0.86`), from `CapacitorUpdater.current()`; nothing extra while the built-in web layer runs (`core/app-version.ts`). For support and for checking an update arrived.

## Still to do in this slice
- [ ] Upload a clean bundle (`0.0.2` or higher) to `production`, so test devices leave the test heading. *The first CI upload does it; run Deploy by hand if no mobile change merges soon.*
- [ ] Channels per environment (`dev`, `staging`) and per-environment bundle ids (open question in MOB-001 §10).
- [ ] Each bundle declares the minimum native version it needs (BR .6).
- [x] The channel's `disable_auto_update` (`major`) against the versioning plan: kept. The store app's built-in version (`CapacitorUpdater.version`) was `0.0.0`, so the channel withheld the first CI bundles (`1.0.86`, `1.0.87`) as another major version; it is now `1.0.0`, equal to the store version, and the CI upload fails if they drift. Phones built before need one reinstall.
- [x] CI: `deploy.yml` job *Mobile live update* uploads to the `production` channel after each roll-out in which `mobile` changed (bundle `<native MAJOR.MINOR>.<run number>`, `--fail-on-incompatible`). Needs the `CAPGO_TOKEN` secret in the `production` environment. *Changed from the plan:* there is no staging server yet (`staging.skooltrak.com` isn't deployed), so there is no `staging` channel to promote from; add one with the staging environment.
- [ ] Rollback drill: ship a deliberately broken bundle and confirm the automatic rollback (FR .10).
- [ ] Android device check.

## Out of scope for this slice
- Capgo Builder (cloud native builds and store publishing): available, not started.
