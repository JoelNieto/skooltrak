# PPL-002-S01 — New student profile layout on current data

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.1, .3, .4, .5 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-002-S01-profile-layout` |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"Whoever I am, the student profile opens on what I need: a header with the photo, group, status and my actions; four numbers at a glance; and tabs for my role."

## Rules
- **Access:** section visibility stays as PPL-001 decides (rows admin, staff, teacher, guardian, self). The server also decides the tab set and the header actions, and the client doesn't derive roles.
- **Header:**
  - The official photo, full name, age, group and level chips, enrollment status and homeroom teacher.
  - The actions for the viewer's role. An action is shown only if its target exists in the app today.
- **Stats:** `GET /students/:id/summary` has the same access as the profile and returns average, attendance, pending assignments and habits.
  - For a teacher, each stat covers only their own courses and is labelled so (e.g. *"Promedio en Matemáticas"*).
  - Averages use the ASM-001 formula.
- **Tabs** (only those whose content exists today are sent):
  - Admin: Resumen, Académico, Asistencia, Familia, Salud, Documentos, Actividad.
  - Teacher: Resumen, Mi curso, Asistencia, Hábitos.
  - Guardian: Resumen, Académico, Asistencia, Salud, Pagos.
  - Student: Resumen, Mis notas, Asistencia, Horario.
- **Resumen:**
  - Datos personales, Cursos, Familia y acudientes, Contactos de emergencia and Salud.
  - For admins only, also Código de vinculación and Actividad del perfil.
- **Later slices:** fields from S02–S07 (preferred name, student code, emergency list, structured health and alert strip, learning supports, household, change requests) aren't shown yet.

## Acceptance criteria
```gherkin
Scenario: teacher view
  Given teacher T teaches Matemáticas to student S
  When T opens S's profile
  Then the stats read "Promedio en Matemáticas", "Asistencia en tus clases", pending work and T's habit evaluation
  And the tabs are Resumen, Mi curso, Asistencia, Hábitos (those available)
  And Cursos shows only Matemáticas with "Las notas de otros cursos no se muestran a docentes."

Scenario: guardian view
  When S's guardian opens S's profile from Mis hijos
  Then the primary action is "Escribir al consejero" when that flow exists
  And the stats cover all of S's courses

Scenario: stats access
  When an unrelated teacher requests GET /api/v1/students/S/summary
  Then the API responds 403
```

## Layers touched
- [ ] Nest (`students`): summary endpoint, tabs and actions in the profile response
- [ ] Angular UI (`students/student.ts`): header, stats, tabs, Resumen; entry points from Mis hijos and Mi perfil
- [ ] Tests: summary per row and 403s; tabs and actions per row

## Out of scope for this slice
- Every PPL-002 field and section from S02–S07.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)
**Tabs sent:**

| Viewer | Tabs |
|---|---|
| Admin | Resumen, Académico, Asistencia, Salud, Actividad |
| Teacher | Resumen, Mi curso (Académico for a homeroom teacher), Asistencia |
| Guardian | Resumen, Académico, Asistencia, Salud |
| Student | Resumen, Mis notas, Asistencia, Horario |
| Office staff | Resumen, Salud |

**Not sent yet:**
- Familia (S06) and Documentos.
- Pagos: there is no per-student payments view.
- Hábitos for teachers: only a group editor exists.

**Actions:**
- *Mensaje a acudientes* and *Escribir al consejero* open `/communication/direct` without a preselected recipient.
- *Abrir en libreta* opens the gradebook on the teacher's first course with the student.
- *Estado de cuenta* opens the family finances page.
- *Invitar a Skooltrak* is omitted because there is no guardian invite flow.

**Guardian access:** the seeded `PARENT` role holds `VIEW_GRADES` but not `VIEW_STUDENTS`. So the profile, summary and guardian photo routes accept either permission:
- the photo, the batch photo URLs and the proposal upload, propose and *mine* routes;
- the access checks in the services still decide which student a caller may see.

## Decisions (2026-12-07)
- **Teacher attendance scope:** on a student profile, a course teacher's *Asistencia* tab shows only the attendance of their own classes.
  - `GET /attendance/records/by-student/:id` and `GET /attendance/stats/by-student/:id` now take the PPL-001 row and `courseIds` from `StudentsService.resolveAccess` and filter the records by `attendanceSession.courseId`.
  - The homeroom teacher (`grades: 'all'`), admins, the student and linked guardians see everything, as before.
  - A teacher with no tie to the student (neither homeroom nor an active course) gets 403. Before, any teacher of the organization could read these routes.
- **Role permissions source of truth:** the seed script (`prisma/scripts/seed-roles-permissions.ts`) decides the default roles' permissions.
  - `DEFAULT_ROLE_PERMISSIONS` now matches it: `STUDENT` gained `VIEW_SCHOOLS`, `VIEW_TEACHERS` and `VIEW_STUDENTS`.
  - `VIEW_STORE` stays on `TEACHER`, `STUDENT` and `PARENT`: it is not in the seed's permission list, but the store routes require it and `prisma/scripts/add-store-permissions.ts` grants it.
  - `permissions.constants.spec.ts` (libs/auth) parses the seed and fails if the two drift; it skips only `VIEW_STORE` and `MANAGE_STORE`.
