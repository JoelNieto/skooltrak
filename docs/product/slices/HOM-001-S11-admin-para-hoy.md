# HOM-001-S11 — Admin redesign: "Para hoy", setup row, "La escuela en números"

| | |
|---|---|
| **FRD** | [HOM-001](../frd/HOM-001-persona-home-dashboards.md) |
| **Implements** | FR-HOM-001.31–.34, .36; BR-HOM-001.18–.20, .22 (and FR .1, .3, .5 for admins) |
| **Status** | In review |
| **Branch** | `feat/HOM-001-S11-para-hoy` |
| **Estimate** | ≤ 3 days |
| **Design** | [Home dashboards audit — Admin](https://claude.ai/artifact/8kHSCk1iyGNMkeihPZmT7L), boards *Proposal — La jornada* (desktop, states *Día normal / Todo al día / Configurando la escuela*) and *phone* |

## User-visible outcome
"As a school admin, the first thing I see is one list of what needs me today, most urgent first, each with what to do about it; the school's numbers sit beside it with a comparison."

## Acceptance criteria
```gherkin
Scenario: Para hoy ranks what needs the admin  @FR-HOM-001.31
  Given the school's period closes in 10 days, 2 classes have no attendance, 1 charge is overdue and 1 join request waits
  When the admin opens Inicio
  Then "Para hoy" lists, in this order: the period close with its courses meter, "2 clases sin asistencia", "1 cargo vencido", "1 solicitud de ingreso"
  And each row has a tag ("Desde HH:MM", "Hace N días") and one action that opens the page that resolves it
  And "1 plan sin escala de notas" appears under "Cuando tengas un momento"

Scenario: Nothing waits  @FR-HOM-001.32
  Given nothing needs the admin
  Then "Para hoy" shows "Todo al día" and the next period close with its date

Scenario: Setup not finished  @FR-HOM-001.33
  Given the school has no active students yet
  Then the first row is "Termina de configurar {school}" with "5 de 6 pasos" and "registrar estudiantes" named
  And no welcome banner is shown

Scenario: Numbers with a comparison  @FR-HOM-001.34
  Then "La escuela en números" shows active students, attendance today, collection this month and passing every course, each with its comparison line
  When the KPI request fails
  Then the section shows "Reintentar" and "Para hoy" still renders

Scenario: Header and removed cards  @FR-HOM-001.36
  Then the header has the greeting, date and period and "Buscar o ir a…", which opens ⌘K
  And "Nuevo canal", "Acciones rápidas", "Últimos estudiantes" and "Docentes recientes" are gone
```

## Layers touched
- [ ] Prisma migration: none.
- [ ] Nest (`apps/dashboard-backend/src/app/home/admin-home.*`): `attention` gains `setup { done, total, missing: string[] }` (BR .22), `missedAttendanceSince` (earliest start, HH:mm) and the next period close date for the calm state; same `VIEW_SCHOOL_DASHBOARD` guard and org/school checks. Unit tests incl. cross-tenant `schoolId` refused.
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular `apps/web-dashboard/src/app/home.ts`: page header with search entry (opens the command palette); "Para hoy" list (rows built from `attention`, ordered per BR .18, tags per BR .19), *"Cuando tengas un momento"*, calm state; "La escuela en números" (BR .20) with skeleton/error/retry; "Lo último en canales" (existing `app-recent-channel-posts`) beside it. Two-column layout `999 1 560px` / `1 1 340px`, stacking on phones (lists edge to edge below 640 px). Remove the welcome banner, quick actions and legacy cards from the admin home. `libs/ui` only: reuse `ui-meter`, `[uiSkeleton]`, `lib-empty-state`, `[uiButton]`; a row primitive for "Para hoy" goes in `libs/ui` if no list primitive fits.
- [ ] Tests: Nest unit; update `apps/web-dashboard-e2e/src/home/admin-home.spec.ts` (`@FR-HOM-001.24` tile assertions become `@FR-HOM-001.31`–`.34`, `.36`).

## Out of scope for this slice
- The timetable track (S12).
- Finance, broadcasts and store sections (S10), follow-up students (S09).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
