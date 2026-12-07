# PPL-003 — Teacher profile and form

| | |
|---|---|
| **Status** | Draft |
| **Context** | PPL — People (see [capabilities](../capabilities.md#ppl-people)) |
| **Owner** | — |
| **Last updated** | 2026-12-07 (product decisions recorded) |
| **Related** | **Prototype:** [profile as Admin](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherProfile) · [as the teacher](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherAsSelf) · [as a colleague](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherAsColleague) · [as family](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherAsFamily) · [form as Admin](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherForm) · [form as the teacher](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherFormSelf) · Depends on [PPL-001](PPL-001-profile-access-and-photos.md) · [COM-004](COM-004-parent-initiated-messages.md) (office hours, accepts parent messages) · `apps/web-dashboard/src/app/teachers/teacher.ts`, `teacher-form.ts` · `apps/dashboard-backend/src/app/teachers/` |

## 1. Problem & outcome
The teacher page (`teachers/teacher.ts`) has two tabs, *Información Personal* and *Información Académica*, built for admins. Families have no page that tells them who their child's teacher is, how to reach them and when. Colleagues opening it get the teacher's birth date, address, phone and personal email (`GET /teachers/:id` with `TEACHER_PERSONAL_DETAILS`). A teacher can't maintain their own profile: only admins edit it, and COM-004's office hours and "accepts parent messages" live in a separate preferences screen.

When this ships, there is one teacher profile that works as a public card for families (photo, title, bio, education, subjects, office hours, *Enviar mensaje*), a staff directory entry for colleagues, an HR record for admins, and a page the teacher edits themself. Personal details move to a private record only HR and the teacher can read.

**Success metric:** ≥ 70 % of active teachers have a photo, a bio and office hours within one month of S03; zero non-HR reads of teachers' private details (PPL-001 log).

## 2. Personas & access
Section visibility follows the [PPL-001 teacher matrix](PPL-001-profile-access-and-photos.md#2-personas--access).

| Persona | Can | Permission | Scope |
|---|---|---|---|
| Admin | View everything; edit everything; assign subjects, groups and role (custom roles carry any extra permissions) | `MANAGE_TEACHERS` (+ implicit `VIEW_STAFF_PRIVATE`) | Organization |
| The teacher | View their profile; edit photo, title, bio, education, office hours, accepts parent messages, phone, personal email, address | — (self) | Self |
| Colleague | View the public profile, work email, employee code, hire date, and the birthday if the teacher shares it | `VIEW_TEACHERS` | Organization |
| Guardian / student | View the public profile and only the courses shared with their children / themselves; message the teacher | — (relationship, BR-PPL-001.3) | Linked courses |

## 3. Functional requirements

### A. Profile page
- **FR-PPL-003.1** — The header shows the photo, *"{title} {full name}"*, *"Docente de {subjects} · Enseña desde {year}"*, subject chips, homeroom group chip and *Recibe mensajes de familias* when parent messages are on. Actions: Admin *Editar perfil*, *Ver horario*, *Asignar cursos*; the teacher *Editar mi perfil*, *Ver como familia*; colleague *Enviar mensaje*, *Ver horario*; family *Enviar mensaje* (COM-004 FR .1–.2; hidden when the teacher turned parent messages off).
- **FR-PPL-003.2** — An office-hours strip shows *"Horario de atención: {officeHours}"* when set.
- **FR-PPL-003.3** — Admins and the teacher see load stats: weekly hours, courses, students, submissions to grade.
- **FR-PPL-003.4** — *Sobre mí* shows the bio and education. *Cursos y grupos* lists courses with student counts and days; for family, only courses shared with their children (*"Con tu familia"*, *"Solo ves los cursos que la docente da a tus hijos."*).
- **FR-PPL-003.5** — *Contacto*: work email for staff; for family, *"Escríbele por Skooltrak. Los datos personales del personal docente no se comparten."*
- **FR-PPL-003.6** — *Datos personales* (marked *Privado*): full for admins and the teacher; colleagues see only the birthday (day and month), and only when the teacher turned on **"Mostrar mi cumpleaños a mis colegas"** (off by default, BR .6); absent for family.
- **FR-PPL-003.7** — *Datos laborales*: employee code, hire date and role — for admins, the teacher and colleagues (role for admins only).
- **FR-PPL-003.8** — *Ver como familia* lets the teacher preview their profile as a guardian sees it.

### B. Form
- **FR-PPL-003.9** — Admin form, numbered sections with a progress menu and bottom bar: 1 Foto, 2 Identidad (title, names, gender), 3 Perfil público (bio ≤ 280 with counter, subjects, education list, teaching since), 4 Comunicación (office hours ≤ 120, *Las familias pueden iniciar conversaciones*), 5 Asignación y acceso (work email = login, employee code, hire date, homeroom group, and **role**: a select of `TEACHER` and the organization's custom roles, each option listing the permissions it adds over `TEACHER`, with a link to *Roles y permisos*), 6 Datos privados.
- **FR-PPL-003.10** — Self form (`/profile/teacher`): the same sections without *Asignación y acceso*, plus the **"Mostrar mi cumpleaños a mis colegas"** switch in *Datos privados*; legal name, gender, cédula and birth date are read-only with *"Pide el cambio a RR. HH."*; subjects are read-only with *"Las materias las asigna Administración."*
- **FR-PPL-003.11** — Office hours and *accepts parent messages* edited here are the same values COM-004 uses (`Teacher.officeHours`, `Teacher.acceptsParentMessages`); the COM-004 preferences screen links here.

## 4. Business rules
- **BR-PPL-003.1** — Bio ≤ 280 characters; office hours ≤ 120 (COM-004 FR .6). Violation: counter turns to `danger`, save disabled; API `400`.
- **BR-PPL-003.2** — A teacher's self-update may only change: `photoKey`, `title`, `bio`, `education`, `teacherSince`, `officeHours`, `acceptsParentMessages`, and in `TeacherPrivate` `phoneNumber`, `personalEmail`, `address`, `shareBirthday`. Any other field in a self-update: `403` *"Este dato lo cambia Administración."*
- **BR-PPL-003.3** — `employeeCode` unique per organization. Violation: `409` *"Ese código ya está en uso."*
- **BR-PPL-003.4** — There are no per-user permission grants. A teacher who needs more (e.g. health access) is given a custom role of the organization; the form never edits a role's permissions. Only roles of the caller's organization (or seeded roles) are offered; any other `roleId`: `400`.
- **BR-PPL-003.5** — Private details are never part of the default `Teacher` select; only the profile read for admins/self (PPL-001 BR .1) joins `TeacherPrivate`.
- **BR-PPL-003.6** — `shareBirthday` is `false` for every teacher until they turn it on. When off, colleagues' reads omit the birthday entirely. Only the teacher can change it: admins, `MANAGE_TEACHERS` and `VIEW_STAFF_PRIVATE` holders who send it get `403` *Solo la docente puede cambiar esta opción.*

## 5. Data
- `Teacher`: add `title String?` (`Prof.`, `Lic.`, `Mgtr.`, `Dr.`, `Dra.`), `employeeCode String?`, `photoKey` (PPL-001); rename `about` → `bio` (≤ 280); rename `memberSince` → `hiredAt`; make `middleName`, `motherName` optional.
- New `TeacherEducation`: `teacherId`, `degree`, `institution`, `year`.
- New `TeacherPrivate` (1–1): `documentId`, `birthDate`, `address`, `phoneNumber`, `personalEmail` — moved out of `Teacher` — plus `shareBirthday Boolean @default(false)`.
- Migration: copy the five personal columns into `TeacherPrivate`, then drop them from `Teacher`; `about` truncated to 280 with a report of truncated rows.
- Tenancy: every read and write is filtered by `organizationId`.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/teachers/:id` | Profile (sections per PPL-001) | PPL-001 | .1–.7 |
| `GET /api/v1/teachers/:id/summary` | Load stats | admin or self | .3 |
| `PATCH /api/v1/teachers` | Admin update (all sections) | `MANAGE_TEACHERS` | .9 |
| `GET` · `PATCH /api/v1/teachers/me` | Self read / update (BR .2) | self | .10, .11 |
| `PUT /api/v1/teachers/:id/education` | Replace education list | admin or self | .9, .10 |
| `GET` · `PUT /api/v1/teachers/:id/private` | Private details | `VIEW_STAFF_PRIVATE` or self | .6, .9, .10 |

## 7. UX
- Prototype boards linked in the header. Routes: `/teachers/:id`, `/teachers/:id/edit` (admin), new `/profile/teacher` (self); families reach the profile from a course page, *Docentes de {hijo}* and *Nuevo mensaje*.
- Components: `libs/ui` only; chips for subjects; repeatable rows for education.
- States: no photo (initials) · no bio (*"Aún no ha escrito su presentación."* for family; *Agregar* for self) · parent messages off (no *Enviar mensaje*) · `403`.

## 8. Non-functional
- Privacy: staff personal data handled per PPL-001 (log, permission).
- Accessibility and mobile as PPL-002 §8.

## 9. Out of scope
- Staff other than teachers (office staff profiles) — follow-up once STAFF has a record model.
- Timetable editing from the profile (*Ver horario* links to the existing schedule).
- HR documents (contracts, certificates).

## 10. Open questions
- [x] **1.** Families see education → *decided 2026-12-07:* yes (FR .4).
- [x] **2.** Extra permissions → *decided 2026-12-07:* custom roles only; `User.roleId` stays a single role (FR .9, BR .4).
- [x] **3.** Colleagues' view of the birthday → *decided 2026-12-07:* visible to colleagues only when the teacher opts in (FR .6, BR .6).

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| PPL-003-S01 | Move personal details to `TeacherPrivate`; colleague and family reads scoped | .5, .6 | In review (#207) |
| PPL-003-S02 | New profile layout (header, office hours, Sobre mí, courses scoped for family) | .1, .2, .4, .7 | In progress |
| PPL-003-S03 | Title, education, employee code, hire date + sectioned admin form | .9 | Proposed |
| PPL-003-S04 | Teacher self-edit form and *Ver como familia* | .8, .10, .11 | Proposed |
| PPL-003-S05 | Load stats for admin and self | .3 | Proposed |
