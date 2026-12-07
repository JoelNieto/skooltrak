# PPL-003-S03 — Title, education, employee code, hire date + sectioned admin form

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.9 (and the S03 parts of .1, .4, .7) · BR-PPL-003.1, .3, .4 |
| **Status** | Ready for review (#209) |
| **Branch** | `claude/PPL-003-S03-teacher-admin-form` |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As an admin, I fill in a teacher's record section by section — how families see them, how to reach them, their job details and private data — and give them a role without touching permissions one by one."

## Rules
- **Data:**
  - `Teacher.title` (optional, one of *Prof.*, *Lic.*, *Mgtr.*, *Dr.*, *Dra.*).
  - `employeeCode` (optional, unique per organization, BR .3).
  - `about` renamed to `bio`, and `memberSince` renamed to `hiredAt`.
  - `middleName` and `motherName` become optional.
  - New `TeacherEducation` rows, each with a degree, an institution and a year.
- **Migration:**
  - The renames keep the data.
  - A `bio` longer than 280 characters is cut to 280, and the migration lists the affected teachers in a report table for the school to review.
- **Limits** (BR .1):
  - Bio: at most 280 characters. Office hours: at most 120.
  - The form's counter turns to `danger` and saving is disabled; the API responds `400`.
- **Employee code:** a code already used in the organization gets `409 Ese código ya está en uso.`
- **Education:** `PUT /teachers/:id/education` replaces the list in one transaction.
  - It's for admins, `MANAGE_TEACHERS` and the teacher themself.
  - Each row needs a degree. The year must be four digits and not in the future.
- **Role** (BR .4):
  - The *Rol* select offers the seeded `TEACHER` role and the organization's custom roles. Each option lists the permissions it adds over `TEACHER`, with a link to *Roles y permisos*.
  - Any other `roleId` gets `400`.
  - The form never edits a role's permissions, and there are no per-user grants.
  - Only admins and `MANAGE_TEACHERS` may change the role.
  - **No escalation:** a caller may assign a role (on create or update) only if every permission of that role is one the caller holds. Otherwise `403 No puedes asignar un rol con más permisos que los tuyos.` The caller's permissions are the effective ones in the request context (the ones `PermissionsGuard` reads). Callers whose role gets the guard's bypass (`hasPermissionBypass` in `libs/auth`: `ORG_ADMIN`, `ADMIN`, `SYSADMIN`) hold every permission; the check never compares any other role name.
  - **No self role change:** nobody changes their own role, admins included. If the teacher's `userId` is the caller's and the request sends a `roleId` different from the current one, `403 No puedes cambiar tu propio rol.` Sending the same `roleId` is fine.
  - Both checks run before any write, including before the account is created on create.
- **Admin form:** six numbered sections with a side menu (*Completo*, *Falta*, *Opcional*, *Restringido*) and a bottom bar with the unsaved-change count, *Cancelar* and *Guardar cambios*:
  1. Foto
  2. Identidad
  3. Perfil público
  4. Comunicación
  5. Asignación y acceso
  6. Datos privados
  - Leaving with unsaved changes asks for confirmation.
  - Section 6 saves through the S01 private endpoint, and only for callers who can read it.
- **Profile:**
  - The header reads *"{title} {full name}"*.
  - *Sobre mí* lists *Formación*.
  - *Datos laborales* shows *Código*, for admins, the teacher and colleagues.
- **Teacher self-edit:** the teacher's own edit, the current form in self mode, keeps working on the new fields: title, bio, education, teaching since. The dedicated self form comes in S04.

## Acceptance criteria
```gherkin
Scenario: employee code in use
  Given teacher A has code EMP-0417 in organization O
  When an admin saves teacher B in O with EMP-0417
  Then the API responds 409 "Ese código ya está en uso."

Scenario: bio limit
  When the bio reaches 281 characters
  Then the counter turns red and "Guardar cambios" is disabled
  And the API responds 400 to the same value

Scenario: role from another organization
  When an admin sends a roleId of another organization's custom role
  Then the API responds 400

Scenario: education on the profile
  Given T has "Licenciatura en Matemáticas, 2015"
  When a guardian opens T's profile
  Then Sobre mí lists it under Formación
```

## Layers touched
- [x] Prisma migration: title, employeeCode (unique per organization), bio, hiredAt, optional names, `TeacherEducation`, bio truncation report
- [x] Nest (`teachers`): fields, education endpoint, role validation, 409, limits
- [x] Angular UI: sectioned admin form; profile title, Formación and Código
- [x] Tests: unique code per organization, limits, role validation, education access, migration

## Out of scope for this slice
- The dedicated self form `/profile/teacher` and *Ver como familia* (S04); load stats (S05).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)

