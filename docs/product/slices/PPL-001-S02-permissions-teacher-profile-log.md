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

**Decisions (2026-12-07).**

1. *Guardians open their children's teachers.* The seeded `PARENT` role holds `VIEW_TEACHERS` (students already did); the seed's `set` on every global and organization copy of the role applies it on reseed. The family row (BR .3) is the only gate for `GET /teachers/:id`. Because the permission now also opens the list endpoints, `GET /teachers`, `GET /teachers/count` and `GET /teachers/by-organization/:organizationId` return a parent or student **only the teachers of their children (or of themself)** by the same relationship, with the family-visible fields (names, about, teaching since, office hours, accepts messages, name/photo/colour of the account) and no work email, so no email search or account status either. Staff and teachers see the organization as before. The parent and student apps only call `/communication/direct/teachers` (own COM-004 endpoint), so no family UI needs the full list. On the web, the course header links the teacher's name to the profile and *Docentes* lists the family's teachers.
2. *Teacher self-edit.* `PATCH /teachers` stays the one write path and is open to `VIEW_TEACHERS` holders; the service decides by row. `sections.edit` is `full` (admin, or `MANAGE_TEACHERS`), `self` (the teacher without `MANAGE_TEACHERS`) or `none`. In `self` mode only `about`, `teacherSince`, `officeHours`, `acceptsParentMessages`, `address`, `phoneNumber` and `personalEmail` are written; names, document, birth date, member-since and the work email are **dropped, not refused**, like the private fields a caller can't read, so a stale form can't change or blank them. `none` (colleague, family) gets `403 No tienes acceso a este docente.`; another organization gets the organization 403. Office hours follow the COM-004 rule (trimmed, ≤ 120, empty clears) through the shared `normalizeOfficeHours`; the COM-004 preferences endpoint keeps working. The photo is S03. Web: *Editar mi perfil* on the teacher's own profile opens the form with the other fields disabled.
3. *Direct way to one's own profile.* `GET /teachers/me` returns just `{ id }` of the Teacher linked to the caller's user in the caller's organization (404 `No tienes un perfil docente.` otherwise); the profile itself is still read through `GET /teachers/:id`, so the matrix applies in one place. The route is declared before `:id` and carries an empty `@RequirePermissions()` that overrides the class-level `VIEW_TEACHERS`, so any signed-in role can ask (the lookup is by the caller's own `userId`). Web: *Mi perfil docente* in the user menu and on *Mi perfil*, shown only when the lookup finds a record (not asked for parents and students).

| Teacher section | Admin / `MANAGE_TEACHERS` | The teacher (`edit: 'self'`) |
|---|---|---|
| Names, document, birth date, member since, subjects, groups, courses | Edit (subjects, groups and courses are read-only) | View |
| About, teaching since, office hours, accepts messages, address, phone, personal email | Edit | Edit |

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
