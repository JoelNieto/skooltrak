# PPL-003-S01 — Move personal details to `TeacherPrivate`; colleague and family reads scoped

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.5, .6 · BR-PPL-003.5, .6 |
| **Status** | Ready for review (#207) |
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
  - Writers: admins and `MANAGE_TEACHERS` may change every field except `shareBirthday`.
  - The teacher may change only `phoneNumber`, `personalEmail`, `address` and `shareBirthday`. Any other field gets `403 Este dato lo cambia Administración.` (BR .2).
  - **`shareBirthday` is the teacher's choice alone** (BR .6): a caller whose user is not the teacher's user (admin, `MANAGE_TEACHERS`, `VIEW_STAFF_PRIVATE`) who sends it, on `PUT /teachers/:id/private` or `PATCH /teachers`, gets `403 Solo la docente puede cambiar esta opción.` and nothing is written. The test is the user, not the row: an admin who is the teacher changes it on their own record. A teacher's CSV import never touches it.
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
- **Create:** creating a teacher creates the private record in the same transaction. The create input keeps the same fields, so the admin form is unchanged until S03. `shareBirthday` is not accepted on create (it always starts `false`): the DTO and the service answer 400.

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
- [x] Prisma migration: `TeacherPrivate`, copy, drop the five columns
- [x] Nest (`teachers` and other readers): private relation, private endpoints, colleague birthday
- [x] Angular UI: teacher profile and form read and write through the new shape; *Mostrar mi cumpleaños* switch on the self view
- [x] Tests: rows × private read/write, birthday sharing, migration, readers unchanged

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)
- **Schema and migration** `20261218120000_ppl003_teacher_private`:
  - New table `teacher_private`, keyed by `teacherId` (one row per teacher, `ON DELETE CASCADE`), with the five columns, `shareBirthday` and an index on `documentId`.
  - The migration inserts one row for every teacher, empty values included, with `shareBirthday = false`, and only then drops the five columns from `teachers`.
  - Checked with `prisma migrate diff` (the migrations replayed against the schema give an empty diff) and on PGlite: rows copied exactly, empty values, a row for every teacher, cascade on teacher and organization delete.
- **Default select (BR .5):** the relation is `Teacher.private`. A relation is never returned unless a query selects it, so the Prisma `omit` entry for `teacher` and `TEACHER_PERSONAL_DETAILS` were removed. Only the profile read (rows whose `private` section is `full`) and the private endpoints join it.
- **Sections:** a new value `birthday: 'full' | 'dayMonth' | 'none'`, decided on the server.
  - `full` for admin, the teacher and `VIEW_STAFF_PRIVATE` holders (the whole date is inside `private`).
  - `dayMonth` for a colleague whose teacher has `shareBirthday` on. The profile then carries `birthday: { day, month }` (UTC parts of the noon-UTC date) and nothing else from the record.
  - `none` for everyone else, including family.
  - To know `shareBirthday` for a colleague without private access, the profile makes one small read, `teacherPrivate.findFirst({ teacherId, shareBirthday: true }, select birthDate)`, after the access checks. No other row reads it.
- **Profile shape:** admins, the teacher and `VIEW_STAFF_PRIVATE` holders get a nested `private: { documentId, birthDate, address, phoneNumber, personalEmail, shareBirthday }`. The five columns are no longer at the top level.
- **Endpoints:** `GET` and `PUT /teachers/:id/private`, behind `VIEW_TEACHERS`; the service decides by row.
  - A read needs `private: 'full'` (otherwise 403 *No tienes acceso a este docente.*) and is logged unless it is the teacher's own.
  - `PUT` changes only the fields sent. It needs `private: 'full'` and `edit` other than `none`, so `MANAGE_TEACHERS` without `VIEW_STAFF_PRIVATE` and `VIEW_STAFF_PRIVATE` without `MANAGE_TEACHERS` are both refused: nobody writes what they can't read, and readers can't write.
  - The teacher sending any key other than `address`, `phoneNumber`, `personalEmail` or `shareBirthday` gets 403 *Este dato lo cambia Administración.*, even if the value is unchanged. A key sent as `undefined` is ignored.
  - Values are checked (400): text up to 40 / 300 / 254 characters, a valid personal email when not empty, a valid birth date, a boolean switch, a non-empty document. Writes are not logged (the log is for reads).
