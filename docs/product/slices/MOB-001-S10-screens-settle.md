# MOB-001-S10 — What changes on a screen settles in

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.19 |
| **Status** | In progress |
| **Branch** | `feat/MOB-001-S10-settle` |
| **Estimate** | 1 day |
| **Source** | Motion audit of the family app, 2026-12-04 (items 4, 5 and 7) |

## User-visible outcome
"As a guardian, the screen doesn't flicker: lists fade in when they arrive, a reload dims what's there instead of blanking it, a choice I make eases into place, and a new count on a badge catches my eye."

## Acceptance criteria
```gherkin
@FR-MOB-001.19
Given Paula opens Mensajes for the first time
When the conversations replace the loading placeholder
Then they fade in (about 180 ms), instead of appearing in one frame
And the same on Inicio, Cursos, a course, Tareas, Horario and Notificaciones

Given Paula pulls Tareas down to refresh (FR .13)
Then the list stays on screen, dimmed, until the new one arrives
And the new list replaces it without a fade

Given Paula chooses another day, period, filter or child
Then the chosen one's fill and border ease in (about 150 ms) and the previous one's ease out

Given the Mensajes tab shows 2 unread and a new message arrives
Then the count changes to 3 with a short pop
And the bell and the Notificaciones row in Más do the same
But when a screen first shows a count, it doesn't pop

Given Paula's phone is set to reduce motion
Then lists appear and choices change at once, nothing pops, and a reload still dims the list
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile (`styles.css`): a shared class for a screen's loaded content (e.g. `.loaded`, the web tables' `ui-rows-in` fade, kept in step with `--ui-ease`), and a `[aria-busy='true']` dim while `refreshable(...)` reloads (`core/screen-refresh.ts` exposes whether a reload is running; screens set `aria-busy` on their list).
- [ ] Choices: `transition` on `background-color`, `color` and `border-color` for the day strip (`family/day-strip.ts`), the child switcher (`home/child-switcher.ts`), Cursos' period chips and Tareas' filters (`uiChip`: in `libs/ui` only if the web app's look doesn't change).
- [ ] Badges (`family/family-shell.ts`, `family/home-bar.ts`, `account/account.ts`): a small shared directive that adds a one-off `pop` class when the bound number goes up after the first render.
- [ ] Reduced motion: the theme's global rule already shortens animations and transitions to nothing; check the dim on reload isn't an animation.
- [ ] Tests: mobile unit for the badge directive (no pop on first value, pop on increase, none on decrease); e2e that a reloading list has `aria-busy` and keeps its rows. Feel checked on a phone.

## As built
- **Fade in:** one rule in `styles.css` (`settle-in`, 180 ms): the blocks of a screen (children of `.page`, `.screen`, `.body`, sections and tab panels, not placeholders) and every list row fade in when they are added. A reload keeps them, so they don't fade again; new rows (a choice of child, a new message) do.
- **Dim on reload:** the whole screen dims (the frame's `main.content`, `aria-busy`), not only the list: `ScreenRefresh.refreshing` is on while a pull to refresh or a return from the background reloads.
- **Choices:** transitions on the day strip, the child switcher and `uiChip` (in the app's `styles.css`, so the web app is unchanged).
- **Badges:** `family/badge-pop.ts`: `BadgePulse` watches the Mensajes total and the notifications count (started by the frame) and records a rise, ignoring the first count loaded; `[mobBadgePop]` on the tab badge, the bell and Más' Notificaciones row pops once, also when the badge appears because of the rise.
- Not covered: going back to Cursos (or any screen) loads it again from scratch, so it shows its placeholder and then fades in; keeping a screen's last data across visits is a separate change.

## Out of scope for this slice
- Screen transitions (S08), conversations (S11), haptics (S12).
- Animated numbers (counting up).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 and checked on a phone before merge
- [ ] FRD slice table + `capabilities.md` updated
