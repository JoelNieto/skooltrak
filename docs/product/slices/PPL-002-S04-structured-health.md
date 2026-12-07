# PPL-002-S04 — Structured health record + classroom alerts strip

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.2, .11 · BR-PPL-002.7 |
| **Status** | Built, pending review |
| **Branch** | `claude/PPL-002-S04-structured-health` (stacked on S03, #198) · PR #199 |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As an admin or nurse, I record a student's allergies and conditions with a severity and choose which the classroom should know about. As a teacher, I see those alerts at the top of the profile and can open the emergency plan."

## Rules
- **Record** (`StudentHealth`, one per student): blood type, free-text medications and an optional emergency-plan file (PDF, JPG or PNG, at most 10 MB).
- **Items** (`StudentHealthItem`): kind (*Alergia* or *Condición*), name, severity (*Leve*, *Moderada*, *Severa*) and *Mostrar en el aula*.
- **Reading and editing the full record:** `GET` and `PUT /students/:id/health` need full health access as PPL-001 decides: admin, guardian, or a role with `VIEW_STUDENT_HEALTH`.
  - The PUT is for admins and roles with `VIEW_STUDENT_HEALTH`.
  - Guardians read it and request changes in S07.
- **Classroom alerts** (BR .7): the profile's `health` section `alerts` returns only the items with *Mostrar en el aula*, as name and severity, and nothing else from the record.
  - This applies to staff, teachers and the student.
- **Alert strip** (FR .2): under the header, e.g. *"Alergia severa al maní · Asma leve"*. It's absent when there are no alerts.
  - *Ver plan de emergencia* shows when a plan exists, for every viewer with `full` or `alerts` health except the student (*decided 2026-12-07*).
  - The plan opens through a short-lived presigned URL.
- **Form, section 6 Salud:** blood type, the item list (add, remove, severity, *Mostrar en el aula*), medications and the plan upload.
  - Without full health access the section stays locked and nothing is sent, as in S02.
- **Migration:**
  - The old `bloodType` copies to the record.
  - The old `allergies` becomes one *Alergia* item, *Moderada*, shown in the classroom.
  - The old `medicalNotes` becomes one *Condición* item, *Moderada*, not shown in the classroom (*decided 2026-12-07*).
  - The school reviews both. The old columns stop being used.

## Acceptance criteria
```gherkin
Scenario: classroom alert
  Given S has "Maní" (Alergia, Severa, Mostrar en el aula) and "Asma" (Condición, Leve, hidden)
  When S's course teacher opens the profile
  Then the strip reads "Alergia severa al maní"
  And the response has no blood type, medications or "Asma"

Scenario: no permission
  When a staff member without VIEW_STUDENT_HEALTH calls PUT /students/S/health
  Then the API responds 403

Scenario: emergency plan
  Given S has an emergency plan
  When S's course teacher chooses "Ver plan de emergencia"
  Then the plan opens
  And S doesn't see the link on their own profile
```

## Layers touched
- [x] Prisma migration: `StudentHealth`, `StudentHealthItem`, enums, copy from the old columns
- [x] Nest (`students`): health GET/PUT, plan upload and URL, alerts in the profile
- [x] Angular UI: Salud section editor; alert strip; Salud card in Resumen
- [x] Tests: rows × access, alerts filtering, cross-organization, migration

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)
- **Migration** `20261214120000_ppl002_structured_health`: `StudentHealth` (1–1), `StudentHealthItem`, enums `HealthItemKind` and `HealthSeverity`. A record is created for each student with any old health text. `bloodType` is copied, `allergies` becomes one *Alergia* item (Moderada, shown) and `medicalNotes` one *Condición* item (Moderada, hidden), in that order. Checked on PGlite. The old columns stay in the schema, unused.
- **Emergency plan:** its key, name and mime type live on `StudentHealth` (not a `File`), under `student-health/{organizationId}/{studentId}/`, uploaded by presigned PUT (`POST :id/health/plan-upload-url`, PDF/JPG/PNG, ≤ 10 MB signed into the URL). The key goes in `PUT :id/health` as `emergencyPlan` (omitted keeps it, `null` removes it). A replaced or removed object is deleted after the record saves. `GET :id/health/plan-url` returns a 5-minute link for the `full` and `alerts` rows except the student; an admin of another organization, an unrelated teacher and the student get 403, a student without a plan 404.
- **Who writes:** `PUT :id/health` and the upload URL need `VIEW_STUDENT_HEALTH` on the route (admins pass) and a non-guardian row with full health access. Guardians read only. `GET :id/health` is for any row with full health access.
- **Profile:** `health` is `{ alerts, hasEmergencyPlan }` for alerts rows, with the record added for full access. The query itself selects only the shown items, as kind, name and severity. The student's `health` has no `hasEmergencyPlan`.
- **Alerts include `kind`**, not only name and severity, because the strip says *"Alergia severa al maní"*. Allergies get an article by the allergen's ending, with a few feminine exceptions; a condition reads *"Asma leve"*.
- **Reads are logged:** the full record read by staff and opening the plan by anyone but the family write a `health` row to the profile access log.
- **Form:** health is saved after the record and the contacts, through its own endpoint, and the form no longer sends `bloodType`, `allergies` or `medicalNotes`. If only health fails, the record stays saved and the toast says so. A row without a name is refused before anything is sent.
- **Create:** health is **not** accepted by `POST /students`. A new student is created first and health goes with `PUT` after, like the contacts (the page opens at section 6 if that PUT fails).
- **Blood type:** the form offers the eight types, and the API keeps any text up to 12 characters, so migrated or imported values still save.
- **CSV import:** the old `bloodType`, `allergies` and `medicalNotes` columns map into the new record the same way as the migration.
