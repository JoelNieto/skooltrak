# PPL-002-S05 — Learning supports

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.12 (and the *Apoyos de aprendizaje* card of .5) |
| **Status** | In progress |
| **Branch** | `claude/PPL-002-S05-learning-supports` (stacked on S04, #199) |
| **Estimate** | ≤ 1 day |

## User-visible outcome
"As an admin, I write down the concrete classroom actions a student needs. As their teacher, I read them on the profile before class."

## Rules
- **Field:** `Student.accommodations`, free text, empty by default. It's saved with the record through `POST` and `PATCH /students`.
  - At most 2,000 characters; longer text gets `400`.
- **Access** (PPL-001 matrix, *Learning supports* row):

  | Row | Access |
  |---|---|
  | Admin | Edit |
  | Teacher of the student | View |
  | Guardian | View |
  | Staff with `MANAGE_STUDENTS` | None |
  | The student | None (open question 4, *decided 2026-12-07*) |

  - A new `supports` key in the profile's `sections` map (`edit`, `view` or `none`) decides access.
  - The field is absent from responses for `none`.
  - A request from a row without `edit` that carries the field gets `403`, and nothing is written.
- **Form:** section 7 *Apoyos de aprendizaje* is a labelled textarea with the helper *"Escribe acciones concretas, no diagnósticos."*
  - The section is *Opcional*. For a caller without `edit` it shows *Restringido*, and the field is never sent.
- **Profile:** in *Resumen*, an *Apoyos de aprendizaje* card shows the text for rows with `view` or `edit`. When the text is empty, admins see *"Sin apoyos registrados"* with *Editar*, and other rows don't see the card.

## Acceptance criteria
```gherkin
Scenario: teacher reads supports
  Given S's supports read "Sentarla cerca de la pizarra"
  When S's course teacher opens the profile
  Then Resumen shows "Apoyos de aprendizaje" with that text

Scenario: hidden from the student and office staff
  When S opens their own profile, or a staff member with MANAGE_STUDENTS opens it
  Then the response has no accommodations field

Scenario: staff can't write it
  When a staff member with MANAGE_STUDENTS sends accommodations in PATCH /students
  Then the API responds 403
```

## Layers touched
- [ ] Prisma migration: `accommodations String @default("")`
- [ ] Nest (`students`): `supports` section, field dropping, write guard, length
- [ ] Angular UI: form section 7; Resumen card
- [ ] Tests: rows × read/write, length, form section state

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
