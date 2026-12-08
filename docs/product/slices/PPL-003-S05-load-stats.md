# PPL-003-S05 — Load stats for admin and self

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.3 |
| **Status** | Ready for review (#212) |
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
- [x] Nest (`teachers`): summary endpoint, `stats` section, preview subjects
- [x] Angular UI: stats row on the profile
- [x] Tests: access per row and organization, each stat's query, null cases, preview subjects

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-08)
Decisions:
- **Access is the `stats` section.** `sections.stats` is `true` for `admin`, `self` and a colleague who holds `MANAGE_TEACHERS`; `false` for other colleagues and for family (even a family caller with `MANAGE_TEACHERS`, and the preview). `TeachersService.summaryTarget` reads it from `resolveAccess`, so the endpoint and the profile flag can't drift: a colleague or family caller gets `403` (`TEACHER_NO_ACCESS`), another organization `403` (`TEACHER_ORG_DENIED`), a missing teacher `404`. `GET /teachers/me/summary` takes no permission and targets the caller's own teacher record (`404` without one), declared before `:id`.
- **Where the numbers come from** (`TeacherSummaryService`, one count or aggregate query each, run in parallel, no rows loaded):
  - *Horas semanales*: `ClassGroupWeeklySchedule` is not per period, so this is the **active schedule**, not "the current period": non-recess blocks of the teacher's courses in active class groups, grouped by `(startTime, endTime)` in the database and summed in code (the times are `HH:mm` strings), rounded to one decimal. `null` when there are no blocks. The periods module is not used.
  - *Cursos*: `Course` has no active flag, so a course is **active** when a class group of its study plan is active. `homeroom` is true when the teacher leads an active group (note *Más un grupo consejero*).
  - *Estudiantes*: `student.count` of active students (`enrollmentStatus ACTIVE`) with a non-excluded `CourseEnrollment` in those courses, so a student in two courses counts once. `null` without active courses.
  - *Por calificar*: "graded" is represented by `AssignmentSubmission.reviewedAt` (BR-HOM-001.17: set when the teacher grades or marks it reviewed), so this is submissions with `reviewedAt IS NULL` on assignments of the teacher's courses, the same rule as the teacher home. A submission row exists only once delivered. `null` when the teacher has no assignments; a real zero stays `0`.
  - `courses` is never `null` (0 is a true count); it is `0` for a teacher without courses.
- **Preview subjects:** in `?as=family`, `buildProfile` selects all of the teacher's subjects; the real family view keeps the children-only filter. The preview's courses, groups and rows are unchanged (empty, with the sample note).
- **Web:** `TeacherStats` (`app-teacher-stats`, `StatCard`s like the student's) under the office-hours strip, rendered when `sections.stats`. The summary is requested only then, from `/teachers/:id/summary`, and the cards read "—" while it loads, for a `null`, or on an error (with a short alert). Labels and notes are from the spec; the client derives no role.
- The generated client was regenerated (`openapi`); the page keeps its own `TeacherSummary` type like the rest of the profile.
- Not done here: the FRD slice table and `capabilities.md` rows are left for review.
