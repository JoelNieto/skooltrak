# PPL-002 — Student profile and form

| | |
|---|---|
| **Status** | Draft |
| **Context** | PPL — People (see [capabilities](../capabilities.md#ppl-people)) |
| **Owner** | — |
| **Last updated** | 2026-12-07 (product decisions recorded) |
| **Related** | **Prototype:** [profile as Admin](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentProfile) · [as Teacher](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentAsTeacher) · [as Guardian](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentAsParent) · [as Student](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentAsStudent) · [form as Admin](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentForm) · [form without health permission](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentFormStaff) · Depends on [PPL-001](PPL-001-profile-access-and-photos.md) (access matrix, photos) · [FIN-001](FIN-001-financing-module.md) (family account) · `apps/web-dashboard/src/app/students/student.ts`, `student-form.ts` · `Student` in `prisma/schema.prisma` |

## 1. Problem & outcome
The student page (`students/student.ts`) is an admin page that everyone shares: four tabs (*Información Personal*, *Información Médica*, *Cursos*, *Asistencia*) of raw fields, with no summary of how the student is doing and no notion of who is looking. The form (`student-form.ts`) is one long list of five blocks that mirrors the table columns. Several fields don't fit real students: `middleName`, `motherName`, `phone` and `address` are required, so PK children get a fake phone and every sibling has their own copy of the family address. Health is three free-text strings, and there is one emergency contact.

When this ships, the profile opens on a header (photo, name, preferred name, group, status, student code, role-specific actions), a health-alert strip, four summary stats and tabs chosen per role. The form is split into seven numbered sections with a progress menu, the data model fits PK to 12°, and health and emergency contacts are structured so the classroom gets only what it needs.

**Success metric:** median time for an admin to create a complete student record (all required sections) drops below 4 minutes; teachers' student-profile visits that end in a "message guardians" action are measurable (baseline after S01).

## 2. Personas & access
Section visibility follows the [PPL-001 student matrix](PPL-001-profile-access-and-photos.md#2-personas--access).

| Persona | Can | Permission | Scope |
|---|---|---|---|
| Admin | View the full profile; create and edit every section | `MANAGE_STUDENTS` (+ implicit health/contact) | Organization |
| Office staff in a custom role (e.g. *Secretaría*) | Edit every section except health unless the role holds `VIEW_STUDENT_HEALTH` | `MANAGE_STUDENTS` (custom role; the seeded `STAFF` stays view-only) | Organization |
| Teacher | View the profile of their own students per PPL-001 | `VIEW_STUDENTS` | Own courses / homeroom group |
| Guardian | View their child's profile; request changes to personal data, contacts and health (BR .6) | — (relationship) | Linked children |
| Student | View their own profile | — (self) | Self |

## 3. Functional requirements

### A. Profile page
- **FR-PPL-002.1** — The profile header shows the official photo (PPL-001), full name, *"Le dicen “{preferredName}”"* and age, chips for group and level, enrollment status (*Activa / Candidata / Retirada*), student code, and homeroom teacher. Actions depend on the viewer: Admin *Editar perfil*, *Mensaje a acudientes*, *Boletín*; Teacher *Mensaje a acudientes*, *Abrir en libreta*; Guardian *Escribir al consejero*, *Estado de cuenta*; Student *Ver mis notas*.
- **FR-PPL-002.2** — Under the header, a **health-alert strip** lists the student's classroom alerts (e.g. *"Alergia severa al maní · Asma leve"*) with *Ver plan de emergencia* for viewers who may see the plan. It is absent when the student has no alerts.
- **FR-PPL-002.3** — Four stat cards: average, attendance, pending assignments, habits. For a teacher they are limited to their own course(s) and labelled so (*"Promedio en Matemáticas"*).
- **FR-PPL-002.4** — Tabs per viewer: Admin *Resumen, Académico, Asistencia, Familia, Salud, Documentos, Actividad*; Teacher *Resumen, Mi curso, Asistencia, Hábitos*; Guardian *Resumen, Académico, Asistencia, Salud, Pagos*; Student *Resumen, Mis notas, Asistencia, Horario*. The tab set comes from the `sections` map (FR-PPL-001.5).
- **FR-PPL-002.5** — *Resumen* shows: *Datos personales* (masked/hidden per PPL-001), *Cursos* (teacher: only theirs, with *"Las notas de otros cursos no se muestran a docentes."*), *Apoyos de aprendizaje*, *Familia y acudientes* (teacher: *Enviar mensaje en Skooltrak* instead of phone/email; admin: *Invitar a Skooltrak* for guardians without an account), *Contactos de emergencia*, *Salud* (full, classroom alerts, or the student's own alerts), and for admins *Código de vinculación* and *Actividad del perfil*.

### B. Form
- **FR-PPL-002.6** — The create/edit form has seven numbered sections with a side menu showing each section's state (*Completo*, *Falta*, *Restringido*, *Opcional*) and a bottom bar with the unsaved-change count, *Cancelar* and *Guardar cambios*: 1 Foto y consentimiento (PPL-001), 2 Identidad, 3 Matrícula, 4 Familia, 5 Contactos de emergencia, 6 Salud, 7 Apoyos de aprendizaje.
- **FR-PPL-002.7** — *Identidad*: first name and paternal surname required; middle name and maternal surname optional; **preferred name** optional; cédula (format hint *"8-000-0000"*); birth date; gender.
- **FR-PPL-002.8** — *Matrícula*: **student code** generated on create and read-only after; **enrollment date**; study plan; group (shows its homeroom teacher); status as a segmented control; **student phone optional** (*"Déjalo vacío en PK y primaria."*); a checkbox *Crear acceso a Skooltrak para la estudiante* that sends the passwordless login link (existing `attach-user` flow), disabled for PK (BR .3).
- **FR-PPL-002.9** — *Familia*: shows the **household** the student belongs to with its address and siblings (across all schools of the organization), linked guardians with *Desvincular* / *Invitar*, and *Vincular acudiente existente* / *Agregar acudiente nuevo*. The address is edited on the household, not per student (BR .4). Creating a student either picks an existing household (search by guardian or sibling) or creates one.
- **FR-PPL-002.10** — *Contactos de emergencia*: an ordered list (name, relationship, phone), at least one required (BR .5), with *Agregar contacto* and *Copiar de un acudiente*.
- **FR-PPL-002.11** — *Salud*: blood type, an emergency-plan file, a list of allergies and conditions each with a severity and a **"Mostrar en el aula"** checkbox (checked items become classroom alerts), and free-text medications. A user without `VIEW_STUDENT_HEALTH` sees the section locked with *"No tienes permiso para ver ni editar la salud del estudiante."* and the save never sends health fields.
- **FR-PPL-002.12** — *Apoyos de aprendizaje*: free text for classroom actions, helper *"Escribe acciones concretas, no diagnósticos."*
- **FR-PPL-002.13** — A guardian can open **Solicitar cambio** on their child's personal data, household address and phones, emergency contacts or health. The form shows the current values; the guardian edits them and adds an optional note. The request reaches the school's admins (and roles with `MANAGE_STUDENTS`; health requests only to holders of `VIEW_STUDENT_HEALTH`), who **Aplicar** or **Rechazar** it with a reason. The guardian sees the status (*Enviada*, *Aplicada*, *Rechazada*) and is notified of the result (BR .6).

## 4. Business rules
- **BR-PPL-002.1** — Student code format `ALU-{year}-{sequence}`, one sequence per **organization** (a transfer between its schools keeps the code), never reused. Violation on manual edit: the field is read-only.
- **BR-PPL-002.2** — Required on save: first name, paternal surname, cédula, birth date, gender, study plan, group (unless *Candidato*), one emergency contact. Missing: the section shows *Falta* in the menu and the field shows its error; the API returns `400` with the field list.
- **BR-PPL-002.3** — Login access can't be created for a student in a PK level. Violation: checkbox disabled; API `400` *"Los estudiantes de PK no tienen acceso propio."*
- **BR-PPL-002.4** — The address and home phone live on an organization-level `Household`. Every student of the household shows the same address; changing it changes it for all of them. A student belongs to exactly one household. Violation (saving a student without a household): `400` *"Asigna un hogar al estudiante."*
- **BR-PPL-002.5** — Emergency contacts: 1–5, unique priority 1..n, phone required. Violation: `400` *"Agrega al menos un contacto de emergencia."*
- **BR-PPL-002.6** — Guardians never write student records directly; each request stores its proposed values and is applied by a reviewer. Applying a request whose fields changed since it was sent shows both values and asks the reviewer to confirm. One open request per student and section; a new one replaces it.
- **BR-PPL-002.7** — Health items with *Mostrar en el aula* are the only health data teachers receive (PPL-001 matrix).

## 5. Data
- New `Household`: `organizationId`, `name` (*"Familia Castillo Pérez"*), `address`, `phone`; `Parent` and `Student` get `householdId`. FIN-001's `FamilyAccount` (per school) gains an optional `householdId` so finance and people point at the same family.
- `Student`: add `householdId String`, `preferredName String?`, `studentCode String` (`@@unique([organizationId, studentCode])`), `enrolledAt DateTime?`, `accommodations String @default("")`; make `middleName`, `motherName`, `phone` optional; deprecate `address` (BR .4), `bloodType`, `allergies`, `medicalNotes`, `emergencyContactName`, `emergencyContactPhone`.
- New `EmergencyContact`: `studentId`, `name`, `relationship`, `phone`, `priority`.
- New `StudentHealth` (1–1): `bloodType`, `medications`, `emergencyPlanFileId String?`; new `StudentHealthItem`: `kind` (`ALLERGY | CONDITION`), `name`, `severity` (`LEVE | MODERADA | SEVERA`), `showInClassroom Boolean`.
- New `StudentChangeRequest` (S07): `studentId`, `parentId`, `section`, `payload Json`, `status`, `reviewedById`.
- Migration: create one household per existing `FamilyAccount` group of students (else per guardian set), copying the address of its first student and listing students whose addresses differed for the school to review; backfill `studentCode` for existing students; copy the single emergency contact into `EmergencyContact` priority 1; copy `bloodType` / `allergies` / `medicalNotes` into `StudentHealth` (allergies as one item with severity *Moderada* and *Mostrar en el aula* on, to be reviewed by the school).
- Tenancy: every read and write is filtered by `organizationId`.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/students/:id` | Profile (sections per PPL-001) | PPL-001 | .1–.5 |
| `GET /api/v1/students/:id/summary` | Stats (scoped for teachers) | as profile | .3 |
| `POST /api/v1/students` · `PATCH /api/v1/students` | Create / edit identity, enrollment, supports | `MANAGE_STUDENTS` | .6–.8, .12 |
| `PUT /api/v1/students/:id/emergency-contacts` | Replace the list | `MANAGE_STUDENTS` | .10 |
| `GET` · `PUT /api/v1/students/:id/health` | Health record | `VIEW_STUDENT_HEALTH` | .11 |
| `GET` · `PUT /api/v1/households/:id` | Household address and phone | `MANAGE_STUDENTS` | .9 |
| `POST /api/v1/students/:id/change-requests` | Guardian request | guardian | .13 |
| `GET /api/v1/change-requests?status=open` | Review queue | `MANAGE_STUDENTS` (health: + `VIEW_STUDENT_HEALTH`) | .13 |
| `POST /api/v1/change-requests/:id/apply` · `…/decline` | Review | as above | .13 |

## 7. UX
- Prototype boards linked in the header. Routes unchanged: `/students/:id`, `/students/new`, `/students/:id/edit`; guardians reach the same profile from *Mis hijos*, students from *Mi perfil*.
- Components: `libs/ui` tabs, cards, table, select, segmented control, badge; Lucide icons via `<ui-icon>`.
- States: loading · not found · `403` · empty sections (*"Sin contactos de emergencia"* with *Agregar*) · unsaved changes on leave (confirm dialog).

## 8. Non-functional
- Privacy: health and minors' data per PPL-001; the form never posts sections the user can't edit.
- Accessibility: every input has a visible `<label>`; errors are announced; the section menu is a `<nav>` of anchors; touch targets ≥ 44 px.
- Mobile: the side menu stacks above the form below 640 px; repeatable rows wrap.

## 9. Out of scope
- Documents tab contents (enrollment documents upload) — later FRD.
- Bulk CSV import changes; the import keeps accepting the old columns until a follow-up maps them.
- Authorized pick-up persons for PK (candidate for a later slice).

## 10. Open questions
- [x] **1.** Shared family address → *decided 2026-12-07:* new organization-level `Household`; `FamilyAccount` links to it (BR .4, §5).
- [x] **2.** Guardian edits → *decided 2026-12-07:* change requests reviewed by the school (FR .13, BR .6).
- [x] **3.** Student code → *decided 2026-12-07:* one sequence per organization (BR .1).
- [x] **4.** Learning supports → *decided 2026-12-07:* not visible to the student (PPL-001 matrix).
- [ ] **5.** Household migration: when siblings' stored addresses differ, should the migration pick the most recent one, or leave the household address empty until the school reviews?

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| PPL-002-S01 | New profile layout (header, stats, role tabs, Resumen) on current data | .1, .3, .4, .5 | In review (#196) |
| PPL-002-S02 | Identity and enrollment fields (optional names/phone, preferred name, code, enrollment date) + sectioned form shell | .6, .7, .8 | In review (#197) |
| PPL-002-S03 | Emergency contacts list (migration from single fields) | .10 | In review (#198) |
| PPL-002-S04 | Structured health record + classroom alerts strip | .2, .11 | In review (#199) |
| PPL-002-S05 | Learning supports | .12 | In review (#201) |
| PPL-002-S06 | Household model, migration and *Familia* section | .9 | Proposed |
| PPL-002-S07 | Guardian change requests and review queue | .13 | Proposed |
