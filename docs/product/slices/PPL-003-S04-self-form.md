# PPL-003-S04 — Teacher self-edit form and *Ver como familia*

| | |
|---|---|
| **FRD** | [PPL-003](../frd/PPL-003-teacher-profile-and-form.md) |
| **Implements** | FR-PPL-003.8, .10, .11 · BR-PPL-003.2 |
| **Status** | Ready for review (#211) |
| **Branch** | `claude/PPL-003-S04-teacher-self-form` (#209 merged) |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As a teacher, I keep my own profile up to date — photo, title, bio, education, office hours, whether families can write to me, my contact details and my birthday setting — from *Mi perfil*, and I check what families see before I save."

## Rules
- **Route:** `/profile/teacher` is the teacher's own form. It's reached from *Editar mi perfil* on the profile and from the account menu's *Mi perfil*.
  - Opening `/teachers/:id/edit` on one's own record goes there too. That includes a teacher who is also an admin or holds `MANAGE_TEACHERS`, so they see the birthday switch (the gap left in S01).
  - Callers without a teacher record get `404`.
- **API:**
  - `GET /teachers/me` returns the caller's own profile, as `GET /teachers/:id` does for the `self` row.
  - `PATCH /teachers/me` updates it. It accepts only the BR .2 fields: `title`, `bio`, `teacherSince`, `officeHours` and `acceptsParentMessages`.
    - Any other field gets `403 Este dato lo cambia Administración.`, even when the value is unchanged.
    - The private fields keep `PUT /teachers/:id/private` (S01), education keeps `PUT /teachers/:id/education` (S03), and the photo keeps its own routes (PPL-001).
- **Form sections:**

  | Section | Editable | Read-only |
  |---|---|---|
  | 1 Foto | the photo | |
  | 2 Identidad | title | legal names, gender: *"Pide el cambio a RR. HH."* |
  | 3 Perfil público | bio (counter), education, *Enseña desde* | subjects: *"Las materias las asigna Administración."* |
  | 4 Comunicación | office hours, *Las familias pueden iniciar conversaciones* | |
  | 5 Datos privados | phone, personal email, address, *Mostrar mi cumpleaños a mis colegas* | cédula, birth date: *"Pide el cambio a RR. HH."* |

  - There is no *Asignación y acceso* section.
  - The bottom bar note reads *"Los campos en gris los cambia RR. HH."*, with the unsaved count, *Cancelar* and *Guardar cambios*. Leaving with unsaved changes asks for confirmation.
- **COM-004** (FR .11): the office hours and *accepts parent messages* edited here are the same values COM-004 uses. COM-004's preferences screen links here instead of editing them separately, or is replaced by this form.
- ***Ver como familia*** (FR .8):
  - It's on the teacher's own profile and in the form.
  - It shows the profile exactly as a guardian receives it: no private data, no work email, no employee code, and *Enviar mensaje* only when parent messages are on.
  - Since a preview has no real guardian, *Con tu familia* shows a sample note instead of courses: *"Las familias ven solo los cursos que das a sus hijos."*
  - The server builds the preview (`GET /teachers/me?as=family`), so it can't drift from the real family view.
  - A banner reads *"Así te ven las familias"* with *Volver a mi perfil*.

## Acceptance criteria
```gherkin
Scenario: teacher edits their public profile
  When teacher T opens Mi perfil → Editar mi perfil and changes the bio and office hours
  Then the changes are saved and T's profile shows them

Scenario: locked field
  When T sends fatherName to PATCH /teachers/me
  Then the API responds 403 "Este dato lo cambia Administración."

Scenario: preview as family
  When T chooses "Ver como familia"
  Then T sees the profile without Datos personales, the work email or the employee code
  And "Enviar mensaje" shows only if T accepts parent messages

Scenario: admin who is a teacher
  Given admin A has a teacher record
  When A opens their own edit page
  Then A gets the self form with "Mostrar mi cumpleaños a mis colegas"
```

## Layers touched
- [x] Nest (`teachers`): `GET`/`PATCH /teachers/me`, family preview
- [x] Angular UI: `/profile/teacher` form, *Ver como familia*, entry points, COM-004 preferences link
- [x] Tests: self whitelist and 403, preview has no private data, admin-teacher routing

## Built (2026-12-07)
Decisions:
- **`GET /teachers/me` keeps its callers.** It now returns the whole own profile (the `self` row of `GET /teachers/:id`) with `id` still at the top level, so the sidebar and the profile page, which read only `id`, are untouched (`OwnTeacher` has a test with the full payload). `404 "No tienes un perfil docente."` stays for callers without a teacher record.
- **`sections.edit` is `self` on `/me`, always.** An admin or `MANAGE_TEACHERS` holder who is the teacher gets the self form (the birthday switch, no role) and `PATCH /teachers/me` applies the whitelist to them too. `/teachers/:id` for the same person still says `admin` / `full`.
- **`PATCH /teachers/me` takes exactly five keys:** `title`, `bio`, `teacherSince`, `officeHours`, `acceptsParentMessages`. Any other key, even `education`, a private field or a value that is unchanged, gets `403 Este dato lo cambia Administración.` (`TEACHER_LOCKED_FIELD`) before anything is written. The values go through the S03 checks (bio 280, office hours 120, the title list) and `teacherSince` must be a four-digit year that is not in the future; all `400`. It returns the updated own profile. The private record, education and the photo keep their own endpoints. The legacy `PATCH /teachers` self path is unchanged; the web app no longer uses it for the teacher's own record.
- **Family preview:** `GET /teachers/me?as=family` runs `findProfile`'s query and shaping with the row forced to `family` and the sections of `family` (permissions `[]`, so `edit` is `none` even for a manager). It has no guardian, so the family links are empty: no courses, course rows, subjects or groups, and `coursesSample: true` so the page shows *"Las familias ven solo los cursos que das a sus hijos."* It skips the access log entirely. *Enviar mensaje* is evaluated against a default guardian's permissions (the teacher is the caller, so their own permissions are irrelevant) and follows `acceptsParentMessages`. Any other `as` value is `400`.
- **Actions:** *Editar mi perfil* goes to `/profile/teacher`. *Ver como familia* (`/profile/teacher/preview`) is a self action, and also shows for an admin who is the teacher on `/teachers/:id` (their *Editar perfil* still points to the edit route, which redirects).
- **Web:** `/profile/teacher` is `TeacherForm` with route data `own: true` (loads `/teachers/me`; saves public fields with `PATCH /teachers/me`, private fields with `PUT …/private`, education with `PUT …/education`). `/profile/teacher/preview` is the existing profile component with `preview: true`, a banner and *Volver a mi perfil* (to `/teachers/:id`). `/teachers/:id/edit` has a `canActivate` guard that redirects to `/profile/teacher` when `:id` is the caller's own teacher record. The account menu's *Mi perfil docente* opens `/profile/teacher`; the *Perfil* page link still opens the profile view.
- **COM-004:** the *Preferencias* panel of *Mensajes directos* is gone; the button is now a link to `/profile/teacher`, and the unused client calls were removed. The backend `GET`/`PUT /communication/direct/preferences` stay (same columns, still tested). The two e2e tests that edited through the panel now use the form (not run here). The mobile app only reads `officeHours` and `acceptsParentMessages`; it edits neither.

## Out of scope for this slice
- Load stats (S05).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
