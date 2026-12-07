# PPL-003-S01 — Move personal details to `TeacherPrivate`; colleague and family reads scoped

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.5, .6 · BR-PPL-003.5, .6 |
| **Status** | In progress |
| **Branch** | `claude/PPL-003-S01-teacher-private` |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As a teacher, my cédula, birth date, address, phone and personal email are kept apart and only HR and I can read them. My colleagues see my birthday only if I choose to share it."

## Rules
- **`TeacherPrivate`:** one row per teacher holding `documentId`, `birthDate`, `address`, `phoneNumber` and `personalEmail`, moved out of `Teacher`, plus `shareBirthday` (default `false`, BR .6).
  - The five columns are dropped from `Teacher`.
- **Default select** (BR .5): the private record is never part of a teacher query. Only these join it:
  - the profile read for rows whose `private` section is `full` (admin, the teacher, and `VIEW_STAFF_PRIVATE`);
  - the private endpoints.
- **Private endpoints:** `GET` and `PUT /teachers/:id/private`.
  - Readers: admins, the teacher, and holders of `VIEW_STAFF_PRIVATE` in the organization.
  - Writers: admins and `MANAGE_TEACHERS` may change every field.
  - The teacher may change only `phoneNumber`, `personalEmail`, `address` and `shareBirthday`. Any other field gets `403 Este dato lo cambia Administración.` (BR .2).
  - Every read writes to the PPL-001 profile access log, as today.
- **Colleague birthday** (FR .6): when `shareBirthday` is on, colleagues get `birthday: { day, month }` and nothing else from the private record. When it's off, the field is absent.
- **Family** (FR .5): guardians and students never get private fields or the work email. The profile carries *"Escríbele por Skooltrak. Los datos personales del personal docente no se comparten."* as today.
- **Other readers:** every query that read the five columns from `Teacher` reads them through the new relation, or stops reading them, with no change in what callers see. The known readers are:
  - `teachers.service.ts`;
  - teacher CSV import;
  - grade report;
  - gradebook;
  - class groups;
  - seeds.
- **Migration:**
  - Copy the five columns into one `TeacherPrivate` per teacher, with `shareBirthday = false`, then drop them from `Teacher`.
  - Teachers whose columns are empty still get a row.
- **Create:** creating a teacher creates the private record in the same transaction. The create input keeps the same fields, so the admin form is unchanged until S03.

## Acceptance criteria
```gherkin
Scenario: colleague without sharing
  Given teacher T has shareBirthday off
  When colleague C opens T's profile
  Then the response has no birthDate, birthday, documentId, address, phone or personal email

Scenario: colleague with sharing
  When T turns on "Mostrar mi cumpleaños a mis colegas"
  Then C's response has birthday { day, month } and no year

Scenario: teacher edits a locked field
  When T sends documentId to PUT /teachers/T/private
  Then the API responds 403 "Este dato lo cambia Administración."

Scenario: family
  When a guardian of T's student opens T's profile
  Then the response has no private fields and no work email
```

## Layers touched
- [ ] Prisma migration: `TeacherPrivate`, copy, drop the five columns
- [ ] Nest (`teachers` and other readers): private relation, private endpoints, colleague birthday
- [ ] Angular UI: teacher profile and form read and write through the new shape; *Mostrar mi cumpleaños* switch on the self view
- [ ] Tests: rows × private read/write, birthday sharing, migration, readers unchanged

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
