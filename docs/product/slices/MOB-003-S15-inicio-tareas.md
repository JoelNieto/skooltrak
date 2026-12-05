# MOB-003-S15 — Inicio puts the week's work up front

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.22 (revises FR-MOB-003.17's overdue rule) |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S15-inicio-tareas` |
| **Estimate** | 1–2 days |
| **Source** | Inicio redesign, 2026-12-04 (*decided: attention first, then Tareas; overdue plus this week*) |

## User-visible outcome
"As a guardian, Inicio tells me what needs me (alerts) and, right below, what my children have to hand in: overdue, today, tomorrow and the rest of this week, and I can open any of it."

## Acceptance criteria
```gherkin
@FR-MOB-003.22
Given Paula opens Inicio on "Todos"
Then "Requiere tu atención" comes first, with how many things there are, each alert marked by its tone (danger first)
And below it a "Tareas" section lists every child's pending work under "Vencidas", "Hoy", "Mañana" and "Esta semana"
And each row says the child (when she has more than one), the course, the kind of work and when it is due
And tapping a row opens that assignment
And "Ver todas" opens Tareas

Given Paula focuses one child
Then the same "Tareas" section comes right after that child's alerts, before the summary tiles, without the child's name on each row

Given an assignment was handed in, graded or exempted, or is due after this week
Then it is not in Inicio's list (Tareas has it)

Given nothing is pending this week
Then the section says so and still offers "Ver todas"
```

## Decisions
- Overdue work appears both as the alert ("2 tareas vencidas", which opens Tareas) and, item by item, under *Vencidas*. This replaces FR .17's rule that left overdue items out of the list when the alert was there (*decided 2026-12-04 with the chosen layout*).
- "This week" ends on Sunday of the current week; *Mañana* always shows tomorrow's work, even on a Sunday. Days are the phone's.
- No API change: Inicio already loads each child's work from 7 days back to 14 ahead (`WORK_WINDOW`).

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile: `home/work-agenda.ts` (grouping + the section), `home/home.ts` (Todos), `home/child-detail.ts` (replaces *Próximas tareas y evaluaciones*), `home/attention-list.ts` (count, tone marks).
- [ ] Tests: unit for the grouping (statuses, days, the week's end, order); e2e on Inicio (Todos rows with the child, one child without, a row opens the assignment, *Ver todas*).

## Out of scope for this slice
- The web parent home (unchanged).
- Marking work done from Inicio.

## Done checklist
- [ ] Acceptance criteria pass (e2e `mobile`)
- [ ] Previewed on :4400 and checked on a phone before merge
- [ ] FRD slice table + `capabilities.md` updated
