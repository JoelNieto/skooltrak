# MOB-001-S12 — A light touch back (haptics)

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.21 · BR-MOB-001.13 |
| **Status** | Proposed |
| **Branch** | `feat/MOB-001-S12-haptics` |
| **Estimate** | 1 day (plus a store build) |
| **Source** | Motion audit of the family app, 2026-12-04 (item 8) |

## User-visible outcome
"As a guardian, the phone gives a light tap when something I did took effect: a refresh started, a message went, a reading was confirmed."

## Acceptance criteria
```gherkin
@FR-MOB-001.21
Given Paula pulls a list down far enough to refresh
Then the phone gives one light tap as the spinner starts (not while she is still pulling)

Given Paula sends a message or a reply
When it is sent
Then the phone gives a light success tap
When it fails
Then it gives an error tap, with the message the app shows today

Given Paula confirms reading a post
When the confirmation is saved
Then the phone gives a light success tap

Given Paula chooses another child, day or period
Then the phone gives a selection tick

@BR-MOB-001.13
Given Paula turned off system haptics (iOS) or touch feedback (Android)
Then the phone gives no taps

Given the installed app was built before this slice (the update came through a live update)
Then nothing happens and nothing fails

Given the app runs in a browser
Then nothing happens
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] Dependency: `@capacitor/haptics` (official Capacitor plugin) in `apps/mobile/package.json`, then `cap sync`. **It needs a new store build**: a live update (MOB-001-S03) can't add a native plugin, so older installs must skip it (BR .13: `Capacitor.isPluginAvailable('Haptics')`).
- [ ] apps/mobile (`core/haptics.ts`): one small service with `light()`, `success()`, `error()`, `selection()`, a no-op off a phone or without the plugin; nothing else calls the plugin.
- [ ] Callers: `family/pull-to-refresh.ts` (when the refresh starts), `messages/composer.ts`' senders (`direct-view.ts`, `channel-feed.ts`, `new-message.ts`) on success or failure, the confirm-reading action, `home/child-switcher.ts`, `family/day-strip.ts`, Cursos' period chips.
- [ ] Android: check that the plugin honours the system's touch-feedback setting; if it doesn't, read it before vibrating or limit haptics to iOS (decide in the slice, recorded in the PR).
- [ ] Privacy (§8): the plugin sends nothing; no store label changes.
- [ ] Tests: mobile unit for the service (no-op without the plugin; each kind calls the matching plugin method) and that the callers call it once at the right moment. Feel checked on an iPhone and an Android phone, from a store-type build.

## Out of scope for this slice
- Haptics for every tap (only the moments above).
- A setting inside the app to turn haptics off (the system setting is enough).

## Done checklist
- [ ] Acceptance criteria pass on an iPhone and an Android phone
- [ ] An older install updated by live update keeps working (BR .13)
- [ ] Previewed on :4400 and checked on a phone before merge
- [ ] FRD slice table + `capabilities.md` updated
