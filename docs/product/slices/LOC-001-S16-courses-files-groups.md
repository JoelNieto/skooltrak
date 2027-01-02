# LOC-001-S16 — Teacher: course page, assignments, quizzes, files, groups

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9 · BR-LOC-001.7, .8, .10, .11 |
| **Status** | Done |
| **Estimate** | 14 days, in four parts: course page and course list; assignments, quiz leftovers and files; groups and habits; the group's schedule |

## User-visible outcome
"As a teacher who reads Skooltrak in English, I can open a course, set and review work, share files and look after my group without meeting a word of Spanish that my school didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a teacher who reads in English
When they open their courses, a course and any of its tabs, create an assignment, review submissions, use their files or open a group
Then every label, status, count, empty, loading and error state, dialog, toast, screen-reader label and tab title is in English

@FR-LOC-001.7
Given a student, a guardian or a homeroom teacher who reads in English
When they open a course
Then what they see of it is in English too

@FR-LOC-001.9
Given a teacher who reads in English
When a change to a course, assignment, file, group, schedule or habit is refused
Then the reason is in English, with the same status as before

@FR-LOC-001.7
Given a form of these screens with something typed
When the language is switched
Then everything typed or chosen is kept, and nothing is saved

@BR-LOC-001.8
Given a course, subject, group, category, assignment, file, habit, room or comment
When it is read in English
Then it is exactly as it was written

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail
```

## Screens
| Screen | Route | Part |
|---|---|---|
| Course list for staff, with its filters | `/courses` | 1 |
| Course page: header, Resumen, Asignaciones, Calificaciones, Ponderación, Participantes, Canales, Recursos, colors and cover, roster | `/courses/:id` | 1 |
| Create an assignment; review submissions | dialog, `/assignments/:id` | 2 |
| What is left of quizzes | `/quizzes/…` | 2 |
| My files, sharing | `/files` | 2 |
| Groups; a group's Inicio, Estudiantes, Cursos, Hábitos y actitudes | `/groups`, `/groups/:id` | 3 |
| A group's schedule and its editor | `/groups/:id` | 4 |

## Design
- Text areas `course`, `files` and `groups`; assignments and quizzes add to the areas they have. Each shared table (kinds of work, due labels, channel kinds and states) exists once, in both languages.
- Code compares values, never the text on screen.
- **Errors** of courses, assignments, files, groups, schedules and habits join the S04 catalog. Status codes don't change.
- A new course's starting categories are stored when it is created and count as the school's own names (BR .8).

## Words
| Spanish | English |
|---|---|
| Ponderación | Weighting |
| Asignación | Assignment |
| Entrega · Por revisar · Revisada | Submission · To review · Reviewed |
| Recursos | Resources |
| Portada | Cover |
| Hábitos y actitudes | Habits and attitudes |
| Conversación del curso · Preguntas al docente · Solo anuncios | Course conversation · Questions for the teacher · Announcements only |
| Compartidos conmigo · Solo ver · Puede editar | Shared with me · Can view · Can edit |

## Spanish that changes
- "No group found" and the errors of files and habits, which were in English.
- A list that can't be loaded says so and offers to try again. The homeroom sections of the course list disappeared instead.
- Failed requests show plain words.
- Missing accents ("Ponderación", "Título", "Formulario inválido"), "Plan de estudio" everywhere, *tú* instead of *usted* in habits, and tab titles that name the screen.
- The schedule: a clash the server refuses names the times in the reader’s clock format ("12:30 p. m."), a count of one reads "1 clase" and "1 día", and a failed save shows plain words.

## Out of scope for this slice
- Student records and the grade report (S17); teacher records (S18); the administrator's course pages (S19), except the filters they share.

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7) and the words above
- [x] FRD slice table + `capabilities.md` updated
