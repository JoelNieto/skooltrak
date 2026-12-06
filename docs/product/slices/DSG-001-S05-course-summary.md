# DSG-001-S05 — A course page that summarises

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.8, FR-DSG-001.9 · BR-DSG-001.1 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S05-course-summary` |
| **Estimate** | 2 days |
| **Source** | Design review, 2026-12-05 (references: Apple Fitness summaries, Things' project header) |

## User-visible outcome
"When I open my child's course, the top tells me what it is and when it meets, I can see who teaches it, and the three numbers I care about read at a glance."

## Today (code)
`apps/mobile/src/app/courses/course-detail.ts` (family app):
- **Header** (`.head`): painted with the course colour token (`--color-course-<key>`, L 48%) and white text. It shows a back button, "Child · group", the course icon tile, the course name (`h1`) and a schedule line from `scheduleText()` (`libs/shared/src/lib/parent-courses.ts`, e.g. "Lun a Vie · 7:30 a. m."). The schedule line is plain text; nothing links to Horario.
- **Teacher card**: initials avatar (`mob-row-avatar`, `data-testid="teacher-avatar"`), name, "Docente de la materia", and "Escribir" when the guardian may write.
- **Numbers** (`region "Resumen del curso"`): three bordered boxes (Promedio, Asistencia, Entregas) with a caption above a `.value`. An empty value shows "—".
- Data: `GET /api/v1/home/parent/child/:studentId/courses/:courseId` (`ParentCourseDetailResponse`, `apps/dashboard-backend/src/app/home/parent-courses.service.ts` `course()`). It has `teacherUserId` but no teacher photo. `User.image` holds a photo key or URL.

## What changes
- **Deep header.** A new token family `--color-course-<key>-deep` in `libs/ui/src/styles/theme.css` (same hue, lower lightness, around L 36%, with white text ≥ 7:1 in both themes). The course page header uses it in place of the base colour, so the header reads as one calm band and the course colour stays for dots, tiles and covers.
- **The schedule is the link to Horario.** The schedule line becomes a link with a chevron: "Lun a Vie · 7:30 a. m. ›", to `/schedule?child=<studentId>`. With no schedule, the line reads "Sin horario" and is not a link. The format stays the one Cursos uses (no new formatter).
- **Teacher photo.** The course response gets `teacherImageUrl: string | null`, resolved on the server with the same rules as other profile photos (a signed link for a stored photo, the URL itself for an external one, null otherwise). `mob-row-avatar` shows the photo when there is one, and the initials when there isn't or the image fails to load. The initials stay in the element for tests and screen readers.
- **Numbers without boxes.** Promedio, Asistencia and Entregas sit in one row on the page, separated by hairlines, each with the value (large, `type-num`) above its caption. Empty values say why, in small muted text in place of the number:
  - Promedio with no published grades: "sin notas"
  - Asistencia with nothing recorded: "sin registros"
  - Entregas with no work to hand in: "sin entregas"
- **Unchanged:** the tabs and panels, "Escribir", the band tint on Promedio, and every test hook: `course-detail`, `course-back`, `teacher-avatar`, `course-write`, `course-calendar`, the course-name heading, `region "Resumen del curso"` and its `.value` elements.

## Acceptance criteria
```gherkin
Scenario: The header summarises the course and links to Horario @FR-DSG-001.8
  Given Paula opens Matemáticas 7° E2E for Ana
  Then the header shows the course name and its schedule on the course's deep shade
  And white text on the header meets 4.5:1
  When she taps the schedule
  Then Horario opens for Ana

Scenario: The teacher's photo shows when there is one @FR-DSG-001.8
  Given the teacher has a profile photo
  Then the teacher card shows the photo
  Given the teacher has no photo
  Then the teacher card shows the initials

Scenario: The numbers sit in one row without boxes @FR-DSG-001.9
  Then Promedio, Asistencia and Entregas show in one row with no borders around them
  And the values use tabular figures

Scenario: An empty number says why @FR-DSG-001.9
  Given a course with no attendance recorded
  Then Asistencia reads "sin registros" instead of "—"
```

## Layers touched
- [ ] `libs/ui`: `--color-course-*-deep` tokens, light and dark, with the contrast spec extended (BR-DSG-001.1).
- [ ] `libs/shared`: `teacherImageUrl` on `ParentCourseDetailResponse`.
- [ ] Nest (`apps/dashboard-backend`): `parent-courses.service.ts` resolves the teacher's photo through the avatar service; unit test for photo, external URL and none.
- [ ] `apps/mobile`: `courses/course-detail.ts` (header, schedule link, numbers), `RowAvatar` image support.
- [ ] Tests:
  - mobile unit tests for the schedule link, "Sin horario", the empty reasons and the avatar fallback;
  - existing course-page e2e keeps passing (`courses.spec.ts`, `people.spec.ts`, `look.spec.ts`, `schedule.spec.ts`, `phone-feel.spec.ts`);
  - new e2e tagged `@FR-DSG-001.8` / `@FR-DSG-001.9`: header contrast, the schedule link opens Horario for the child, the numbers have no borders, and a teacher photo shows when the API returns one (route-intercepted).

## Out of scope for this slice
- Course cover photos on the course page (the response has none).
- Opening Horario on the course's own day.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots of the course page, light and dark, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
