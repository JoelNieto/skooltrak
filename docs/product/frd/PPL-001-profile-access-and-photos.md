# PPL-001 — Profile access by role and official photos

| | |
|---|---|
| **Status** | Shipped |
| **Context** | PPL — People (see [capabilities](../capabilities.md#ppl-people)) |
| **Owner** | — |
| **Last updated** | 2026-12-07 (product decisions recorded) |
| **Related** | **Prototype:** [Skooltrak – Student & Teacher Profile Redesign](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE) ([access matrix and data model](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-Main)) · [PPL-002](PPL-002-student-profile-and-form.md) student profile and form · [PPL-003](PPL-003-teacher-profile-and-form.md) teacher profile and form · `apps/dashboard-backend/src/app/students/students.service.ts` (`assertCanRead`, `findOne`) · `apps/dashboard-backend/src/app/teachers/teachers.controller.ts` (`findOne`) · `apps/dashboard-backend/src/app/prisma.service.ts` (`STUDENT_PERSONAL_DETAILS`, `TEACHER_PERSONAL_DETAILS`) · `libs/auth/src/lib/users/avatar.service.ts` |

## 1. Problem & outcome
A profile is all or nothing today. Whoever can open a student's page gets the whole record: cédula, birth date, address, phone, blood type, allergies, medical notes, the emergency contact and every guardian's phone and email. `StudentsService.assertCanRead` lets **every** `TEACHER` of the organization open **every** student, not only their own. A teacher's page works the same way: any member with `VIEW_TEACHERS` gets a colleague's birth date, address, phone and personal email.

Photos have the opposite problem. The only photo is `User.image`, which a user uploads for themselves. Students without an account (all of PK, and anyone not yet invited) can never have one, the school can't set an official one, and any member of the organization can download any user's avatar, a minor's included.

When this ships, one profile page serves everyone, and the server decides **section by section** what each caller gets from their role, their extra permissions and their relationship to the person. Students and teachers get an **official photo** kept on their record, set by the school (students) or by themselves (teachers), and a student's photo is shown only with a guardian's consent and only to people who need to recognise them.

**Success metric:** zero profile reads that return a section outside the caller's matrix row (BR .1), proven by a per-role API test suite; ≥ 80 % of active students have an official photo with recorded consent within one term of S03 shipping at a pilot school.

## 2. Personas & access
The matrix below is normative; the prototype's [access board](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-Main) shows the same table.

**Student profile**

| Section | Admin | Staff role with `MANAGE_STUDENTS`⁶ | Teacher of the student¹ | Guardian of the student | The student |
|---|---|---|---|---|---|
| Official photo | Edit | Edit | View | Propose (BR .9) | View |
| Name, preferred name, group, status, code | Edit | Edit | View | View | View |
| Cédula | Edit | View | — | View | Masked (`8-•••-••45`) |
| Birth date | Edit | View | Day and month | View | View |
| Family address and phones | Edit | View | — | Request⁷ | View |
| Guardians' phone and email | Edit | View² | — (message in Skooltrak) | View | — (names only) |
| Emergency contacts | Edit | Edit | View | Request⁷ | — |
| Classroom health alerts | Edit | View | View | Request⁷ | View |
| Full health record | View³ | View³ | — | View · Request⁷ | — |
| Learning supports | Edit | — | View | View | — |
| Grades and attendance | View | — | Own courses | View | View |
| Enrollment code and QR | Edit | — | — | — | — |
| Profile activity log | View | — | — | — | — |

¹ A teacher of one of the student's active courses, or the homeroom teacher of the student's group. Any other teacher is refused (BR .2). Homeroom teachers get the same health access as other teachers: classroom alerts only (decided 2026-12-07).
² Requires `VIEW_STUDENT_CONTACT` (new). Without it, staff see names only.
³ Requires `VIEW_STUDENT_HEALTH` (new). Admins hold it implicitly.
⁶ Not the seeded `STAFF` role, which stays view-only. Schools that want office staff to edit students create a custom role (e.g. *Secretaría*) with `MANAGE_STUDENTS` and, if needed, `VIEW_STUDENT_CONTACT` (decided 2026-12-07).
⁷ Guardians never write these directly: they submit a change request that an admin applies or declines ([PPL-002](PPL-002-student-profile-and-form.md) FR .13, decided 2026-12-07).

**Teacher profile**

| Section | Admin | The teacher | Colleague (any staff) | Family⁴ |
|---|---|---|---|---|
| Photo, title, name | Edit | Edit (name: view) | View | View |
| Bio, education, teaching since | Edit | Edit | View | View |
| Subjects and groups | Edit | View | View | Only their children's |
| Office hours, accepts parent messages | Edit | Edit | View | View |
| Work email | View | View | View | — |
| Phone, personal email, address | Edit⁵ | Edit | — | — |
| Cédula, birth date | Edit⁵ | View | Birthday (day and month), only if the teacher opts in | — |
| Employee code, hire date | Edit | View | View | — |
| Teaching load | View | View | — | — |

⁴ A guardian or student linked to a course this teacher teaches.
⁵ Requires `VIEW_STAFF_PRIVATE` (new). Admins hold it implicitly.

**New permissions** (added to `Perm`, `ALL_PERMISSIONS` and the seed in the slice that first needs them; none granted by default to `TEACHER`, `STAFF`, `PARENT` or `STUDENT`):

| Permission | Meaning | First slice |
|---|---|---|
| `VIEW_STUDENT_HEALTH` | Read and edit a student's full health record | S02 |
| `VIEW_STUDENT_CONTACT` | Read guardians' phones and emails on a student profile | S02 |
| `VIEW_STAFF_PRIVATE` | Read and edit staff personal details | S02 |
| `MANAGE_PROFILE_PHOTOS` | Upload, approve and remove official photos | S03 |

No new persona. There are no per-user permission grants: organizations give these permissions through custom roles (e.g. *Secretaría*, *Enfermería*, *Docente + Enfermería*), and a user holds exactly one role (decided 2026-12-07).

## 3. Functional requirements

### A. Section-scoped reads
- **FR-PPL-001.1** — Any caller who may open a student profile receives only the sections their row of the student matrix allows. Sections they can't see are **absent** from the response, not empty or null-filled (BR .1).
- **FR-PPL-001.2** — A teacher can open a student profile only when they teach one of the student's active courses or are the homeroom teacher of the student's group. Any other teacher gets `403` *"No tienes acceso a este estudiante."* (BR .2).
- **FR-PPL-001.3** — Any caller who may open a teacher profile receives only the sections their row of the teacher matrix allows (BR .1). A family member can open the profile only of a teacher linked to one of their children's courses or group (BR .3).
- **FR-PPL-001.4** — When a section is hidden or masked, the profile UI says so in one line under the card (e.g. *"2 datos no se muestran a tu rol."*) and never shows an empty field.
- **FR-PPL-001.5** — Each profile response carries a `sections` capability map (`{ health: 'full' | 'alerts' | 'none', guardianContact: 'full' | 'names' | 'none', … }`) so the UI renders tabs, cards and actions from the server's decision instead of re-deriving roles.

### B. Sensitive-read log
- **FR-PPL-001.6** — Every read of a student's full health record, a guardian's contact details by staff, or a teacher's private details is recorded with who, when and which section. An admin sees the entries for a student in the profile's **Actividad** card (PPL-002) (BR .4).

### C. Official photos
- **FR-PPL-001.7** — A user with `MANAGE_PROFILE_PHOTOS` (admins by default) can upload, replace or remove a student's official photo from the student form. The photo is cropped square in the browser and stored against the student record, not the student's user (BR .5).
- **FR-PPL-001.8** — A teacher can upload, replace or remove their own photo from their profile form. An admin can remove it (BR .6).
- **FR-PPL-001.9** — Every avatar in the dashboard (profiles, lists, channels, rosters, gradebook) resolves in this order: the official photo if the viewer may see it (BR .7), else the user's own `image` for adults, else initials on `User.color`.
- **FR-PPL-001.10** — On the student form, the admin records **image consent**: *Autorizado*, *No autorizado* or *Pendiente*, the guardian who gave it and the date. Without *Autorizado*, the student's photo is never served to anyone but admins and the student's guardians (BR .8).
- **FR-PPL-001.11** — A guardian can **propose** a photo for their child from the child's profile. Admins see pending proposals, approve or reject them, and the guardian is notified of the result (BR .9).
- **FR-PPL-001.12** — In channels, members who are not staff (other guardians, classmates) see a student's initials, never the photo.

## 4. Business rules
- **BR-PPL-001.1** — A section is returned only if the caller's role, extra permissions and relationship allow it per §2. The filtering happens in the service, not the controller or the client. The default `omit` in `prisma.service.ts` stays; the profile read selects only the allowed columns.
- **BR-PPL-001.2** — Teacher ↔ student relationship = an active `CourseEnrollment` on a course whose `teacherId` is the caller, or the student's `classGroup` has the caller as homeroom teacher. Violation: `403` *"No tienes acceso a este estudiante."*
- **BR-PPL-001.3** — Family ↔ teacher relationship = the teacher teaches an active course of, or is homeroom teacher of, a student linked to the caller (guardian) or the caller themselves (student). Violation: `403` *"No tienes acceso a este docente."*
- **BR-PPL-001.4** — The log is append-only and kept for the life of the record. It is visible to admins only.
- **BR-PPL-001.5** — A student photo lives under `profile-photos/students/{studentId}/`. JPG, PNG or WebP only, ≤ 5 MB, square crop; anything else: `400` *"La foto debe ser JPG, PNG o WebP de hasta 5 MB."*
- **BR-PPL-001.6** — A teacher photo lives under `profile-photos/teachers/{teacherId}/`. Only the teacher and holders of `MANAGE_PROFILE_PHOTOS` may change it; others: `403`.
- **BR-PPL-001.7** — Download URLs for official photos are issued only to callers who may see the photo per §2 and BR .8 / .12, replacing today's "same organization" check in `AvatarService.assertCanRead` for students.
- **BR-PPL-001.8** — Consent other than *Autorizado* hides the photo everywhere except for admins and the student's guardians; the UI shows initials. Changing consent to *No autorizado* takes effect on the next read.
- **BR-PPL-001.9** — A guardian may have one pending proposal per child; a new one replaces it. An approved proposal becomes the official photo and records the approver.

## 5. Data
- `Student`: `photoKey String?`, `photoUpdatedAt DateTime?`.
- New `StudentPhotoConsent` (1–1 with `Student`): `status` (`GRANTED | DENIED | PENDING`), `grantedByParentId String?`, `grantedAt DateTime?`, `recordedById String?` (kept when the recording user is deleted).
- New `StudentPhotoProposal`: `studentId`, `parentId`, `photoKey`, `status` (`PENDING | APPROVED | REJECTED`), `reviewedById String?`, `reviewedAt DateTime?`.
- `Teacher`: `photoKey String?`, `photoUpdatedAt DateTime?`.
- New `ProfileAccessLog`: `organizationId`, `subjectType` (`STUDENT | TEACHER`), `subjectId`, `section`, `actorId`, `createdAt`.
- Tenancy: every read and write is filtered by `organizationId`; relationship checks per BR .2 / .3.
- Migration: existing students start with consent `PENDING` and no official photo.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/students/:id` | Section-scoped profile + `sections` map | `VIEW_STUDENTS` + BR .2, or guardian/self | .1, .2, .5 |
| `GET /api/v1/teachers/:id` | Section-scoped profile + `sections` map | `VIEW_TEACHERS`, or family per BR .3 | .3, .5 |
| `POST /api/v1/students/:id/photo/upload-url` | Presigned upload | `MANAGE_PROFILE_PHOTOS` | .7 |
| `PUT /api/v1/students/:id/photo` · `DELETE …/photo` | Set or remove official photo | `MANAGE_PROFILE_PHOTOS` | .7 |
| `GET /api/v1/students/:id/photo` | Presigned download | BR .7, .8 | .9, .10 |
| `PUT /api/v1/students/:id/photo-consent` | Record consent | `MANAGE_STUDENTS` | .10 |
| `POST /api/v1/students/:id/photo-proposals` | Guardian proposes | guardian of the student | .11 |
| `POST /api/v1/photo-proposals/:id/approve` · `…/reject` | Review | `MANAGE_PROFILE_PHOTOS` | .11 |
| `PUT /api/v1/teachers/:id/photo` · `DELETE …/photo` | Set or remove teacher photo | self or `MANAGE_PROFILE_PHOTOS` | .8 |
| `GET /api/v1/students/:id/activity` | Profile activity log | admin | .6 |

Side effects: notification to the guardian when a proposal is approved or rejected.

## 7. UX
- Prototype: [student profile by role](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentProfile), [teacher profile by role](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-TeacherProfile), [photo and consent on the student form](https://claude.ai/artifact/HJyohFGs2MMApKGQouFUtE#artboard-StudentForm).
- Locked or masked values show a lock icon and the masked value; hidden sections are absent, with one summary line (FR .4).
- Photo upload reuses the `ngx-image-cropper` flow from `profile.ts`.
- States: loading · no photo (initials) · consent pending (initials + *"Consentimiento pendiente"* for admins) · proposal pending · no permission (`403` page).

## 8. Non-functional
- Privacy: minors' photos and health data are the most sensitive data in the product; section filtering is tested per role with one Nest test per matrix cell that is `—`.
- Performance: the relationship check is one indexed query; lists do not call it per row.
- Accessibility: photos carry `alt` with the person's name; initials avatars are `aria-hidden` next to the visible name.
- i18n: UI copy in Spanish.

## 9. Out of scope
- Face recognition, ID-card printing, photo days or bulk photo import (a later PPL FRD).
- Parent profiles (only their contact fields as shown on a student profile).
- Changing who may open the student **list**; this FRD covers the profile.

## 10. Open questions
- [x] Default `STAFF` permissions → *decided 2026-12-07:* `STAFF` stays view-only; schools create a custom *Secretaría* role (note ⁶).
- [x] Guardian edits → *decided 2026-12-07:* change requests that an admin applies or declines (note ⁷).
- [x] Homeroom health access → *decided 2026-12-07:* classroom alerts only, like other teachers (note ¹).
- [x] Extra permissions per user → *decided 2026-12-07:* custom roles only, no per-user grants (§2).
- [ ] Retention: when a student is *Retirado*, how long are the photo and log kept?
- [ ] **Evidence (current gap):** `StudentsService.assertCanRead` admits any `TEACHER` of the organization (`STAFF_ROLES` includes `TEACHER`), and `findOne` returns personal and medical details. S01 closes this without waiting for the redesign.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| PPL-001-S01 | Teachers open only their own students; profile returns sections by role (no schema change) | .1, .2, .4, .5 | Done (#184) |
| PPL-001-S02 | Seed `VIEW_STUDENT_HEALTH`, `VIEW_STUDENT_CONTACT`, `VIEW_STAFF_PRIVATE`; teacher profile scoped; sensitive-read log | .3, .6 | Done (#186, #194) |
| PPL-001-S03 | Official student and teacher photos (upload, remove, avatar resolution) + `MANAGE_PROFILE_PHOTOS` | .7, .8, .9 | Done (#187, #194) |
| PPL-001-S04 | Image consent on the student form; photo hidden without it | .10 | Done (#189, #194) |
| PPL-001-S05 | Guardian photo proposals and admin review | .11 | Done (#191, #194) |
| PPL-001-S06 | Initials for students in channels for non-staff | .12 | Done (#192, #194) |
