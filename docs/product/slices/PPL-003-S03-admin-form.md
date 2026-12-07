# PPL-003-S03 — Title, education, employee code, hire date + sectioned admin form

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.9 (and the S03 parts of .1, .4, .7) · BR-PPL-003.1, .3, .4 |
| **Status** | In progress |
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
- [ ] Prisma migration: title, employeeCode (unique per organization), bio, hiredAt, optional names, `TeacherEducation`, bio truncation report
- [ ] Nest (`teachers`): fields, education endpoint, role validation, 409, limits
- [ ] Angular UI: sectioned admin form; profile title, Formación and Código
- [ ] Tests: unique code per organization, limits, role validation, education access, migration

## Out of scope for this slice
- The dedicated self form `/profile/teacher` and *Ver como familia* (S04); load stats (S05).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
