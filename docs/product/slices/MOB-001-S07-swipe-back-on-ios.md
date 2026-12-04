# MOB-001-S07 — Swipe back on iOS

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.16 · BR-MOB-001.11 |
| **Status** | Proposed |
| **Branch** | `feat/MOB-001-S07-swipe-back` |
| **Estimate** | 1 day |
| **Source** | Motion audit of the family app, 2026-12-04 (item 3). Confirmed on an iPhone: there is no swipe back today. |

## User-visible outcome
"As a guardian on an iPhone, I swipe from the left edge to go back, like in every other app, and the previous screen follows my finger."

## Acceptance criteria
```gherkin
@FR-MOB-001.16
Given Paula opened an assignment from Tareas, on an iPhone
When she swipes from the left edge of the screen
Then Tareas follows her finger in, and shows at the same scroll position when she lets go (FR .15)
When she starts the swipe and moves her finger back before letting go
Then the assignment stays

Given Paula opened a conversation from Mensajes
When she swipes back
Then Mensajes shows, with the tab bar

@BR-MOB-001.11
Given Paula is on Inicio, or on the main screen of Cursos, Mensajes or Más
When she swipes from the left edge
Then nothing happens (a tab's main screen has nothing to go back to, as in other iOS apps)

Given Paula just signed in, or chose her school
When she swipes back on Inicio
Then she doesn't return to the sign-in screen or the school picker
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] iOS shell (`apps/mobile/ios/App/App`): a `CAPBridgeViewController` subclass that turns on WebKit's own back-swipe (`webView.allowsBackForwardNavigationGestures`), used by `SceneDelegate.swift` and `Main.storyboard`. WebKit's gesture already works over the router's history entries and animates a snapshot of the previous screen.
- [ ] Turning it on per screen (BR .11): a small local Capacitor plugin (`setSwipeBack(enabled)`), called on each navigation with the same decision as Android's back button (`core/back-button.ts`, `backAction()`): on where `backAction()` goes back in history, off where it goes to Inicio or sends the app to the background.
- [ ] `core/back-button.ts`: correct the comment "iOS keeps its edge swipe".
- [ ] Tests: mobile unit for the per-route decision (shared with the Android rules). The gesture itself is checked on an iPhone and recorded in the PR (Playwright can't drive it).

## Notes
- Alternative considered: a swipe built in web code (touch from the left edge, then `history.back()`). Rejected: it can't show the previous screen under the finger the way WebKit's gesture does, and it fights WebKit's own edge handling.
- S08 (screen transitions) must not animate a second time after this gesture (BR .12).

## Out of scope for this slice
- Screen transitions (S08). Swipe down to close sheets (the app has none).

## Done checklist
- [ ] Acceptance criteria pass on an iPhone (recorded in the PR)
- [ ] Android's back button still behaves as in FR .14 (existing tests stay green)
- [ ] Previewed on :4400 and checked on an iPhone before merge
- [ ] FRD slice table + `capabilities.md` updated
