# MOB-003-S10 — Inicio says each thing once

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.17 · FR-MOB-003.2 (amended) |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S10-inicio-una-vez` |
| **Estimate** | 1 day |
| **Source** | UI audit of the family app, 2026-12-04 (items 7) |

## User-visible outcome
As Paula, when I look at one child on Inicio, each thing (an overdue assignment, the next payment) appears once, and the summary numbers read before their labels.

## Acceptance criteria
```gherkin
Scenario: overdue work is said once
  Given Ana has an overdue assignment and Inicio shows "Tarea vencida" in "Requiere tu atención"
  When Paula looks at Ana on Inicio
  Then "Próximas tareas y evaluaciones" doesn't list that overdue assignment
  And it still lists Ana's pending, handed-in and in-class work

Scenario: no overdue alert, nothing hidden
  Given Ana has no overdue work
  Then "Próximas tareas y evaluaciones" lists everything it lists today

Scenario: the balance is said once
  Given Paula can see finances (VIEW_FINANCIALS) and Ana has a charge due
  When Paula looks at Ana on Inicio
  Then there is no "Saldo" tile
  And "Estado de cuenta" shows the next charge, as today

Scenario: summary tiles lead with the value
  When Paula looks at Ana on Inicio
  Then each tile's label is in sentence case ("Promedio del periodo", not "PROMEDIO DEL PERIODO")
  And the value is the largest text on the tile
  And Asistencia without any records reads "Sin registros" instead of "—"
```

## Layers touched
- [ ] Angular UI (`apps/mobile/src/app/home/child-detail.ts`): filter overdue items out of the upcoming list when an `OVERDUE_WORK` alert is present; drop the *Saldo* tile; tile styling for the mobile view only.
- [x] `lib-stat-card` stays as is (nine web screens use it): Inicio gets its own value-first tiles in `child-detail.ts`.
- [ ] Tests: `child-detail` unit (filter, no Saldo tile, *Sin registros*); e2e `mobile/home.spec.ts` tagged `@FR-MOB-003.17`.

## Out of scope for this slice
- The web parent home (HOM-001) keeps its layout.
- *Todos los hijos* (the alerts already appear there once per child).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Wrong-child / wrong-role access still refused (existing tests stay green)
- [ ] Tap targets: `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 (and checked on a phone) before merge
- [ ] FRD slice table + `capabilities.md` updated
