# DSG-001-S08 — One title, one action (web page headers)

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.12 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S08-page-headers` |
| **Estimate** | 2 days |
| **Source** | Design review, 2026-12-05 (references: Stripe Dashboard, Linear) |

## User-visible outcome
"Each page tells me where I am once and shows me the one thing I'm most likely to do next. Everything else is one click away under 'Más acciones', not a row of buttons competing for attention."

## Today (code)
- **Shared header.** `lib-page-header` (`libs/ui/src/lib/ui/components/page-header.ts`) has a title, subtitle, breadcrumbs and one optional primary action (`actionLabel`, `actionIcon`, `(action)`). It has no slot for other actions, so pages put extra buttons beside it. No unit spec; a story in `display.stories.ts`.
- **The title is said twice.** The last breadcrumb repeats the title on Canales, Mensajes directos, Bandeja, Archivos, Notificaciones, Finanzas, Libro de calificaciones and a channel page. Hand-written headers do the same: course, assignment, group, quiz and grade pages.
- **Headers with several actions** (all in `apps/web-dashboard/src/app/`):
  - `courses/course.ts`: up to five buttons. "Ver calendario" (family), "Preguntar en el curso" (primary), "Canal" (ghost), "Nueva asignacion" (primary) and "Editar", plus "Personalizar" on the cover.
  - `groups/group.ts`: "Estudiantes", which repeats the tab, and "Mensaje al grupo" (primary).
  - `students/student.ts`: "Boletín" (ghost) and "Editar" (primary).
  - `grades/grade.ts`: "Publicar" (primary) and "Eliminar" (danger).
  - `quizzes/quiz.ts`: "Editar" (primary) and "Eliminar" (danger).
  - `store/pages/store-layout.ts`: "Administrar tienda" (secondary) and "Carrito" (primary), plus the theme toggle.
- **A menu already exists.** `ui-row-actions` (`libs/ui/src/lib/ui/components/row-actions.ts`) is an `@angular/aria` menu (menu button, `role=menu`, `menuitem`, keyboard support) used for table rows, with danger items last.

## What changes
- **The header gets "Más acciones".** `lib-page-header` takes an optional list of secondary actions (the `UiRowAction` shape: id, label, icon, danger tone, hidden, link) and shows them in a menu next to the primary button. The trigger is a secondary button labelled "Más acciones" with the ellipsis icon. It reuses the row-actions menu, so the keyboard behaviour, roles and danger-last order are the same. With no secondary actions, nothing new shows.
- **The title is said once.** When the last breadcrumb has the same text as the title, the header drops it. Hand-written headers that repeat the entity name in the breadcrumb end the breadcrumb at the parent ("Inicio › Cursos", not "Inicio › Cursos › Matemáticas").
- **One primary per page, chosen by what the person is there to do:**
  - **Course page.** Staff who manage assignments get "Nueva asignación" as the primary. Families and students get "Preguntar en el curso". Everything else goes in "Más acciones": "Editar", "Canal", "Ver calendario". "Personalizar" stays on the cover, since it is about the cover.
  - **Group page.** The primary is "Mensaje al grupo". "Estudiantes" goes, because the tab already does that.
  - **Student page.** The primary is "Editar". "Boletín" moves to "Más acciones".
  - **Grade page.** The primary is "Publicar", or the "Publicada" badge once published. "Eliminar" moves to "Más acciones" (danger, still confirmed).
  - **Quiz page.** The primary is "Editar". "Eliminar" moves to "Más acciones" (danger, still confirmed).
  - **Store.** The primary is "Carrito". "Administrar tienda" moves to "Más acciones". The theme toggle stays where it is.
- **Labels and permissions don't change.** Every action keeps its label, permission check and behaviour. Only where it sits changes. "Nueva asignacion" gets its accent: "Nueva asignación".

## Acceptance criteria
```gherkin
Scenario: A page header has one primary action @FR-DSG-001.12
  Given the teacher opens Matemáticas 7° E2E
  Then the header shows one primary button, "Nueva asignación"
  And "Editar" and "Canal" are in "Más acciones"

Scenario: The more menu works from the keyboard @FR-DSG-001.12
  When the teacher focuses "Más acciones" and presses Enter
  Then a menu opens with its items as menu items
  And Escape closes it and returns focus to the button

Scenario: Families get the action that fits them @FR-DSG-001.12
  Given a student opens their course
  Then the primary button is "Preguntar en el curso"

Scenario: The title is not repeated in the breadcrumb @FR-DSG-001.12
  Given an admin opens Archivos
  Then the breadcrumb does not end with "Archivos"
  And the page has one heading "Archivos"

Scenario: Destructive actions are in the menu, last @FR-DSG-001.12
  Given a teacher opens a quiz
  Then "Eliminar" is the last item in "Más acciones", in the danger style
```

## Layers touched
- [ ] Nest, OpenAPI: none.
- [ ] `libs/ui`: `page-header.ts` (secondary actions menu, the breadcrumb rule), a story, and a new `page-header.spec.ts`.
- [ ] `apps/web-dashboard`: `courses/course.ts`, `groups/group.ts`, `students/student.ts`, `grades/grade.ts`, `quizzes/quiz.ts`, `store/pages/store-layout.ts`, and the hand-written breadcrumbs (course, assignment, group, quiz, grade).
- [ ] Tests:
  - `page-header.spec.ts`: one primary, the menu with danger last, no menu without secondary actions, and the duplicate last breadcrumb dropped;
  - update e2e that click moved buttons: `courses/course-page.spec.ts` ("Ver calendario"), `courses/course-homeroom.after.spec.ts` ("Canal"), and any others that click "Editar", "Canal", "Boletín", "Eliminar" or "Administrar tienda" in a header;
  - new e2e `@FR-DSG-001.12`: one primary on the course page for a teacher and for a student, the menu by keyboard, and no repeated breadcrumb on Archivos;
  - full web and mobile e2e on a reset database (shared component).

## Out of scope for this slice
- Section headers inside a page (finance "Cargos" and "Asignaciones"), the embedded channel toolbar, Mensajes directos' "Preferencias" in the sidebar, and Horario's print button. These are already in the page, not in its header.
- Web-admin, whose headers already have at most one action.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots of the course page (teacher and student), a student, a quiz and Archivos, light and dark, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