- **`PATCH /teachers` (admin form and legacy self-edit):** keeps the same flat body. The service splits it, writing the private fields through a nested `private.update` in the same query. `TEACHER_SELF_FIELDS` now lists the BR .2 fields that exist today, including `shareBirthday`; in the PATCH route a self-update still drops other fields silently, as before.
- **Create:** the same input; the five fields go to `private.create` in the same nested write.
- **Readers changed:**
  - Teacher CSV import: dry-run duplicates read `private.documentId`; commit finds the teacher by `private.documentId`, upserts phone and personal email in the record, and creates it with the teacher.
  - Self-service join approval (`libs/auth`): creates the private record with the teacher.
  - E2E `prepare-db.ts` and the demo seed (`teacherPrivate` table, random draws kept in the same order) create the record.
  - `UserTeacher` (`libs/auth`) and the backend teacher entity drop the five fields; a `TeacherPrivate` entity was added.
- **Readers not changed:** grade report, gradebook, class groups, `prisma.service.ts` and the other teacher queries never read the five columns (they select names or ids only), so they don't join the record. Mobile does not read them.
- **Exposure found:** `libs/auth` has its own Prisma client without `omit`, and `getUser`, `updateThemePreference` and the session endpoints include `teacher: true`. Until now they returned the five columns to the signed-in teacher themself (only to themself, not to others). They no longer return them; the profile and the private endpoint are the only sources.
- **Web:** the profile and the form read the nested `private`. Admin create and edit keep the same fields. The teacher's own form (`/teachers/:id/edit` in self mode, reached from *Editar mi perfil*) shows the switch *Mostrar mi cumpleaños a mis colegas* (off by default) and saves the four private fields with `PUT /teachers/:id/private` and the rest with `PATCH`. Colleagues see *Cumpleaños: {día} de {mes}* when it is shared.
- **Birthday switch is the teacher's alone (BR .6):**
  - `PUT /teachers/:id/private` and `PATCH /teachers` answer `403 Solo la docente puede cambiar esta opción.` when the caller's user is not the teacher's user and the body sets `shareBirthday` (a key sent as `undefined` is ignored). The check runs before any other refusal and before any write, so admin, `MANAGE_TEACHERS` and `VIEW_STAFF_PRIVATE` all get it.
  - The rule compares users (`isTheTeacher`), not the matrix row, so an `ORG_ADMIN` or `MANAGE_TEACHERS` holder who is the teacher still changes it on their own record, although `matchTeacherRow` gives them `admin` first.
  - `POST /teachers` rejects it: `CreateTeacherInput` validates it as absent (`@Equals(undefined)`, hidden from Swagger) and `create` throws 400 as a second guard. `UpdateTeacherInput` declares it on its own.
  - Teacher CSV import writes only phone and personal email on update and never `shareBirthday` (the new record takes the default `false`).
  - Web: the admin form never sends it and shows the current value read-only (*Cumpleaños visible para colegas: Sí/No*) when editing.
  - Tests: admin, `MANAGE_TEACHERS` (with and without `VIEW_STAFF_PRIVATE`), `VIEW_STAFF_PRIVATE` and a colleague get 403 with no write on both routes; the teacher and an admin-teacher succeed; create rejects it.
- **Left for later:** the switch shows only in self mode, so a teacher who also holds `MANAGE_TEACHERS`, or an admin who is the teacher, changes it through the private endpoint (the admin form shows it read-only). The dedicated self route `/profile/teacher` is S04.
