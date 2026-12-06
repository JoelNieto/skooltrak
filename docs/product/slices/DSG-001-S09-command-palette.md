# DSG-001-S09 — ⌘K command palette

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.13 · BR-DSG-001.5 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S09-command-palette` |
| **Estimate** | 3 days |
| **Source** | Design review, 2026-12-05 (references: Linear, Stripe Dashboard, Raycast). *Decided 2026-12-06: admins, teachers and office staff get it; it reuses the existing list endpoints, with no new search endpoint.* |

## User-visible outcome
"Wherever I am in Skooltrak, I press ⌘K, type a few letters of a student, a course, a group or a page, and press Enter to go there."

## Today (code)
- **No global shortcut.** The only one is in `apps/web-dashboard/src/app/admin/admin.ts`: Ctrl/⌘K focuses the Administración section search (`aria-keyshortcuts="Control+K"`).
- **Lists already scope by organization and role:**
  - **`GET /api/v1/students`** (`students.controller.ts`, `students.service.ts` `findAll`): searches by names, document and email. Admins and teachers only; office staff get 403.
  - **`GET /api/v1/courses`** (`courses.service.ts` `findAll`): searches by name, code and short name. Teachers get only their own courses, and students only their enrolled ones.
  - **`GET /api/v1/class-groups`** (`class-groups.service.ts` `findAll`): searches by name. Students get only their own group.
  - All three take the organization from the session (`requireOrganization`), never from the request. They take `search` and `pageSize` (`FetchDataQueryDto`).
- **Pages** are defined by the sidebar (`core/sidebar.ts` `sections`), filtered with `can('VIEW_*')` and role checks. Each detail route (`/students/:id`, `/courses/:id`, `/groups/:id`) has its own guard or API check.
- **Building blocks:** `ui-combobox` (`@angular/aria` combobox and listbox, single list), `lib-modal` / `Modal` service, CDK overlay.

## What changes
- **Who gets it:**
  - Admins (ORG_ADMIN) and teachers get every result type: students, courses, groups and pages.
  - Office staff (STAFF) get pages and groups only. They have no course permission, and the student list refuses them today.
  - Students and parents don't get the palette. The shortcut does nothing for them and no trigger shows.
- **Opening it:**
  - ⌘K on macOS, Ctrl K elsewhere, from any page of the dashboard.
  - A "Buscar… ⌘K" button in the sidebar opens it too, so it can be found and used without a keyboard.
  - Pressing the shortcut again, or Escape, closes it and returns focus to where it was.
  - It replaces the Administración section search's own Ctrl/⌘K. That search box stays as a filter, without the shortcut, and the palette lists the admin pages.
- **The palette:**
  - A centred dialog: a search field labelled "Buscar", then results grouped under "Páginas", "Alumnos", "Cursos" and "Grupos".
  - It is an `@angular/aria` combobox: arrows move, Enter opens, mouse click opens, and the active option is announced.
  - **Empty field:** shows the user's pages (the same list as their sidebar).
  - **Typing:** pages filter as you type. From 2 characters, after a 200 ms pause, it asks each list endpoint the user may use for 5 results. Requests from earlier keystrokes are cancelled.
  - Each result shows its name and one line of context: the student's group, a course's study plan and teacher, a group's study plan.
  - **No matches:** "Sin resultados para «…»".
  - **Errors:** a failed list shows "No se pudo buscar en Alumnos" in its group, and the other groups still show.
- **Only what the user may open (BR-DSG-001.5):**
  - A result type is requested only when the user has its permission. Students need VIEW_STUDENTS and a role the student list allows; courses need VIEW_COURSES; groups need VIEW_CLASS_GROUPS.
  - The endpoints' own organization and role scoping decides which records come back. No new server code exposes records.
  - Pages come from the same filtered sidebar list, so a page that isn't in the user's sidebar isn't in the palette.
- **Motion** (BR-DSG-001.6): the dialog fades in. With reduce motion, it appears without the fade.

## Acceptance criteria
```gherkin
Scenario: An admin jumps to a student @FR-DSG-001.13
  Given the admin is on Inicio
  When she presses Ctrl K and types "Ana"
  Then "Ana E2E" shows under "Alumnos" with her group "7°A E2E"
  When she presses Enter
  Then Ana's student page opens

Scenario: A teacher finds their own course and a page @FR-DSG-001.13
  Given the teacher opens the palette
  When he types "Mate"
  Then "Matemáticas 7° E2E" shows under "Cursos"
  When he clears the field and types "Asig"
  Then "Asignaciones" shows under "Páginas"

Scenario: Records of another organization never show @BR-DSG-001.5
  Given the admin opens the palette
  When she types "Nico" (a student of Organización Norte E2E)
  Then no result shows under "Alumnos"

Scenario: Office staff see only what they may open @BR-DSG-001.5
  Given the office staff member opens the palette and types "7°A"
  Then "7°A E2E" shows under "Grupos"
  And there is no "Alumnos" or "Cursos" group

Scenario: Families don't get the palette @FR-DSG-001.13
  Given a parent is on Inicio
  When they press Ctrl K
  Then no palette opens

Scenario: The palette works from the keyboard @FR-DSG-001.13
  When the admin opens the palette, types "Ana" and presses the down arrow and Enter
  Then the highlighted result opens
  And Escape closes the palette and returns focus to where it was
```

## Layers touched
- [ ] Nest, OpenAPI: none (reuses `GET /api/v1/students`, `/courses` and `/class-groups`).
- [ ] `libs/ui`: if `ui-combobox` can't group its options, a small grouped listbox for the palette. Otherwise the palette lives in the app.
- [ ] `apps/web-dashboard`:
  - `core/command-palette.ts` (new): the dialog, search, groups and navigation;
  - a shortcut listener at the dashboard shell;
  - the sidebar trigger;
  - `core/sidebar.ts`: share the filtered page list, without duplicating it;
  - `admin/admin.ts`: drop its Ctrl/⌘K.
- [ ] Tests:
  - Vitest:
    - which result types are requested for each role (admin, teacher, staff);
    - pages filtered by the query;
    - the 2-character minimum and cancelled requests;
    - keyboard selection;
    - "Sin resultados";
    - one failed group not hiding the others;
  - e2e `@FR-DSG-001.13 @BR-DSG-001.5`: the six scenarios above;
  - full web and mobile e2e on a reset database.

## Out of scope for this slice
- Actions in the palette ("Nueva asignación", "Registrar pago").
- Searching parents, teachers, assignments or files.
- Recent items.
- The palette in the family app or web-admin.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots of the palette (empty, with results, no results), light and dark, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
