# HOM-001-S14 — Teacher redesign: "Para hoy", "Tus grupos en números", cleanup

| | |
|---|---|
| **FRD** | [HOM-001](../frd/HOM-001-persona-home-dashboards.md) |
| **Implements** | FR-HOM-001.39, .40, .41, .42; BR-HOM-001.23, .24 |
| **Status** | Ready |
| **Branch** | `feat/HOM-001-S14-teacher-para-hoy` |
| **Estimate** | ≤ 3 days |
| **Design** | [Home dashboards audit](https://claude.ai/artifact/8kHSCk1iyGNMkeihPZmT7L), *Proposal — Tu día* below the card |

## User-visible outcome
"As a teacher, everything waiting for me is in one ranked list, my groups' numbers sit beside it, and nothing is shown twice."

## Acceptance criteria
```gherkin
Scenario: Para hoy ranks the teacher's work  @FR-HOM-001.39
  Given a class started without attendance, the period closes in 10 days with one course missing grades, 1 submission waits and 1 family message is unanswered
  When the teacher opens Inicio
  Then "Para hoy" lists, in this order: "Tomar asistencia de {course}" with "Desde HH:MM", the period close with its meter, "Revisar 1 entrega", "Responder 1 mensaje de acudientes"
  And each row has one action that opens the page that resolves it

Scenario: Nothing waits  @FR-HOM-001.39
  Then "Para hoy" shows "Todo al día"

Scenario: Numbers  @FR-HOM-001.40
  Then "Tus grupos en números" shows attendance this week with the lowest group, the average with students below the pass mark, and on-time submissions this week
  When that request fails
  Then the section shows "Reintentar" and "Para hoy" still renders

Scenario: Attention beside the list  @FR-HOM-001.41
  Then "Necesitan atención" sits beside "Para hoy" with reasons as pills

Scenario: Nothing repeated  @FR-HOM-001.42
  Then the figure cards, the period banner, "Pendientes", "Mensajes de acudientes", "Notas bajo la nota mínima en tu grupo", the distribution placeholder and "Lo último en canales" are gone
  And "Esta semana" is below "Para hoy"
```

## Layers touched
- [ ] Prisma migration: none.
- [ ] Nest (`home/teacher-home.*`): `summary` gains what the rows need that it lacks (missed classes with start times, oldest unanswered message time and senders if not already in `attention`); `week` gains `onTime { onTime, expected } | null` (BR .24). Unit tests incl. cross-tenant refusal.
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular `teacher-home.ts`: "Para hoy" with `uiAttentionRow` (BR .23), numbers as a definition list like the admin's, "Necesitan atención" in the aside, "Esta semana" restyled with hairline rows; remove the listed sections and their resources.
- [ ] Tests: unit; update `teacher-home.spec.ts`, `teacher-pending.spec.ts`, `teacher-attention.spec.ts` and any spec asserting removed sections.

## Out of scope for this slice
- Habit and quiz rows (Q11, Q12).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
