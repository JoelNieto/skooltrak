# DSG-001-S04 — Choose a child by avatar

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.7 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S04-avatar-switcher` |
| **Estimate** | 1–2 days |
| **Source** | Design review, 2026-12-05 (references: Apple Family Sharing, Instagram's story row). *Decided 2026-12-05: initials only for now; student photos later.* |

## User-visible outcome
"I switch between my children by tapping their faces in a row at the top. The one I'm looking at has a ring, and a dot tells me who has something that needs me."

## Today (code)
`apps/mobile/src/app/home/child-switcher.ts` (`mob-child-switcher`) shows a row of large outlined cards: "Todos · 2 hijos", then one per child with name, an "N alertas" badge and "group · school". With two children, the row is already wider than the screen, so a card is cut off mid-word. It is used on Inicio (`home/home.ts`), Cursos (`courses/courses.ts`), Tareas (`assignments/tareas.ts`), Horario (`schedule/schedule.ts`) and Nuevo mensaje (`messages/new-message.ts`). Cursos, Tareas and Horario hide "Todos" and the alerts (`showAll`, `showAlerts`).

## What changes
- **Avatars instead of cards.** Each child is a 48 pt `ChildAvatar` (S03) above their first name, which is one line, ellipsis, about 4.5 rem wide. The colour comes from the child's order in the family, the same as on Inicio's alerts.
- **Todos** (Inicio only) is a 48 pt circle in a neutral tint with the `users` icon, labelled "Todos".
- **The chosen child** gets a 2 pt ring in the action colour, offset by 2 pt from the avatar, and the name turns bold. The others stay full colour.
- **The alert dot** (`showAlerts`): a 12 pt dot in the danger colour, ringed with the page background, on the avatar's top-right. It has no number. The count is in the button's accessible name and on Inicio's attention heading.
- **Fits the screen.** Up to four children plus Todos fit in 375 pt without scrolling. More than that scroll sideways with whole items only, and none is cut in half at the start.
- **The chosen child's detail** ("7°A E2E · Colegio E2E") moves to one muted line under the row. It shows only when a single child is chosen, and the school appears only when the family's children are in more than one school (the same rule as S03).
- **Accessibility does not change for tests or VoiceOver.** The group is still "Elegir hijo". Each button's accessible name is the child's full name, plus "2 alertas" when there are alerts. `aria-pressed` marks the chosen one, and haptics on change stay (MOB-001 S12).
- **The same component on all five screens.** Cursos, Tareas and Horario show the children without Todos and without dots, as today.

## Acceptance criteria
```gherkin
Scenario: Children are avatars, the chosen one has a ring @FR-DSG-001.7
  Given Paula is on Inicio with Ana and Beto
  Then the switcher shows "Todos", "Ana" and "Beto" as round avatars with names, all fully on screen
  And "Todos" has the ring
  When she taps Ana
  Then Ana has the ring, and "7°A E2E" shows under the row

Scenario: A child with alerts has a dot @FR-DSG-001.7
  Given Ana has 2 alerts
  Then Ana's avatar has a dot, and her button's accessible name is "Ana E2E, 2 alertas"

Scenario: Other screens use the same switcher without Todos or dots @FR-DSG-001.7
  Given Paula opens Cursos
  Then the switcher shows Ana and Beto as avatars, with no "Todos" and no dots

Scenario: The colours match Inicio's alerts @FR-DSG-001.7
  Then each child's avatar in the switcher has the same colour as their avatar on Inicio's alerts
```

## Layers touched
- [ ] Nest, OpenAPI: none.
- [ ] `apps/mobile`: `home/child-switcher.ts`, which reuses `family/child-avatar.ts`. The callers stay as they are unless the detail line needs a new input.
- [ ] Tests:
  - mobile unit tests for the ring, dot, accessible names and the detail line;
  - existing e2e that pick a child by `getByRole('button', { name: /Ana E2E/ })` keep working;
  - new e2e tagged `@FR-DSG-001.7`: avatars fully in view at 375 pt width, the ring follows the choice, the dot and accessible name, and Cursos without Todos or dots.

## Out of scope for this slice
- Student photos (later; the family API has none).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots of Inicio and Cursos, light and dark, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
