# PPL-002-S05 — Learning supports

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.12 (and the *Apoyos de aprendizaje* card of .5) |
| **Status** | Ready for review (#201) |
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
- [x] Prisma migration: `accommodations String @default("")`
- [x] Nest (`students`): `supports` section, field dropping, write guard, length
- [x] Angular UI: form section 7; Resumen card
- [x] Tests: rows × read/write, length, form section state

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)
- Migration `20261215120000_ppl002_learning_supports` adds `students.accommodations TEXT NOT NULL DEFAULT ''`; checked with `prisma migrate diff --from-schema`.
- `supports` joins the `sections` map: admin `edit`, teacher `view` (also the homeroom teacher and any permission upgrade), guardian `view`, staff `none`, self `none`.
- The field is selected in `findOne` only for `view` or `edit`. `update` returns the row with `accommodations` removed when the caller's `supports` is `none`, and `create` does the same for non-admins.
- Write guard: `update` throws 403 (`STUDENT_DENIED`) before writing when the body carries `accommodations` and `supports` is not `edit`. `create` has no row, so it applies the admin rule (`ORG_ADMIN`/`ADMIN`/`SYSADMIN`) and throws 403 for anyone else who sends the field.
- Length: `@MaxLength(2000)` and trim on `CreateStudentInput` (and so on `UpdateStudentInput`); the service trims again. Clearing with `''` is allowed.
- Form: section 7 is *Restringido* unless the caller can edit (edit mode: `sections.supports === 'edit'`; create: `Auth.isAdmin`). The field is then never sent. The textarea also uses the signal-forms `maxLength` validator (a `maxlength` attribute is refused on `[formField]`).
- Resumen: the card shows for `view`/`edit` rows when there is text; when empty only admins see *Sin apoyos registrados* with *Editar*.
- `libs/auth` `UserStudent` entity gained `accommodations` (it implements the Prisma payload).
- Not covered by a test: a successful admin `POST /students` carrying the field (the create path needs heavy mocks); the field is covered through the 403 and length checks.