**Migration** `prisma/migrations/20261219120000_ppl003_teacher_admin_form` (hand-written):
- `about` and `memberSince` are renamed (`RENAME COLUMN`) to `bio` and `hiredAt`, so the data stays. `middleName` and `motherName` lose `NOT NULL`; existing empty strings stay.
- `title` and `employeeCode` are added, with a unique index on `(organizationId, employeeCode)`. A teacher without a code has `NULL`, and `NULL`s don't collide.
- New tables `teacher_education` (`degree`, `institution`, `year`, `position`; deleted with the teacher) and `teacher_bio_truncations`.
- **Truncation report:** `teacher_bio_truncations (teacherId, organizationId, original, truncatedAt)`, a real table in the schema (`TeacherBioTruncation`). The migration inserts every bio over 280 characters there with its full original text *before* cutting `bio` to 280, so nothing is lost. The school queries it per organization, rewrites the bios and deletes the rows.
- Checked three ways: `prisma migrate diff --from-schema` (only difference to Prisma's own output: the renames), a replay of all 138 migrations on PGlite with seeded teachers (data kept, 280 untouched, 281 and 500 reported and cut, code unique per organization, `NULL`s allowed, education cascades), and a static spec.

**Backend** (`apps/dashboard-backend/src/app/teachers/`): the rules are pure functions in `teacher-form-rules.ts`.
- **Limits:** bio 280 and office hours 120 are `class-validator` limits on the DTOs (`400` from the global pipe) and are checked again in the service (`normalizeBio`; office hours reuse COM-004's `normalizeOfficeHours`). The title is one of *Prof., Lic., Mgtr., Dr., Dra.* or none.
- **Employee code:** the service looks the code up in the organization first (`409 Ese código ya está en uso.`, before any account is created on create), and also maps a `P2002` from the unique index to the same `409` (races). A teacher keeps their own code; the same code in another organization is fine.
- **Role** (`roleId` on create and update): allowed are the seeded `TEACHER` role and the caller's organization's custom roles. The other seeded roles (`ORG_ADMIN`, `PARENT`, …) and other organizations' roles get `400`; an update that sends `roleId` from anyone without `sections.edit === 'full'` (including the teacher themself) gets `403`. The role is written to the teacher's account (`User.roleId`), never to the teacher row. A new teacher gets `TEACHER` unless a valid role is sent.
- **Role guards:** `assertCanAssignRole` (`403 No puedes asignar un rol con más permisos que los tuyos.`) and `assertNotOwnRoleChange` (`403 No puedes cambiar tu propio rol.`), both before any write; on create the escalation check is before the account. The teacher's current role is read to tell a change from the same `roleId`.
- **`GET /teachers/roles`** (`MANAGE_TEACHERS`): the selectable roles with `extraPermissions` over `TEACHER`, from the S02 `roleSummary`, each with `assignable` (and a `reason` when false) for the caller. The profile also returns `user.roleId` for whoever may change the role.
- **`PUT /teachers/:id/education`:** admin, `MANAGE_TEACHERS` or the teacher (same row logic as `PATCH`: `sections.edit !== 'none'`); another organization `403`. Rows are validated first (degree required, year four digits and not in the future, at most 20 rows, each text at most 120): a bad row is `400` and the stored list stays. The replace is one `$transaction` (delete, insert in order, read back).
- **Profile:** returns `title`, `bio`, `hiredAt`, `education` (all rows, family included, FR .4) and `employeeCode` for every row but family. `PATCH` ignores `education`; `TEACHER_SELF_FIELDS` is now `title, bio, education, teacherSince, officeHours, acceptsParentMessages` plus the private four.
- The controller's `fullName` no longer prints `null` for a missing middle or mother name.

**Web** (`apps/web-dashboard/src/app/teachers/`):
- `teacher-form.ts` is rewritten after the student form: six numbered sections, side menu (*Completo*, *Falta*, *Opcional*, *Restringido*), sticky bar with the unsaved count, *Cancelar* and *Guardar cambios*, a `canDeactivate` guard (`teacher-form-leave.ts`) and `beforeunload`. The rules are in `teacher-form-state.ts`.
- Saving sends only changed fields: `PATCH /teachers` for the record, `PUT …/education` if the list changed, `PUT …/private` for section 6, only for a caller who can read it. A new teacher is created with `POST` (private details flat, as the API requires) and then office hours and the education list.
- The bio counter turns `text-error` over 280 and saving is disabled (also for office hours over 120 and a bad education row).
- *Rol* select: options the caller can't assign are disabled with a short reason (*"Tiene permisos que tú no tienes."*, from `assignable`/`reason`). On one's own record (`viewer === 'self'`) the role is read-only with *"No puedes cambiar tu propio rol."* and is never sent; `roleId` is sent only when changed.
- *Rol* select: option label *"Coordinación · +2 permisos"*, and below it the chosen role's description and the list of what each role adds.
- Self mode: no section 5, sections renumbered 1 to 5, the names, gender, cédula and birth date are disabled with *"Pide el cambio a RR. HH."*; title, bio, education, teaching since, office hours and the private four stay editable. S04 will move this to `/profile/teacher`.
- Profile: the header reads *"{title} {full name}"*, *Sobre mí* lists *Formación* (*"Licenciatura en Matemáticas, 2015"*, institution below), *Datos laborales* shows *Código*.

**Decisions and gaps**
- *Admin* is not a fifth menu state: section 5 is plainly editable for the admin and absent for the teacher, so the four states of the spec are enough.
- No link to *Roles y permisos*: the web dashboard has no roles route (the page lives in the platform admin app), so the form names it in text only.
- Not built (not in the slice's rules): *Grupo consejero* in section 5 (the homeroom group is set from the group) and adding subjects in section 3 (they show read-only).
- Admin permissions: the seeded `ORG_ADMIN` role is created with `ALL_PERMISSIONS` (and `SYSADMIN` too); there is no seeded `ADMIN` role. Their stored rows can lag the enum (e.g. `add-store-permissions.ts` gives `TEACHER` `VIEW_STORE` but admins only `MANAGE_STORE`), so the escalation check treats callers whose role gets `PermissionsGuard`'s bypass as holding every permission, through the guard's own exported `hasPermissionBypass`. Every other caller is checked against their `request.user.permissions`. The self-role-change guard applies to admins too.
- Create without a `roleId` assigns the seeded `TEACHER` role, so the escalation check applies to it too. An update that sends the teacher's current `roleId` is no change: it passes the checks and writes no role.
- `bio` is cut with `char_length` (characters); the API counts UTF-16 units, so a bio with emoji may count a little differently in the two.
