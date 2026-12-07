# HOM-001-S12 — Admin redesign: "La jornada de hoy"

| | |
|---|---|
| **FRD** | [HOM-001](../frd/HOM-001-persona-home-dashboards.md) |
| **Implements** | FR-HOM-001.35; BR-HOM-001.15, .21 |
| **Status** | In review |
| **Branch** | `feat/HOM-001-S12-admin-jornada` |
| **Estimate** | ≤ 3 days |
| **Design** | [Home dashboards audit — Admin](https://claude.ai/artifact/8kHSCk1iyGNMkeihPZmT7L), the track at the top of *Proposal — La jornada* |

## User-visible outcome
"As a school admin I see how today is going at a glance: the day's blocks, where we are now, and which blocks still have classes without attendance."

## Acceptance criteria
```gherkin
Scenario: The day as a track  @FR-HOM-001.35
  Given today has blocks 1–4 and a recess, it is during block 3, and 2 classes of block 2 have no attendance
  When the admin opens Inicio
  Then "La jornada de hoy" shows the blocks in time order with the recess as a gap and a marker at the current time
  And block 2 shows "2 sin tomar"
  And under the track: classes with attendance "X de Y", absences, lateness, and "Bloque 3 en curso, termina HH:MM"

Scenario: No classes today  @FR-HOM-001.35
  Given today has no schedule rows (a weekend)
  Then the section says "Hoy no hay clases"

Scenario: Scoped to the school  (BR-HOM-001.10, unit)
  When an admin asks for another organization's schoolId
  Then the API refuses with 403
```

## Layers touched
- [ ] Prisma migration: none (reads `ClassGroupWeeklySchedule`, `AttendanceSession`, `AttendanceRecord`, `School.timezone`).
- [ ] Nest: `GET /api/v1/home/admin/today?schoolId=` on the admin home controller (`VIEW_SCHOOL_DASHBOARD`) → `{ date, now, blocks: [{ start, end, kind: 'class' | 'break', slots, started, inProgress, missed }], totals: { slots, taken, absent, late } }` per BR .15/.21; unit tests incl. timezone edge and cross-tenant refusal.
- [ ] OpenAPI → `bun run openapi`
- [ ] `libs/ui`: a `ui-day-track` component (pill track segments sized by minutes, breaks as gaps, `accent` runner at "now", per-block status label; accessible as a list of blocks for screen readers; reduced motion).
- [ ] Angular `home.ts`: the section above "Para hoy", its own skeleton/error/retry; refreshes "now" every minute.
- [ ] Tests: `libs/ui` unit for the track; Playwright `@FR-HOM-001.35` (fixtures need today's schedule rows relative to the test clock — use Playwright's clock API).

## Out of scope for this slice
- Lowest-attendance groups of the week (S09).
- Per-class drill-down from a block (links to attendance reporting for now).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
