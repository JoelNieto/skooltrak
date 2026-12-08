# DSG-001-S06 — Inset grouped lists, one chip per row

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.10 |
| **Status** | Done |
| **Branch** | `feat/DSG-001-S06-inset-lists` |
| **Estimate** | 2–3 days |
| **Source** | Design review, 2026-12-05 (references: iOS Settings and Mail's inset grouped lists, Things' task rows) |

## User-visible outcome
"Lists in the app look like the ones on my iPhone: rounded groups sitting on the page, and each row tells me its status once, without a pile of coloured labels."

## Today (code)
- **No shared list style.** Each screen declares its own full-bleed `.rows`/`.row` block (`margin-inline: -1rem`, `border-block` hairlines, `--ui-surface-1`): `courses/courses.ts`, `courses/course-detail.ts`, `assignments/tareas.ts`, `home/work-agenda.ts`, `home/attention-list.ts`, `home/child-detail.ts`, `schedule/schedule.ts`, `messages/messages.ts`, `notifications/notification-center.ts`, `messages/new-message.ts` (retired by COM-006-S06), `account/account.ts` (`.screens`, `.facts`). The school picker (`schools/school-picker.ts`) is the only inset list, as separate cards per row.
- **Rows with more than one chip, or the wrong chip:**
  - Cursos (`courses.ts` `.row-badges`): "1 vencida" (danger) and "1 pendiente" (warning) side by side.
  - Inicio's work agenda (`work-agenda.ts`): the chip is the assignment **type** (Nuevo, Tarea, Examen, Proyecto, Quiz, Ensayo, from `assignmentTypeOf`), a kind, not a status. The status is the group heading ("Vencidas", "Hoy", …).
  - The course page's Tareas, the Tareas screen and Horario already have one status chip ("Vencida", "Pendiente", "Entregado", "Presencial", "Ahora"). "Presencial" is a status in the data (`PRESENCIAL`), so it stays a chip.
- **Skeletons** are free-standing grey bars (`uiSkeleton`, `.skeletons`), not shaped like the rows.

## What changes
- **One inset grouped list style, shared.** A global class in `apps/mobile/src/styles.css` (e.g. `.inset-list` with `.inset-row`), used by every list above instead of its local copy:
  - the group sits inside the page gutter (1 rem each side), on `--ui-surface-1`, with `--radius-box` corners, a 1 px `--ui-line` border and `overflow: hidden`, so the pressed tint (MOB-001-S09) is clipped to the corners;
  - rows inside are separated by a hairline that starts where the text starts (after the icon or avatar), as in iOS; the last row has none;
  - a heading above a group ("Materias", "Vencidas", a day in Notificaciones or Tareas) sits in the gutter, aligned with the group's text;
  - dark mode uses the same tokens (night-raised on night).
  Local row content (avatars, icons, figures, meters) stays as it is.
- **Where it applies:** Inicio's alerts and work agenda, the one-child view, Cursos (Materias), the course page's Tareas, Notas and Asistencia, Tareas, Horario (recess included in the group), Mensajes, Notificaciones (one group per day), Nuevo mensaje's recipients, Más (Pantallas and the facts list) and the school picker (one group instead of separate cards; the chosen school keeps its marker).
- **One chip per row: the status.**
  - Cursos: the chip is the most urgent count, "N vencida(s)" when there is overdue work, otherwise "N pendiente(s)". When both exist, the pending count moves to the small text under the teacher's name: "Tomás Docente · 1 pendiente".
  - Inicio's work agenda: the type chip goes. The type becomes small text before the due phrase, "Examen · vence 23:59" (the due phrase is unchanged). The row has no chip, because the group heading is its status.
  - Rows that already have one status chip keep it.
- **Skeletons follow the rows.** While a list loads, it shows one inset group with three row-shaped placeholders (a circle and two bars), not loose bars. The `aria-busy` containers and their labels stay.
- **Unchanged:** every test hook (test ids, list, group, region and tab names, button and link names), the pressed states, the settle-in motion (MOB-001-S10), the attention rows' danger and warning tints (S03), the conversation unread pill and the notification dot. The course page's teacher card and numbers (S05) are not lists and stay as they are.

## Acceptance criteria
```gherkin
Scenario: Lists are inset groups on the page @FR-DSG-001.10
  Given Paula opens Cursos for Ana on a 375 pt wide screen
  Then the Materias list starts and ends 16 pt from the screen's edges
  And it has rounded corners on the page background
  And the same holds for Tareas, Horario, Mensajes, Notificaciones and Más

Scenario: A course row shows one chip @FR-DSG-001.10
  Given Ana's Matemáticas has 1 overdue and 1 pending piece of work
  Then its row in Cursos shows one chip, "1 vencida"
  And the row's small text reads "Tomás Docente · 1 pendiente"

Scenario: The work agenda shows the kind as text @FR-DSG-001.10
  Given Paula is on Inicio with an exam due today
  Then its row reads "Examen · " followed by its due phrase, and shows no chip

Scenario: Loading looks like the list @FR-DSG-001.10
  Given Cursos is loading
  Then a rounded group with row-shaped placeholders shows, marked busy
```

## Layers touched
- [ ] Nest, OpenAPI: none.
- [ ] `apps/mobile`: `styles.css` (shared inset list and skeleton row), and the list blocks in the files listed under *Today*, replacing their local `.rows` styles. `courses.ts` (one chip, pending in the small text), `work-agenda.ts` (type as text).
- [ ] Tests:
  - mobile unit tests: Cursos chip choice (overdue only, pending only, both), work agenda type text, skeleton shape;
  - update e2e that assert the old chips (`mobile/courses.spec.ts` "1 pendiente" as a chip) and any that rely on full-bleed geometry;
  - new e2e tagged `@FR-DSG-001.10`: inset geometry and radius on Cursos, Tareas, Horario, Mensajes, Notificaciones and Más at 375 pt, one chip on the Cursos row, the agenda's type text;
  - full mobile and web e2e on a reset database (shared styles).

## Out of scope for this slice
- Swipe actions on rows.
- Web lists and tables (S07).

## Done checklist
- [x] Acceptance criteria pass
- [x] Screenshots of Inicio, Cursos, Tareas, Mensajes and Más, light and dark, checked by the owner
- [x] FRD slice table + `capabilities.md` updated
