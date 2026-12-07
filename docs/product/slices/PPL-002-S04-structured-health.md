# PPL-002-S04 — Structured health record + classroom alerts strip

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.2, .11 · BR-PPL-002.7 |
| **Status** | In progress |
| **Branch** | `claude/PPL-002-S04-structured-health` (stacked on S03, #198) |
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
- [ ] Prisma migration: `StudentHealth`, `StudentHealthItem`, enums, copy from the old columns
- [ ] Nest (`students`): health GET/PUT, plan upload and URL, alerts in the profile
- [ ] Angular UI: Salud section editor; alert strip; Salud card in Resumen
- [ ] Tests: rows × access, alerts filtering, cross-organization, migration

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
