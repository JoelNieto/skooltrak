# MOB-001-S08 — Screens move like a phone app

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.17 · BR-MOB-001.12 |
| **Status** | In progress |
| **Branch** | `feat/MOB-001-S08-screen-transitions` |
| **Estimate** | 2 days |
| **Source** | Motion audit of the family app, 2026-12-04 (item 1) |

## User-visible outcome
"As a guardian, when I open a course, an assignment or a conversation the new screen slides in, and going back slides it away, so I always know where I am. Switching tabs is a quick fade, not a jump."

## Acceptance criteria
```gherkin
@FR-MOB-001.17
Given Paula is on Cursos
When she opens a course
Then the course slides in from the right over Cursos, which moves slightly left
When she goes back (button, Android back or the app's own back arrow)
Then the course slides out to the right and Cursos returns
And the tab bar stays still throughout

Given Paula is on Inicio
When she taps the Mensajes tab
Then Mensajes cross-fades in, without sliding

Given Paula's phone is set to reduce motion
When she opens a screen or switches tabs
Then the screen changes at once, without movement

Given a phone whose web view doesn't support view transitions (iOS before 18)
Then screens change at once, as today

@BR-MOB-001.12
Given Paula swipes back on an iPhone (S07)
Then the screen she returns to isn't animated a second time
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile (`app.config.ts`): the router's `withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated })`. The callback picks the kind of move from the navigation:
  - **forward**: into a deeper screen (course, assignment, conversation, channel, new message, Tareas, Horario, Notificaciones, deletion pages);
  - **back**: a history back (`popstate`), or the in-app back arrows;
  - **tab**: between the tabs' main screens (Inicio, Cursos, Mensajes, Más);
  - **none**: the first screen, sign-in, the school picker, a query-parameter change on the same screen (choosing a child, a week, a day), and `popstate` with `hasUAVisualTransition` (BR .12).
  It sets the kind on `document.documentElement` (e.g. `data-nav="forward"`) for the CSS, and calls `skipTransition()` for **none**.
- [ ] apps/mobile (`styles.css`): `::view-transition-old/new(root)` keyframes per kind (forward/back about 280 ms with `--ui-ease`, tab a 150 ms fade). The tab bar and the top bar get their own `view-transition-name` so they stay still. A `prefers-reduced-motion: reduce` rule turns the animations off: the theme's global rule (`theme.css`) doesn't reach the `::view-transition-*` pseudo-elements.
- [ ] Check with the other motion: pull to refresh (S06), scroll memory (FR .15: the position is restored after the new screen's data renders, so the slide must not show a jump), the offline banner and the composer pinned above the keyboard.
- [ ] Tests: mobile unit for the kind chosen per navigation; e2e that opening a course and going back sets `data-nav` to forward then back, that tab switches are `tab`, and that with `reducedMotion: 'reduce'` no transition runs. Feel checked on an iPhone and an Android phone.

## Out of scope for this slice
- Motion inside a screen (lists fading in, selections, badges, a sent message): audit items 4–7, later.
- Shared-element transitions (e.g. a course's avatar flying into its header).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] `phone-feel.spec.ts` stays green (scroll memory, pull to refresh, tap targets)
- [ ] Previewed on :4400 and checked on a phone (iOS 18+ and Android) before merge
- [ ] FRD slice table + `capabilities.md` updated
