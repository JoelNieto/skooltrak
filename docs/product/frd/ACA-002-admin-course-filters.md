# ACA-002 — Admin course list: smart filters

| | |
|---|---|
| **Status** | In build (S01–S02 shipped; S03–S04 in review) |
| **Context** | ACA — Academics (see [capabilities](../capabilities.md#aca-academics)) |
| **Owner** | — |
| **Last updated** | 2026-12-06 |
| **Related** | [ACA-001](ACA-001-course-experience.md) (subject areas, BR-ACA-001.14; course roster, BR-ACA-001.15) · [DSG-001-S07](../slices/DSG-001-S07-web-tables.md) (web tables, `tableQuery`) · current code: `apps/web-dashboard/src/app/admin/pages/courses.ts`, `apps/dashboard-backend/src/app/courses/courses.service.ts` (`findAll`, `count`), `libs/ui/src/lib/ui/services/table-query.ts` |

## 1. Problem & outcome
A school admin manages every course of a school from *Administración → Cursos* (`/admin/courses`). Today the table can only be searched by name or code and filtered by one study plan. A school easily has 100+ courses (subjects × plans), so the admin can't answer the questions they come with:
- "What does 7.° grado have?" (there is no grade filter; plans have to be picked one by one)
- "Which courses does Prof. Rodríguez teach?" and "Which courses have no teacher yet?"
- "Is every course ready for the year: does it have students and a timetable?"

When this ships, the admin narrows the list by grade, study plan, subject, area and teacher, and sees chips with counts for the courses that still need setup: *Sin docente*, *Sin estudiantes*, *Sin horario*. A filtered view lives in the URL, so it survives a reload and can be shared with a colleague.

**Success metric:** *proposal:* at the start of the school year, the number of courses with no teacher, no students or no timetable in each school drops to 0 within the first two weeks. It is measurable from the same counts the chips show (FR .6).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| School admin (`ORG_ADMIN`) | Filter, sort and count the admin course list; see setup-gap counts | `VIEW_COURSES` (API); the `/admin` area is behind `MANAGE_SCHOOLS` (route guard) | Organization; the school chosen in the school switcher (BR .1) |
| School admin on *Cursos* (`/courses`) | The same filters and chips on the staff card grid (S04) | `VIEW_COURSES` + `MANAGE_COURSES` | Organization; the school chosen in the school switcher |
| Teacher | On *Cursos* (`/courses`): Grado, Plan de estudios, Asignatura and the area chips over their own courses (S04, BR .12). No *Docente* filter, no *Necesitan atención* | `VIEW_COURSES` | Own courses (BR .2) |
| Student, parent | Nothing new: they get *Mis cursos*. If they call the API with the new parameters, their role scope still applies (BR .2) | `VIEW_COURSES` | Enrolled courses / children's courses |

No new permission.

## 3. Functional requirements

### Filter menu
- **FR-ACA-002.1**: The admin can filter the course list by **Grado** (the study plan's `Degree`). The *Plan de estudios* dropdown then lists only that grade's plans (BR .4).
- **FR-ACA-002.2**: The admin can filter by **Asignatura**, picking it from a searchable combobox of the organization's subjects.
- **FR-ACA-002.3**: The admin can filter by **Docente**, picking from a searchable combobox of the organization's teachers. Its first option is *"Sin docente"*, which shows the courses with no teacher (BR .5).
- **FR-ACA-002.4**: Each active filter of the menu shows as a removable chip under the toolbar (*"Grado: 7.°"*, *"Plan: …"*, *"Asignatura: …"*, *"Docente: …"*), followed by *"Limpiar filtros"*, which also shows when only a quick chip (area, *Necesitan atención*) is on. A filter is shown once: quick chips show their own state by being pressed, so they get no removable chip. Filters combine: a course is listed when it matches all of them and the search (BR .3).

### Quick chips with counts
- **FR-ACA-002.5**: Above the table, compact **area chips** show *"Todas · n"* plus one chip per subject area among the school's courses, each with its count (BR .7). Choosing one filters the list to that area; choosing *"Todas"* removes the area filter.
- **FR-ACA-002.6**: A **"Necesitan atención"** group, in the warning tone and on the same row as the area chips on wide screens, shows a chip for each setup gap that has at least one course, with its count: *"Sin docente · n"*, *"Sin estudiantes · n"*, *"Sin horario · n"* (BR .5, .8, .9). Choosing one filters the list to those courses; a second click turns it off. When no course has a gap, the row is not shown.
- **FR-ACA-002.7**: The counts on the area and *"Necesitan atención"* chips follow the other filters and the search: they count what the list would show if that chip were chosen (BR .10).

### Table
- **FR-ACA-002.8**: The table has an **Estudiantes** column with each course's student count (BR .8). It can be sorted.

### *Cursos* (`/courses`), the staff card grid
- **FR-ACA-002.10**: A school admin on *Cursos* gets the same search, filter menu, area chips and *Necesitan atención* chips as FR .1–.7 above the course cards, with the same counts and chips (BR .1–.11). Cards stay ordered by name.
- **FR-ACA-002.11**: A teacher on *Cursos* gets the search, *Grado*, *Plan de estudios*, *Asignatura* and the area chips, over their own courses only (BR .12). The homeroom section *Cursos de {grupo}* (FR-ACA-001.18) is not filtered.

### Shareable view
- **FR-ACA-002.9**: On `/admin/courses` and `/courses`, the search, filters, sort, page and page size are kept in the page URL. Reloading the page or opening the link shows the same view; the browser's back button goes back to the previous view (BR .11).

## 4. Business rules
- **BR-ACA-002.1**: The list, its counts and every filter are limited to the caller's organization and to the `schoolId` of the school switcher. A `schoolId` of another organization is refused with **403** *"La escuela no pertenece a tu organización"* (existing BR-ACA-001.4).
- **BR-ACA-002.2**: The caller's role scope (students: enrolled courses; parents: their children's; teachers: their own) is applied after the filters and can't be widened by them. A teacher who sends `teacherId` of a colleague gets an empty list.
- **BR-ACA-002.3**: Filters are combined with AND. An id filter (`degreeId`, `studyPlanId`, `subjectId`, `teacherId`) that doesn't belong to the caller's organization matches nothing: the list is empty, with no error and no data from the other organization. A value that isn't a string is refused with **400** by validation.
- **BR-ACA-002.4**: *Plan de estudios* lists only the plans of the chosen grade. When the grade changes and the chosen plan is not one of its plans, the plan filter is cleared. Choosing a plan with no grade chosen leaves the grade alone.
- **BR-ACA-002.5**: *"Sin docente"* means `Course.teacherId` is null. It is sent as `teacherId=none`. The *Docente* filter and the *"Sin docente"* chip are the same filter: turning one on shows the other as on.
- **BR-ACA-002.6**: The search keeps its current behaviour: name, code or short name contains the text, ignoring case.
- **BR-ACA-002.7**: Areas follow BR-ACA-001.14: the subject's `area` trimmed and compared ignoring case; a subject with no area counts as *"Otras"*, sent as `area=__other__`. Chips are ordered alphabetically, with *"Otras"* last.
- **BR-ACA-002.8**: A course's students are its enrollments that are not excluded (`ACTIVE_ENROLLMENT`, BR-ACA-001.15). *"Sin estudiantes"* is a course with none of them.
- **BR-ACA-002.9**: *"Sin horario"* is a course with no `ClassGroupWeeklySchedule` row.
- **BR-ACA-002.10**: A chip's count applies every other active filter and the search, but not the chip's own group: area counts ignore the area filter; each *"Necesitan atención"* count ignores the *needs* filter. Counts never include courses outside BR .1 and .2.
- **BR-ACA-002.12**: On `/courses`, the full filter set is shown to callers with `MANAGE_COURSES`; everyone else on the staff view gets the teacher subset (FR .11). Hiding is only the UI: the API applies the role scope whatever is sent (BR .2), so a teacher's counts and lists never include other teachers' courses.
- **BR-ACA-002.11**: The URL holds only values that differ from the defaults (default sort *Nombre ↑*, page 1, page size 10, no filters). Invalid values in the URL (an unknown sort key, a page size that isn't offered, a page below 1) fall back to the default; an id that matches nothing gives an empty list (BR .3). Typing in the search replaces the current history entry instead of adding one per keystroke.

## 5. Data
- Entities read: `Course`, `StudyPlan` (`degreeId`), `Degree`, `Subject` (`area`), `Teacher`, `CourseEnrollment`, `ClassGroupWeeklySchedule`. **No schema change.**
- Tenancy: every read is filtered by `organizationId`, the validated `schoolId` and the role scope (BR .1–.2).
- Performance: counts use `count` / `groupBy` queries with the same `where` as the list; no per-row queries. The Estudiantes column uses `_count` on `enrollments` filtered by `ACTIVE_ENROLLMENT`.
- Audit: none (read-only).

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/courses` | New optional query parameters: `degreeId`, `subjectId`, `teacherId` (an id or `none`), `area` (an area or `__other__`), `needs` (`no-teacher` \| `no-students` \| `no-schedule`). Each row gains `studentCount`; `orderBy=students` sorts by it | `VIEW_COURSES` | .1–.4, .6, .8 |
| `GET /api/v1/courses/count` | Accepts the same parameters, so the count matches the list | `VIEW_COURSES` | .4 |
| `GET /api/v1/courses/facets` *(new)* | `{ areas: [{ key, label, count }], needs: { noTeacher, noStudents, noSchedule } }` for the same parameters (BR .10) | `VIEW_COURSES` | .5–.7 |

The parameters live in a new `CourseListQueryDto` that extends `FetchDataQueryDto`, so the other list endpoints don't change. The `teacherId` and `degreeId` fields already on `FetchDataQueryDto` are not used by courses today; the DTO re-declares them with their course meaning. Events / side effects: none.

## 7. UX
- Entry point: *Administración → Cursos* (`/admin/courses`). No new route or sidebar item.
- Layout, from the `ui-table-toolbar` pattern: search · *Filtros* menu (Grado, Plan de estudios, Asignatura, Docente) · course count; active-filter chips and *"Limpiar filtros"*; area chips; *"Necesitan atención"* chips; table; paginator.
- States: loading keeps the previous rows (`listState`); a filter with no matches shows `uiTableNoResults` with *"Limpiar filtros"*; a school with no courses shows *"Aún no hay cursos"*; an API error shows `uiTableError` with *Reintentar*. While the counts load, the chips keep their previous counts.
- Design-system components: `ui-table-panel`, `ui-table-toolbar`, `ui-table-search`, `ui-filter-menu`, `ui-field` + `select[uiSelect]`, `ui-combobox` (the subject combobox in `shared/subject-combobox.ts`, plus a teacher one built the same way), `ui-filter-chip`, `button[uiChip]` + `ChipCount`, `ui-table-count`, `table[uiTable]` + `uiSortHeader`, `ui-paginator`. No one-off markup, no raw palette colours.

## 8. Non-functional
- Performance: the list and the counts each answer in < 300 ms for a school of 500 courses (p95, local). Counts are one request, not one per chip.
- Accessibility: chips are toggle buttons with `aria-pressed`; each count is part of the accessible name (*"Sin docente, 3 cursos"*). The filter menu and comboboxes work from the keyboard.
- i18n: all UI copy in Spanish, as quoted above.
- Privacy: only course, subject, plan and teacher names are shown; student counts are aggregates.

## 9. Out of scope
- Saved or named views (out of scope in DSG-001-S07; the URL covers sharing).
- Active/archived courses: `Course` has no status field.
- A class-group (section) filter: courses only reach groups through the study plan, so it would repeat *Plan de estudios*.
- Choosing several values in one filter (multi-select).
- Bulk actions on the filtered rows (for example, assigning a teacher to every *"Sin docente"* course).
- The families' *Mis cursos* (it keeps its own area chips, FR-ACA-001.7).

## 10. Open questions
- [x] Is "Sin docente" a menu option, a chip or both? *Both, one filter (BR .5).*
- [ ] Should *"Sin horario"* only count courses whose study plan has class groups? (A plan without groups can't have a timetable yet.) *Proposed: count every course; revisit after S02.*
- [ ] Should *Estudiantes* link to the course's *Participantes* tab? *Deferred.*

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [ACA-002-S01](../slices/ACA-002-S01-filter-menu.md) | Filter by grade, plan, subject and teacher (incl. *Sin docente*) | .1–.4 | Done |
| [ACA-002-S02](../slices/ACA-002-S02-chips-with-counts.md) | Area and *Necesitan atención* chips with counts; Estudiantes column | .5–.8 | Done |
| [ACA-002-S03](../slices/ACA-002-S03-url-state.md) | Filters, sort and page kept in the URL | .9 | In review |
| [ACA-002-S04](../slices/ACA-002-S04-staff-courses-filters.md) | The same filters on *Cursos* (`/courses`): full set for admins, subset for teachers | .10–.11, .9 | In review |
