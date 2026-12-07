# PPL-002-S06 — Household model, migration and *Familia* section

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.9 · BR-PPL-002.4 · open question 5 |
| **Status** | Ready for review (#203) |
| **Branch** | `claude/PPL-002-S06-household` (stacked on S05, #201) |
| **Estimate** | ≤ 4 days |

## User-visible outcome
"As an admin, I record a family's address once and every sibling shows it, across all our schools. When I add a student I pick their family instead of typing the address again."

## Rules
- **Household:**
  - Belongs to the organization.
  - Has a name (*"Familia Castillo Pérez"*), an address and a home phone.
  - Each student belongs to exactly one household.
  - Guardians may also belong to one (`Parent.householdId`, optional).
  - FIN-001's `FamilyAccount` gains an optional `householdId`.
- **Address:**
  - The student's address and home phone are the household's. Changing them changes them for every sibling.
  - The old `Student.address` stops being written.
- **Access:** follows the PPL-001 row *Family address and phones*.
  - Admins edit; staff with `MANAGE_STUDENTS` view; the student views; teachers don't see it.
  - Guardians view and request changes in S07.
  - The household appears in the profile only where the `contact` section is `full`.
- **Siblings:** the Familia section lists the household's other students in every school of the organization, with name, school and group, linked to their profiles.
  - Each sibling is visible only to callers who could open that sibling's profile.
- **Create** (BR .4): a new student needs a household, either an existing one or a new one with a name and an address.
  - Missing household: `400 Asigna un hogar al estudiante.`
  - The picker searches households by name, guardian or sibling within the organization.
- **Edit:** an admin can move a student to another household or edit the household's address and phone.
  - Following the S02 changed-fields rule, the household is checked only when the request changes it.
- **Guardians:** the Familia section lists linked guardians as today. *Vincular acudiente existente* and *Desvincular* use the guardian–student link.
  - *Agregar acudiente nuevo* opens the existing parent form.
  - *Invitar* is left out while there's no guardian invite flow.
- **Migration:**
  - Students linked through a family account or a shared guardian form one household. The grouping is transitive, across schools of the same organization.
  - A student with neither gets a household of their own.
  - **Name:** *"Familia {fatherName} {motherName}"* of the household's first student.
  - **Address:** the most recently updated sibling's non-empty address (*decided 2026-12-07*). When the siblings' addresses differ, the household is flagged *Revisar dirección* for the school.
  - Each family account and guardian points at its group's household.
- **Review flag:** the profile's Familia section and the form show *Revisar dirección*. Saving the household's address clears it.

## Acceptance criteria
```gherkin
Scenario: shared address
  Given Ana and Luis are in household "Familia Castillo Pérez"
  When an admin changes the address on Ana's form
  Then Luis's profile shows the new address

Scenario: create needs a household
  When an admin creates a student without choosing or creating a household
  Then the API responds 400 "Asigna un hogar al estudiante."

Scenario: siblings across schools
  Given Ana is in school A and Luis in school B of the same organization
  Then Ana's Familia section lists Luis with school B

Scenario: migration with different addresses
  Given siblings stored "Calle 1" (updated earlier) and "Calle 2" (updated later)
  Then their household's address is "Calle 2" and it is flagged "Revisar dirección"

Scenario: other organization
  When an admin of another organization requests GET /households/H
  Then the API responds 404
```

## Layers touched
- [x] Prisma migration: `Household`, `householdId` on `Student`, `Parent` and `FamilyAccount`, grouping backfill
- [x] Nest (`households`, `students`): get, update, search, create; student assignment; profile Familia
- [x] Angular UI: form section 4 Familia (picker, household address, guardians); profile Familia card and tab
- [x] Tests: rows × access, organization scoping, BR .4, migration grouping

## Out of scope for this slice
- Guardian change requests (S07) and guardian invitations.
- Finance changes beyond the new `FamilyAccount.householdId` link.

## Built (2026-12-07)
- `Student.householdId` is NOT NULL: the backfill gives every student a household and the migration fails if one is missed. `Parent.householdId` and `FamilyAccount.householdId` are optional (SET NULL). The student FK is NO ACTION so organization deletes still cascade.
- Backfill: connected components over family-account and guardian links within one organization. Address is the most recently updated sibling's non-empty address; *Revisar dirección* is set when sibling addresses differ (case and spacing ignored). Phone is the most recent non-empty student phone. Verified on PGlite and with `prisma migrate diff --from-schema`.
- Access: admin edits the household; staff, guardian and self view; teacher none. Only admins edit (staff keep View per the matrix). The review flag is visible to the edit row only. Siblings are filtered with a batch equivalent of `resolveAccess` (no N+1). The Familia tab is for admin and staff.
- Guardian link and unlink are open to admin and staff rows.
- Student create needs `householdId` or an inline `household` (`400 Asigna un hogar al estudiante.`); update may change `householdId` for admins (changed-fields rule); `Student.address` is no longer written (kept, deprecated).
- CSV import creates one new household per imported student (no guardian columns to reuse); updates of existing students no longer write address.
- The web has no parent create form, so *Agregar acudiente nuevo* links to `/parents`.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
