# MOB-001-S13 — Pages stretch past their ends (rubber band)

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.22 |
| **Status** | In review |
| **Branch** | `claude/awesome-knuth-it5su7` |
| **Estimate** | 0.5 day (plus a store build for iOS) |
| **Source** | Joel, 2026-12-30 |

## User-visible outcome
"As a guardian, when I scroll past the end of a page it stretches and springs back, like in every other app on my phone."

## Acceptance criteria
```gherkin
@FR-MOB-001.22
Given Paula is on a page longer than the screen
When she scrolls past its top or its bottom
Then the page stretches and springs back with the phone's own effect (rubber band on iOS, the system's overscroll effect on Android)
And what shows behind it is the page's background colour, in light and in dark

Given the Más grid is open
When she swipes on the grid or the dimmed page
Then the page behind doesn't move
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile (`styles.css`): the page no longer turns overscroll off; it stays off while the Más grid is open. Ships as a live update.
- [ ] iOS shell (`SceneDelegate.swift`, `AppViewController`): turns the web view's bounce back on (Capacitor turns it off) and paints the web view in the page's background colour. **It needs a new native build** (BR-MOB-001.6).
- [ ] Android: no native change; the WebView has the system's effect once the CSS allows it.
- [ ] Tests: e2e that the page doesn't turn overscroll off (and does behind the Más grid). The effect itself is checked on phones.

## Notes
- No animation in web code: moving the page with a transform would break the fixed message box, the floating bar and the pinned thread bar.
- An iOS install built before this slice keeps today's behaviour (no bounce), also after the live update.

## Out of scope for this slice
- Stretching inside sheets, dialogs and the Más grid's own scroll. A bounce on iOS for pages that fit the screen.

## Done checklist
- [ ] On a real iPhone (new build) and a real Android phone: both ends bounce
- [ ] The colour behind the page is right in light and in dark
- [ ] The floating bar and the pinned message box stay put
- [ ] Pull to refresh still works
- [ ] With the Más grid open nothing moves
- [ ] FRD slice table + `capabilities.md` updated
