# HOM-001-S13 — Teacher redesign: "Tu día"

| | |
|---|---|
| **FRD** | [HOM-001](../frd/HOM-001-persona-home-dashboards.md) |
| **Implements** | FR-HOM-001.37, .38, .42 (header); BR-HOM-001.21, .25 (and FR .6 for teachers) |
| **Status** | In review |
| **Branch** | `feat/HOM-001-S13-teacher-tu-dia` |
| **Estimate** | ≤ 3 days |
| **Design** | [Home dashboards audit](https://claude.ai/artifact/8kHSCk1iyGNMkeihPZmT7L), boards *Proposal — Tu día* (desktop, states *En clase / Entre clases / Sin clases hoy*) and *phone* |

## User-visible outcome
"As a teacher, the first thing I see is the class I'm in or the next one, with its room and one button to take attendance, and my day as a track."

## Acceptance criteria
```gherkin
Scenario: In class  @FR-HOM-001.37
  Given the teacher's class in block 5 is in progress and has no attendance
  When the teacher opens Inicio
  Then "Tu día" shows the course and group in large type, "Bloque 5, de HH:MM a HH:MM", the room and the number of students
  And "Tomar asistencia" is the only primary button on the page and opens attendance for that class
  And "Después" lists the teacher's later classes and ends with "Terminas por hoy"

Scenario: Attendance already taken  @FR-HOM-001.37
  Given the class in progress has attendance
  Then the card shows "Asistencia tomada, X de Y" instead of the button

Scenario: Between classes, done, no classes  @FR-HOM-001.37
  Given no class is in progress and one starts later today
  Then the card names that class and when it starts
  Given the teacher has no classes today
  Then the card names the next class and its day

Scenario: The day track  @FR-HOM-001.38
  Then the track shows today's school blocks with the teacher's classes filled by state, free blocks as bare rail, "Sin tomar" under a started class without attendance, and the marker at the current time
  And a line says how many classes today, how many given and how many without attendance

Scenario: Header  @FR-HOM-001.42
  Then the header has the greeting, date and period and "Buscar o ir a…", and no "Tomar asistencia" button
```

## Layers touched
- [ ] Prisma migration: none.
- [ ] Nest (`home/teacher-home.*`): `today` gains `day: { blocks: [{ start, end, kind, label }] }` from the school's timetable (BR .21; extract the admin `today` block-building into a shared helper in `home-schedule.ts`, don't duplicate), `blockLabel` and `studentCount` per slot, and `next: { date, slot } | null` (BR .25). Same `VIEW_COURSES` guard and scoping. Unit tests incl. the four states, a timezone edge and another org's school refused.
- [ ] OpenAPI → `bun run openapi`
- [ ] `libs/ui` `ui-day-track`: support the bare rail for blocks that aren't the viewer's (a `free` status or kind), and an outlined "later" class; spec + story.
- [ ] Angular `teacher-home.ts`: header like the admin's; "Tu día" card replaces "Mi día" (keep remote *"Abrir enlace"* on the hero when the class is remote); remove the header button. Everything else stays until S14. Skeleton, error and *"Reintentar"*; clock ticks every minute.
- [ ] Tests: unit; Playwright `@FR-HOM-001.37`, `.38`, `.42` (update `teacher-home.spec.ts`; mock `today` for states the fixtures can't reach).

## Out of scope for this slice
- "Para hoy", numbers, removals other than the header button (S14).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
