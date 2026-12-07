# PPL-002-S03 — Emergency contacts list

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.10 · BR-PPL-002.2 (emergency contact), .5 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-002-S03-emergency-contacts` (stacked on S02, #197) |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As an admin, I list who to call for a student in order, up to five people. Teachers see the same list for trips and emergencies."

## Rules
- **The list:** 1 to 5 contacts, in call order. Each has a name, a relationship and a phone. Name and phone are required.
- **Validation:**
  - No contacts: `400 Agrega al menos un contacto de emergencia.`
  - More than five: `400`.
- **Replacing the list:** `PUT /students/:id/emergency-contacts` replaces the whole list in one transaction.
  - It's for admins and staff with `MANAGE_STUDENTS` in the student's organization (PPL-001 *Edit*).
  - Teachers, guardians and students are refused. Guardians request changes in S07.
- **Create:** a new student needs at least one contact (BR .2).
- **Who sees the list on the profile:** the PPL-001 rows admin, staff, teacher and guardian. The student doesn't.
- **Migration:**
  - Each student's current single contact becomes priority 1.
  - The old columns stop being used and will be dropped in a later migration.
- **CSV import:** the existing contact columns map to priority 1.

## Acceptance criteria
```gherkin
Scenario: ordered contacts
  When an admin adds Ana Pérez (Madre) and Rosa Pérez (Abuela) and moves Rosa up
  Then the profile lists 1 Rosa Pérez, 2 Ana Pérez

Scenario: at least one
  When an admin removes the last contact and saves
  Then the API responds 400 "Agrega al menos un contacto de emergencia."

Scenario: copy from a guardian
  Given guardian Ana Pérez is linked to the student
  When the admin chooses "Copiar de un acudiente" → Ana Pérez
  Then a row with her name, relationship and phone is added

Scenario: teacher view
  When the student's course teacher opens the profile
  Then they see the numbered list and can't edit it
```

## Layers touched
- [ ] Prisma migration: `EmergencyContact`, copy from the single fields
- [ ] Nest (`students`): replace endpoint, create rule, profile list, import mapping
- [ ] Angular UI: list editor in form section 5; profile card
- [ ] Tests: permissions × organization, 1–5 rule, atomic replace, rows

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)
- **Migration** `20261213120000_ppl002_emergency_contacts`: each student's single contact becomes priority 1. A contact with only a name or only a phone is copied as is and shows *Falta* in the form until completed.
- **Edit rule** (follows S02's changed-fields decision):
  - An edit that doesn't touch the contacts saves even when the list is empty or incomplete, and *Falta* stays as a warning.
  - Editing the list into an incomplete state is refused before anything is sent.
  - Create always needs one complete contact.
- **Saving:** the form saves the record first, then the list through `PUT /students/:id/emergency-contacts`. If only the list fails, the toast says so and the record stays saved.
- **Old columns** remain in the database and will be dropped in a later migration.
