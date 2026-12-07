# PPL-003-S02 — New teacher profile layout

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.1, .2, .4, .7 |
| **Status** | Ready for review (#208) |
| **Branch** | `claude/PPL-003-S02-teacher-profile-layout` |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As a guardian, I open my child's teacher and see who they are, what they teach my child, when they're available and how to write to them. As an admin or colleague, I see the same card with the work details I need."

## Rules
- **Access:** sections stay as PPL-001 and PPL-003-S01 decide (rows admin, self, colleague, family). The server also sends the header actions, and the client doesn't derive roles.
- **Header:**
  - The photo with a caption per row.
  - *"{full name}"* (the title arrives in S03).
  - *"Docente de {subjects} · Enseña desde {teacherSince}"*, with each part omitted when empty.
  - Chips: one per subject; *"Consejera/o de {grupo}"* for each homeroom group; *Recibe mensajes de familias* when parent messages are on.
- **Actions**, sent by the server. An action is shown only if its target exists in the app today.

  | Row | Actions |
  |---|---|
  | Admin | *Editar perfil*, *Ver horario*, *Asignar cursos* |
  | Teacher (self) | *Editar mi perfil*, *Ver como familia* (S04) |
  | Colleague | *Enviar mensaje*, *Ver horario* |
  | Family | *Enviar mensaje* (COM-004), omitted when the teacher turned parent messages off |

- **Office hours** (FR .2): a strip *"Horario de atención: {officeHours}"*, shown only when set.
- **Sobre mí** (FR .4): shows the bio, from today's `about`.
  - When it's empty, family see *"Aún no ha escrito su presentación."* and the teacher sees *Agregar*.
  - Education comes in S03.
- **Cursos y grupos** (FR .4): each course shows *"{materia} · {grupo}"* with its student count and class days from the schedule.
  - Each homeroom group appears as *"Consejería · {grupo}"*.
  - **Family:** the card is titled *Con tu familia* and lists only the courses the teacher gives to the caller's children (or the student), each marked *"Curso de {hijo}"*. A note reads *"Solo ves los cursos que la docente da a tus hijos."*
- **Contacto** (FR .5, from S01): the work email for staff; the Skooltrak message line for family.
- **Datos personales** (FR .6, from S01): marked *Privado*, with the note for the row.
- **Datos laborales** (FR .7):
  - *En la escuela* shows the hire date (today's `memberSince`) to admins, the teacher and colleagues.
  - *Rol y permisos* is for admins only. It shows the role's name and, for a custom role, the permissions it adds over `TEACHER`.
  - The employee code comes in S03.
- **Load stats** (FR .3) come in S05.
- **Entry points:** families reach the profile from a course page and from *Docentes de {hijo}* where those exist. Colleagues and admins reach it from *Docentes*.

## Acceptance criteria
```gherkin
Scenario: guardian view
  Given teacher T teaches Matemáticas 7° A, where guardian G's child Valeria studies, and Física 9° A
  When G opens T's profile
  Then "Con tu familia" lists only "Matemáticas · 7° A" marked "Curso de Valeria"
  And the actions are "Enviar mensaje" only

Scenario: parent messages off
  Given T turned parent messages off
  Then G sees no "Enviar mensaje" and no "Recibe mensajes de familias" chip

Scenario: colleague view
  When colleague C opens T's profile
  Then C sees all of T's courses, the work email and "En la escuela"
  And C sees no "Rol y permisos"

Scenario: office hours
  Given T's office hours are "martes y jueves, 2:00–3:00 pm"
  Then every viewer sees "Horario de atención: martes y jueves, 2:00–3:00 pm"
```

## Layers touched
- [x] Nest (`teachers`): actions in the profile response, course counts and days, family course scoping kept, role summary for admins
- [x] Angular UI (`teachers/teacher.ts`): header, office-hours strip, Sobre mí, Cursos y grupos, Contacto, Datos personales, Datos laborales
- [x] Tests: actions per row, family course scoping, parent-messages-off, role for admins only

## Out of scope for this slice
- Title, education and employee code (S03); the self form and *Ver como familia* (S04); load stats (S05).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated

## Built (2026-12-07)

**Backend** (`apps/dashboard-backend/src/app/teachers/`): `GET /teachers/:id` now also returns `viewer` (the row), `actions`, `courseRows`, `classGroups[].studentCount` and, for the admin row only, `roleSummary`. The decisions live in `teacher-profile-layout.ts` (pure); `findProfile` only reads.

- **Actions, only where the target exists today:**
  - Sent: *Editar perfil* (admin and `MANAGE_TEACHERS` holders) and *Editar mi perfil* (the teacher), both to `/teachers/:id/edit`; *Enviar mensaje* for family, to `/communication/direct` (the guardian picks the child and the teacher there, COM-004). Family gets it only with `COMMUNICATION_DIRECT` and when `acceptsParentMessages` is on, so a student never sees it.
  - Omitted *Ver horario* (admin, colleague): the app's schedules are the caller's own (`/teacher/schedule`, `/student/schedule`); there is no view of another teacher's schedule.
  - Omitted *Asignar cursos* (admin): the teacher is set per course in Administración, with no per-teacher assignment screen to link.
  - Omitted *Enviar mensaje* for colleagues: direct messages are staff to guardians, so there is no colleague-to-colleague conversation to open. A plain colleague therefore gets no actions.
  - Omitted *Ver como familia*: S04.
- **Course rows:** one row per course and group, with the student count and class days. They come from the teacher query itself (`courses` with its active roster and non-recess `weeklySchedules`), so there is no N+1. The group is the students' own group, because courses have no group link; a course nobody takes yet is one row without a group. Days are weekday codes, formatted by the page (*lun, mié, vie*).
- **Family scoping:** rows come from the guardian's own children's enrollments (already read for BR-PPL-001.3), one row per course and group with the child's first name; family receive no class sizes or roster, and the homeroom group's count is `null` for them.
- **Role summary (admin row only):** the role is selected only for the admin row, and moved out of `user` into `roleSummary { name, custom, extraPermissions }`. Extras are the role's permissions that `DEFAULT_ROLE_PERMISSIONS.TEACHER` does not have; a seeded `TEACHER` role has none (*sin permisos extra*). They are shown as permission ids.
- `courses` keeps its old shape (`id`, `name`, plus `shortName`) for other readers.

**Web** (`apps/web-dashboard/src/app/teachers/`): `teacher.ts` is rewritten (header card, office-hours strip, two columns that wrap below 640px, 44px targets); the text rules are pure functions in `teacher-layout.ts`. The S01 *Privado* behaviour is kept: a colleague sees *Cumpleaños* only when shared, family see no *Datos personales* or *Datos laborales*. The old tabs are gone. The *Contacto* toggle for the teacher is not inline (S04 owns editing).

- **Entry points:** *Docentes* list and the course page header already linked to the profile. The course *Participantes* list did not; its teacher names now link when the caller has `VIEW_TEACHERS`. There is no *Docentes de {hijo}* list in the app, so nothing to link from.
- The header title is the full name; the title ("Mtra.") comes in S03.
