# PPL-002-S02 — Identity and enrollment fields + sectioned form

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.6, .7, .8 · BR-PPL-002.1, .2, .3 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-002-S02-identity-enrollment-form` (stacked on S01, #196) |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As an admin, I fill in a student record section by section and see what's missing at a glance. Each student gets a school code, and I can record how they like to be called."

## Rules
- **Optional fields:** middle name, maternal surname and student phone are optional. The phone hint reads *"Déjalo vacío en PK y primaria."*
- **Preferred name:** optional. The profile shows *"Le dicen “{nombre}”"*.
- **Student code `ALU-{year}-{sequence}`** (BR .1):
  - It's generated when the record is created and is read-only afterwards.
  - There is one sequence per organization, so a transfer between its schools keeps the code. Numbers are never reused.
  - Existing students are backfilled in creation order, using the year each was created.
- **Enrollment date** is recorded on the record.
- **Required on save** (BR .2): first name, paternal surname, cédula, birth date, gender, study plan, and group unless the student is a candidate.
  - The API returns `400` with the list of missing fields.
  - The form marks the section *Falta* and the fields.
  - One emergency contact becomes required with the list in S03.
- **Login access** is created from the form's checkbox through the existing passwordless flow. PK students can't have it (BR .3): the API responds `400 Los estudiantes de PK no tienen acceso propio.`
- **Form layout:** numbered sections with a side menu (*Completo*, *Falta*, *Restringido*, *Opcional*) and a bottom bar with the unsaved-change count, *Cancelar* and *Guardar cambios*.
  - Leaving with unsaved changes asks for confirmation.
  - Sections in this slice: Foto, Identidad, Matrícula, Familia, Emergencia, Salud. Apoyos comes in S05.

## Acceptance criteria
```gherkin
Scenario: create assigns a code
  Given organization O's last student code is ALU-2026-0141
  When an admin creates a student in O
  Then the student's code is ALU-2026-0142 and the field is read-only

Scenario: missing required fields
  When an admin saves without a cédula or birth date
  Then the API responds 400 listing documentId and birthDate
  And Identidad shows "Falta" in the menu with both fields marked

Scenario: PK student access
  Given a student in a PK level
  Then "Crear acceso a Skooltrak" is disabled
  And the API refuses attach-user with "Los estudiantes de PK no tienen acceso propio."

Scenario: unsaved changes
  Given the admin changed 3 fields
  Then the bar reads "3 cambios sin guardar"
  When they try to leave the page
  Then they're asked to confirm
```

## Layers touched
- [ ] Prisma migration: `preferredName`, `studentCode` (+ per-organization sequence, backfill), `enrolledAt`; optional `middleName`, `motherName`, `phone`
- [ ] Nest (`students`): code generation, required fields, PK rule
- [ ] Angular UI: sectioned form, profile header and Datos personales
- [ ] Tests: code format and concurrency, required fields, PK, section states

## Out of scope for this slice
- Emergency list (S03), structured health (S04), learning supports (S05), household (S06), change requests (S07).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)
- **Code:** the sequence is per organization across years. Only the year part changes: `ALU-2026-0142` is followed by `ALU-2027-0143`.
  - It's an atomic upsert. When an organization has no sequence row yet, it starts at the student count + 1.
  - The backfill was checked on in-memory Postgres with sample rows.
- **PK** is detected from the group's study plan and degree names: `PK`, `Pre-K`, `Prekinder`, `Pre-Kínder`, ignoring case and accents. `Kínder` and `Kinder` count as PK too, as a whole word, so `Kinder 2` matches but `Kinderland Academy` and `Kindergarten` don't (decided 2026-12-07). The server is the authority.
- **Required fields:**
  - The study plan comes from the group, so the API requires the group (unless the student is a candidate).
  - **On create**, every required field is checked.
  - **On update**, only the fields the request carries are checked (decided 2026-12-07):
    - Clearing a required field (an empty `documentId`, say) answers `400`; a field the request leaves out isn't checked, even if it's empty in the database. So an incomplete legacy record saves when other fields change.
    - The group goes with the status: if the request touches either, that pair is checked, with the stored value standing in for the one it doesn't carry. Changing the status to anything but `CANDIDATE` while the group is empty answers `400` with `classGroupId`.
  - CSV import keeps its own validation.
- **Form:**
  - The Familia section lists the linked guardians read-only and links to the parents page; the old form had no guardian-linking UI to move.
  - **Client rule:** on create the form blocks on every required field. On edit it blocks only on fields the user changed or cleared, and on the plan and group when the status, plan or group changed (unless the student is a candidate). What a legacy record lacks stays a warning: the section reads *Falta* and the field is flagged, but saving other changes is allowed. An update sends only the changed fields, so the server checks just those.
  - Health is locked unless the caller has full health access, and its fields are then never sent.
- **Logging:** `StudentsService.create` no longer logs the student payload (names, document, health and emergency data). After the create it logs only `Student {id} created in organization {organizationId}`. `update` and the CSV import never logged payloads; their remaining logs carry an email address or an error object only.
