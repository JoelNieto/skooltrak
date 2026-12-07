# PPL-001-S02 — Profile permissions, scoped teacher profile, sensitive-read log

| | |
|---|---|
| **FRD** | [PPL-001](../frd/PPL-001-profile-access-and-photos.md) |
| **Implements** | FR-PPL-001.3, .5, .6 · BR-PPL-001.1, .3, .4 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-001-S02-permissions-teacher-profile-log` (stacked on S01, #184) |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As a teacher, I know my colleagues can't see my cédula, address or phone, and families only see me if I teach their children. As an admin, I can see who opened a student's health record."

## The gap (from code)
- Any member with `VIEW_TEACHERS` gets a colleague's birth date, address, phone and personal email from `GET /teachers/:id`.
- Nothing records who read a minor's health record or guardians' contact details.
- After S01, a custom role can't be granted health or guardian contact on the student profile.

## Rules

**New permissions.** Admins hold these through `ALL_PERMISSIONS`. They are not granted to `TEACHER`, `STAFF`, `PARENT` or `STUDENT`.

| Permission | Effect |
|---|---|
| `VIEW_STUDENT_HEALTH` | Student `health` → `full` for staff and teacher rows; the holder can edit health |
| `VIEW_STUDENT_CONTACT` | Student `guardianContact` → `full` for staff and teacher rows |
| `VIEW_STAFF_PRIVATE` | Teacher `private` → `full` for colleagues; the holder can edit private details |

**Student rows.** A custom role without `MANAGE_STUDENTS` gets the teacher row if its user teaches the student (BR .2), e.g. *Docente + Enfermería*.

**Teacher profile.** The first row that matches the caller is used.

| Section | admin | self | colleague | family¹ |
|---|---|---|---|---|
| `private`: cédula, birth date, address, phone, personal email | full | full | full with `VIEW_STAFF_PRIVATE`, else none² | none |
| `workEmail` | ✓ | ✓ | ✓ | — |
| `courses`: courses, subjects, groups | all | all | all | only their children's |
| Name, photo, about, teaching since, office hours, accepts messages | ✓ | ✓ | ✓ | ✓ |

¹ A family member may open the profile only if the teacher teaches an active course of, or is homeroom teacher of, a linked child, or the caller is that student. Anyone else gets `403 No tienes acceso a este docente.` (BR .3).
² Colleagues will see the birthday once the teacher can opt in (PPL-003).

**Log.** One `ProfileAccessLog` row is written for each sensitive section read:

| Section | Logged when |
|---|---|
| `health` | Anyone other than a guardian or the student reads a student's full health record |
| `guardianContact` | Anyone other than a guardian or the student reads guardians' phones and emails |
| `private` | Anyone other than the teacher reads a teacher's private details |

Writing the log never blocks the read. Admins of the organization see it at `GET /students/:id/activity` and in the profile's *Actividad del perfil* card.

## Acceptance criteria
```gherkin
Scenario: a colleague opens a teacher profile
  Given teacher A and teacher B of the same organization
  When A requests GET /api/v1/teachers/B
  Then the response has no documentId, birthDate, address, phoneNumber or personalEmail

Scenario: an HR role reads private details and is logged
  Given a custom role with VIEW_TEACHERS and VIEW_STAFF_PRIVATE
  When it opens teacher B's profile
  Then it sees B's private details
  And a ProfileAccessLog row (TEACHER, B, private) is written

Scenario: family of another teacher
  Given guardian G whose children are not taught by teacher B
  When G requests GET /api/v1/teachers/B
  Then the API responds 403 "No tienes acceso a este docente."

Scenario: nurse role reads health
  Given a custom role with MANAGE_STUDENTS and VIEW_STUDENT_HEALTH
  When it opens student S's profile
  Then it sees blood type and medical notes
  And the admin sees "Salud" in S's Actividad del perfil card

Scenario: guardians are not logged
  When guardian G opens their child's profile
  Then no ProfileAccessLog row is written
```

## Layers touched
- [ ] Prisma migration: `ProfileAccessLog` + `ProfileSubjectType`
- [ ] Auth: three permissions in `Perm` and the seed
- [ ] Nest (`students`, `teachers`): permission upgrades, teacher rows, log writes, activity endpoint
- [ ] Angular UI: teacher page from `sections`, teacher form without data loss, student *Actividad del perfil* card
- [ ] Tests: each hidden cell of the teacher matrix, refusal of family and another organization, log written / not written

## Out of scope for this slice
- Moving private details to `TeacherPrivate`, title, education, birthday opt-in (PPL-003).
- Photos (S03+).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
