# MOB-001-S06 — Feels like a phone app

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.12, .13, .14, .15 · §8 touch targets |
| **Status** | Done |
| **Branch** | `feat/MOB-001-S06-phone-feel` |
| **Estimate** | 3 days |
| **Source** | Mobile design audit, 2026-12-04 (items 1–4) |

## User-visible outcome
"As a guardian, when I come back to the app I see today's messages and alerts without leaving the screen, I can pull down to refresh, Android's back button behaves like in my other apps, going back keeps my place, and I don't miss buttons with my thumb."

## Acceptance criteria
```gherkin
@FR-MOB-001.12
Given Paula has Inicio open and sends the app to the background
When she comes back after 1 minute or more
Then Inicio reloads its data while still showing what it showed, without a loading placeholder
And a new alert that arrived meanwhile appears
When she leaves for less than 1 minute and comes back
Then nothing is reloaded

Given Paula has no connection when she comes back
Then the screen keeps what it shows, with the offline banner (MOB-003 FR .11)

@FR-MOB-001.13
Given Paula is on Mensajes, scrolled to the top
When she pulls the list down and releases
Then a spinner shows and the list reloads, then the spinner goes
And the same works on Inicio, Cursos, a course, an assignment, Tareas, Horario, a conversation, a channel and Notificaciones
Given she is offline
When she pulls down
Then the pull ends at once and the offline banner stays

@FR-MOB-001.14
Given Paula opened an assignment from Tareas, on Android
When she presses back
Then Tareas shows again
When she is on the main screen of Mensajes and presses back
Then Inicio shows
When she presses back on Inicio
Then the app goes to the background, and reopening it shows Inicio as she left it

@FR-MOB-001.15
Given Paula scrolled halfway down a course's Tareas and opened an assignment
When she goes back
Then the course shows at the same scroll position
When she opens another assignment
Then its page starts at the top

@NFR-touch-targets
Given any screen of the family app
Then every button, link, chip, tab and alert action has a tap area of at least 44 × 44 points
```

## Layers touched
- [x] Prisma, Nest, OpenAPI: none.
- [x] apps/mobile, app-wide (`core/`): *as built:* `ScreenRefresh` + `refreshable(...)` (each screen registers its resources; the frame registers the unread total and the bell), `ReturnRefresh`, `BackButton` + `backAction()`, `ScrollMemory`, and `family/pull-to-refresh.ts` mounted once in the frame (so every screen in it gets the pull). Inicio's alerts show their placeholder only on the first load, not on a reload.
  - **Return from background** (`@capacitor/app` `appStateChange`, already installed; `visibilitychange` in the browser): a small service exposing a "refresh" signal that fires when the app was away ≥ 60 s. Screens reload their `rxResource`s on it while keeping the current value on screen (no skeleton for a reload).
  - **Pull to refresh**: one shared directive or wrapper in plain web code (touch events at scroll top; no native plugin), used by every screen in FR .13, that reloads the screen's resources and resolves when they settle. Respects `prefers-reduced-motion`.
  - **Android back** (`App.addListener('backButton')`): history back inside a stack; on a tab's main screen (Cursos, Mensajes, Más) go to Inicio; on Inicio, sign-in and the first school picker `App.minimizeApp()`. iOS is unchanged (edge swipe). *Corrected 2026-12-04: iOS had no edge swipe; S07 adds it.*
  - **Scroll position**: the router's `withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })`; check that the shell's layout scrolls the document so restoration applies.
- [x] apps/mobile, touch targets: *as built:* no `libs/ui` change. The app's `styles.css` gives every `.btn` (DaisyUI's default is 40 px, `btn-sm` 32 px) and controls marked `.tap` an invisible tap layer of at least 44 × 44 centred on them, and chips a 44 px height (their rows scroll sideways, which would clip a layer). Marked `.tap`: Inicio's alert actions, Mensajes' segments, chips and *Escribir*, the course tabs and *Calendario*.
  - Inicio's alert actions (`home/attention-list.ts`, ~28 px today).
  - `uiButton size="sm"` (32 px, 24 uses including every *Reintentar* and the assignment's *Escribir*).
  - Mensajes' segment buttons and chips (36 px), `uiChip` (40 px), the Cursos header's *Tareas* link (40 px).
  - Fix by tap area (padding or an invisible hit layer), not by changing the look. A `libs/ui` change must not change the web app's look.
- [x] Tests (checked on an Android phone and an iPhone, 2026-12-05): mobile unit (away-time threshold, back-button decisions per route, the pull directive); Playwright e2e for pull to refresh, scroll restoration and minimum tap sizes (a check that measures every interactive element on the main screens). Back button and app resume are checked on a device (Android phone and iPhone) and recorded in the PR.

## Out of scope for this slice
- Haptics (would need a new native plugin, `@capacitor/haptics`).
- iOS Dynamic Type and Android font scaling (audit item 5): a separate slice.
- Encrypting the offline cache (audit item 6).
- Live updates while the screen is open (push or sockets): MOB-002.

## Done checklist
- [x] Acceptance criteria pass
- [x] Checked on an Android phone and an iPhone (back button, return from background, pull to refresh)
- [x] The web app's look is unchanged by any `libs/ui` change (none made)
- [x] FRD slice table + `capabilities.md` updated
