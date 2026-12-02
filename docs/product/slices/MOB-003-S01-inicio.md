# MOB-003-S01 — Inicio for guardians

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.1, .2, .3 · BR-MOB-003.1, .2, .6 · the bottom tabs of §7 (Inicio and Más so far) |
| **Status** | In review |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a guardian I open the app on *Todos los hijos* and see, in one list, everything that needs my attention for each child, with the child's name and school on every alert. I tap one child to see what the web parent home shows for them, and the app remembers my choice."

## Acceptance criteria
```gherkin
@FR-MOB-003.1
Given I am Paula, guardian of Ana and Beto at "Colegio E2E"
When I open Inicio
Then "Todos" is selected, each child's button shows its group, school and "2 alertas"
And "Requiere tu atención" lists all 4 alerts, danger first, each labelled "Ana E2E · Colegio E2E" or "Beto E2E · Colegio E2E"

@FR-MOB-003.1
Given one child's information fails to load
Then the other children's alerts still show, with "No se pudo cargar la información de {child}" and "Reintentar"

@FR-MOB-003.2
When I tap Ana
Then I see her alerts, the KPIs (Promedio 4.0 / 5.0, Asistencia, Entregas pendientes 2 · 1 vencida, Saldo 285),
  Próximas tareas y evaluaciones, Calificaciones recientes (published only), Estado de cuenta and Mensajes de docentes
And if Ana's school isn't the active one, it becomes active and the app takes its branding (FR-MOB-001.7)

@FR-MOB-003.3
Given I focused Ana
When I go to Más and back to Inicio, or open the app again
Then Ana is still selected (Todos if she is no longer linked)

@BR-MOB-003.1
Given I am Paula
When I ask for another family's child
Then the API answers 403, and my children list never includes that child

@BR-MOB-003.2
Given I am Marta, with Nico and Sofi in two organizations
Then Todos shows both children, each with their own school
```

## Layers touched
- [x] Prisma / Nest: none. Uses the existing `GET /v1/home/parent/children`, `…/child/:id` and `…/child/:id/account` (scoped to the caller's linked children, BR-HOM-001.9), as MOB-003 §6 proposes. "Todos" makes one request per child; the aggregate endpoint stays an open question.
- [x] `libs/shared/src/lib/parent-home.ts`: response types, Spanish labels (assignment types, work status, account status, grade bands) and KPI and date formatting. **The web parent home now uses them** (`apps/web-dashboard/src/app/parent-home.ts`), so both clients read the data the same way.
- [x] apps/mobile:
  - `family/family-shell.ts`: the guardian's frame, with the active school on top (moved from Inicio) and bottom tabs **Inicio** and **Más** (Mi cuenta). Routes `home` and `account` are its children, behind `familyGuard` and `activeSchoolGuard`.
  - `home/home.ts` (container: children, selection remembered per user, combined loading where one child failing doesn't hide the others, school switch on focus), `home/child-switcher.ts`, `home/attention-list.ts`, `home/child-detail.ts`.
  - Alert actions and teacher messages open the matching **web page** in the phone's browser until their in-app screens arrive (Mensajes in MOB-003-S02/S03, progress in S04, finances with FIN-001).
  - `package.json` `imports` gains `#/ui/*` and `#/ui/icons`, so the per-component `libs/ui` imports also resolve under Vitest.
- [x] Tests:
  - Vitest `home/home.spec.ts`: Todos combines and sorts with child + school labels, one child failing, focus → remembered + school switch + KPIs, remembered child, unlinked child → Todos.
  - Playwright `mobile/home.spec.ts`: Todos with 4 labelled alerts, Ana's full detail and the remembered choice across tabs, cross-family 403 and children list, two-organization guardian.
  - The web parent home e2e (`home/parent-home.spec.ts`, 11 tests) still passes after the shared-helper refactor.

## Out of scope for this slice
- Pull to refresh (MOB-003 §7) and offline reading (S06).
- In-app destinations for alerts and messages (later MOB-003 slices, MOB-004).
- An aggregate `attention?child=all` endpoint (open question).

## Done checklist
- [x] Acceptance criteria pass (unit + e2e)
- [x] Cross-family access refused (test): 403 for another family's child
- [x] FRD slice table + `capabilities.md` updated
