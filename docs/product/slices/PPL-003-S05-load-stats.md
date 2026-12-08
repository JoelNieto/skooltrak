# PPL-003-S05 — Load stats for admin and self

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.3 |
| **Status** | In progress |
| **Branch** | `claude/PPL-003-S05-teacher-load-stats` |
| **Estimate** | ≤ 1 day |

## User-visible outcome
"As an admin, I see at a glance how loaded a teacher is. As a teacher, I see my own week: hours, courses, students and what's waiting to be graded."

## Rules
- **Endpoint:** `GET /teachers/:id/summary`. The organization's admins, `MANAGE_TEACHERS` holders and the teacher themself may read it.
  - Colleagues and family get `403`, and another organization gets `403` or `404` as the profile does.
  - `GET /teachers/me/summary` returns the same for the caller.
- **The four stats** (labels as in the prototype):

  | Stat | Value | Note |
  |---|---|---|
  | *Horas semanales* | Class hours in the teacher's weekly schedule for the current period, summed from schedule blocks | — |
  | *Cursos* | The teacher's active courses | *"Más un grupo consejero"* when they're a homeroom teacher |
  | *Estudiantes* | Distinct students enrolled in those courses | *"En todos sus cursos"* |
  | *Por calificar* | Submissions to the teacher's assignments that are delivered and not yet graded | *"Entregas pendientes"* |

  - A value that can't be computed (for example, no schedule) is `null`, and the card shows *"—"*.
- **Profile:** the stats row sits under the office-hours strip, for the admin and self rows only. The server decides through a `stats` section flag, and the client doesn't derive roles.
- **Family preview** (*decided 2026-12-08*): *Ver como familia* shows all of the teacher's subjects as chips, as a stand-in for what a family sees for their own child. The preview's courses keep the sample note.

## Acceptance criteria
```gherkin
Scenario: admin sees the load
  Given teacher T teaches 3 courses with 90 distinct students and 22 weekly class hours, and has 9 ungraded submissions
  When an admin opens T's profile
  Then the stats read 22, 3, 90 and 9

Scenario: colleague and family
  When a colleague or a guardian requests GET /teachers/T/summary
  Then the API responds 403
  And their profile shows no stats row

Scenario: preview subjects
  Given T teaches Matemáticas and Física
  When T chooses "Ver como familia"
  Then the header shows both subject chips
```

## Layers touched
- [ ] Nest (`teachers`): summary endpoint, `stats` section, preview subjects
- [ ] Angular UI: stats row on the profile
- [ ] Tests: access per row and organization, each stat's query, null cases, preview subjects

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
