# PPL-001-S01 — Teachers open only their own students; profile returns sections by role

| | |
|---|---|
| **FRD** | [PPL-001](../frd/PPL-001-profile-access-and-photos.md) |
| **Implements** | FR-PPL-001.1, .2, .4, .5 · BR-PPL-001.1, .2 |
| **Status** | Ready for review |
| **Branch** | `claude/friendly-dirac-mfotnh` |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As a guardian, I know that only my child's own teachers can open their profile, and they don't see our cédula, address, phones or my child's medical notes."

## The gap (from code)
- `StudentsService.assertCanRead` admitted every `TEACHER` of the organization (`STAFF_ROLES`).
- `findOne` returned the whole record to every caller who passed: birth date, address, phone, blood type, allergies, medical notes, the emergency contact, every guardian's phone and email, and the grades of every course.

## Rules
The first row that matches the caller is used. Anyone else gets `403 No tienes acceso a este estudiante`.

| Row | Who |
|---|---|
| admin | `ORG_ADMIN` / `ADMIN` / `SYSADMIN` of the student's organization |
| guardian | A parent linked to the student |
| self | The student's own user |
| staff | Any other role, apart from `TEACHER`, `STUDENT` and `PARENT`, that holds `MANAGE_STUDENTS` in the organization (e.g. a custom *Secretaría*). The seeded `STAFF` role is still refused |
| teacher | `TEACHER` who teaches one of the student's active courses, or is homeroom teacher of the student's group (BR .2) |

`GET /api/v1/students/:id` returns a `sections` map, and the values of hidden sections are **absent**:

| Section | admin | staff | teacher | guardian | self |
|---|---|---|---|---|---|
| `documentId` | full | full | none | full | masked |
| `birthDate` | full | full | dayMonth | full | full |
| `contact` (address, phone) | full | full | none | full | full |
| `guardianContact` | full | names¹ | names | full | names |
| `emergencyContacts` | full | full | full | full | none |
| `health` | full | alerts² | alerts | full | alerts |
| `grades` | all | none | own³ | all | all |
| `enrollmentCode` | ✓ | — | — | — | — |

¹ `full` with `VIEW_STUDENT_CONTACT` (S02). ² `full` with `VIEW_STUDENT_HEALTH` (S02). ³ All courses for the homeroom teacher, as in ASM-001 BR .16.
Until PPL-002-S04 adds structured health, *alerts* means `allergies` only, and *full* adds `bloodType` and `medicalNotes`.

## Acceptance criteria
```gherkin
Scenario: a teacher without a course of the student
  Given teacher T teaches no active course of student S and is not homeroom of S's group
  When T requests GET /api/v1/students/S
  Then the API responds 403 "No tienes acceso a este estudiante"

Scenario: a course teacher sees the classroom view
  Given teacher T teaches course C of student S
  When T opens S's profile
  Then the response has no documentId, birthDate, address, phone, bloodType, medicalNotes or guardian phone/email
  And it has birthDayMonth, allergies, the emergency contact and guardians' names
  And only C's courses and grades

Scenario: the student sees their own profile
  When S opens their profile
  Then the cédula is masked, guardians show names only and emergency contacts are absent

Scenario: the page explains hidden data
  Given a viewer for whom 3 sections are hidden or masked
  Then the profile shows "3 datos no se muestran a tu rol." and no empty field

Scenario: staff save does not erase health data
  Given a custom role with MANAGE_STUDENTS
  When it saves the student form
  Then bloodType and medicalNotes keep their values
```

## Layers touched
- [ ] Nest (`students`): row resolution, section-scoped read, update ignores fields that aren't readable
- [ ] Angular UI (`students/student.ts`, `student-form.ts`): renders from `sections`, summary line
- [ ] Tests: Nest unit test for each hidden cell; refusal of another organization, an unrelated teacher and plain `STAFF`

## Out of scope for this slice
- New permissions, teacher profile, access log (S02); photos (S03+).
- Who may open the student **list** (FRD §9).
- The dedicated enrollment-code endpoints keep their `MANAGE_STUDENTS` guard. Only the profile response follows the matrix.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
