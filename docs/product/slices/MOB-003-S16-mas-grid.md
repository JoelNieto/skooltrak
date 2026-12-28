# MOB-003-S16 — A floating bar, and Más as a grid

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.23 · FR-MOB-003.21 (amended) · FR-STO-001.23 (amended) |
| **Status** | In review |
| **Branch** | `claude/awesome-knuth-it5su7` |
| **Estimate** | 1–2 days |
| **Source** | Mockups of the floating bar, approved 2026-12-28 (*decided: the bar grows into the grid*) |

## User-visible outcome
"As a guardian, I see the whole screen behind the bar at the bottom, and Más opens a grid of my other screens right there, without leaving where I am."

## Acceptance criteria
```gherkin
@FR-MOB-003.23
Given Paula is on a main screen
Then the bar floats over the page, rounded and see-through, and the page scrolls behind it
And the last thing on the page can be scrolled clear of it

Given Paula taps "Más"
Then the same bar grows upwards into a grid: Tareas, Horario, Tienda, Notificaciones, Cambiar colegio, Mi cuenta
And the tabs stay at the bottom, only Más looks chosen, and the page behind is dimmed and doesn't scroll

Given the grid is open
When she taps Más, the dimmed page, a tile or a tab, presses Escape or uses Android's back
Then it closes (Android's back does nothing else)

@FR-MOB-003.21
Given Paula opens "Mi cuenta" from the grid
Then she sees her details, "Cerrar sesión" and "Eliminar mi cuenta", without the list of screens
```

## Decisions
- *Tienda* only with a store of a child's school (one tile per store); *Cambiar colegio* only with more than one school. With exactly four tiles the grid has two columns.
- A tile's screen slides in from the right however deep the screen under the grid is; *Mi cuenta* cross-fades, as a tab.
- A store opened from a notification or a link goes back to Inicio (it was Más).
- On iOS the bar sits closer to the edge (only the home indicator is there); elsewhere it stays above the whole safe area, so Android's three buttons are never covered.
- With *reduce transparency* on, or without `backdrop-filter`, the bar is almost opaque. With *reduce motion* on, the grid appears at once.

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile: `family/family-shell.ts` (the bar), `family/more-grid.ts`, `core/more-menu.ts`, back, swipe back and pull to refresh, `account/account.ts`.
- [ ] libs/ui: the `layout-grid` and `user-round` icons.
- [ ] Tests: mobile unit; e2e `mobile` (`more.spec.ts` and the specs that went through Más).

## Out of scope for this slice
- Pagos (FIN-001).
- The teacher and student apps.

## Done checklist
- [ ] Acceptance criteria pass (e2e `mobile`)
- [ ] Previewed on :4400 and checked on a phone before merge (glass in light and dark, iOS and Android bottom edge, a 320 px phone)
- [ ] FRD slice table + `capabilities.md` updated
