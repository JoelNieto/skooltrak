# MOB-003-S13 — One day strip, and a calmer Cursos

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.20 · FR-MOB-003.8, .9 (amended) |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S13-dias-cursos` |
| **Estimate** | 1–2 days |
| **Source** | UI audit of the family app, 2026-12-04 (items 11, 12) |

## User-visible outcome
As Paula, Horario and Tareas pick a day the same way, all seven days fit on screen, and Cursos shows only what helps me.

## Acceptance criteria
```gherkin
Scenario: Horario uses Tareas' day strip
  When Paula opens Horario
  Then the days are seven columns ("Lun 30" … "Dom 6") with this week's dates, all on screen
  And today is marked as in Tareas, and the chosen day is highlighted
  And there are no week arrows (the timetable repeats every week)
  And each day keeps its label "Martes (hoy)" for screen readers

Scenario: one period, no chooser
  Given Ana's school year has a single period
  Then Cursos doesn't show the period chip
  And with two or more periods the chips show as today

Scenario: the bar says what it is
  Then each course's bar has a label a screen reader reads, such as "Promedio 4.0 de 5.0"
  And the average's value appears next to the bar
  # Already true before S13 (ui-meter's aria-label, the value on the right); the e2e now checks it.

Scenario: the summary doesn't repeat the rows
  Then the period summary shows the period's average and its counts
  But not the per-course badges that the course rows already show
```

## Layers touched
- [ ] Angular UI: move Tareas' strip (`assignments/tareas.ts`) into a shared component (for example `family/day-strip.ts`) and use it in `schedule/schedule.ts`; `courses/courses.ts` for the chip, the bar label and the summary.
- [ ] Tests: unit for the shared strip (dates of this week, today); update `schedule.spec.ts` (unit and e2e) for the new strip; e2e `@FR-MOB-003.20` for Cursos; `phone-feel.spec.ts` stays green.

## Out of scope for this slice
- Week-specific timetables (holidays, changes): the product doesn't model them.
- The *Año* option (§10, still open).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Wrong-child / wrong-role access still refused (existing tests stay green)
- [ ] Tap targets: `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 (and checked on a phone) before merge
- [ ] FRD slice table + `capabilities.md` updated
