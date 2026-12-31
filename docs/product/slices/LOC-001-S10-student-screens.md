# LOC-001-S10 — Student screens: home, assignments, quizzes and attendance

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9 (these screens and the modules behind them) · BR-LOC-001.7, .8, .10 |
| **Status** | Done (merged 2026-12-30, #283) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a student who reads Skooltrak in English, I can see my day, hand in my work and check my attendance without meeting a word of Spanish that my school didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a student who reads in English
When they open Home, Assignments, an assignment, Quizzes, a quiz or Attendance
Then every label, status, empty, loading and error state, tooltip, screen-reader label and tab title is in English

@FR-LOC-001.7
Given a student in the middle of a class
When they open Home in English
Then the sentence about it reads naturally, as in "Now, until 8:40 AM"

@FR-LOC-001.7
Given a student who hands in a file
When it is sent, replaced, deleted, too big or refused
Then what they are told is in their language, with the reason

@BR-LOC-001.8
Given a course, assignment, instructions, quiz question or habit
When the student reads the screen in English
Then it is exactly as the school wrote it

@FR-LOC-001.9
Given a student who reads in English
When they open an assignment or a quiz they may not see
Then the refusal is in English, and says the same as for one that doesn't exist where it did so before

@FR-LOC-001.7
Given a student with a link to the old Entregas page
When they open it, or "Ver todas" on Home
Then they are in Asignaciones, and the menu has no Entregas

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail

@FR-LOC-001.7
Given the course page, which is still in Spanish
When anyone opens it in English
Then its kinds of work and dates read as they did before this slice
```

## Screens
| Screen | Route | Also seen by |
|---|---|---|
| Home | `/home` | — |
| Assignments | `/assignments` | Guardians, teachers, administrators |
| Assignment, with the hand-in form | `/assignments/:id` | The same; the form is only for students |
| Quizzes and one quiz | `/quizzes`, `/quizzes/:id` | Teachers and administrators, with their actions |
| Attendance | `/student/attendance` | — |

A student's courses, schedule and school announcements were done in S09.

## Design
- Texts by feature, as in S09: one area for the student's home and attendance, one for assignments, one for quizzes.
- The kinds of work, statuses and key figures of the student's home come from `libs/shared`, where S09 put both languages.
- The kinds of work and due dates that the assignment shares with the course page take the language as a value, Spanish if left out, until S16.
- Shared screens are translated whole, with what teachers and administrators see on them. The list of submissions a teacher reviews and the forms to create assignments and quizzes are S16.
- **Errors** of the student's home, reading assignments, hand-ins, quizzes and a student's attendance join the S04 catalog. Status codes don't change.

## *Entregas* goes away
*Entregas* (`/student/assignments`) showed sample work, never the school's, and its upload button did nothing. It leaves the student's menu, "Ver todas" on Home opens *Asignaciones*, where students do hand in their work, and the old address leads there (decided 2026-12-30).

## Spanish that changes
- When a hand-in is refused, the student reads the reason. It said only "Error al entregar la tarea."
- When a part of Home, or the student's own submission, can't be loaded, it says so, with a retry button. The error didn't draw.
- An assignment or a quiz that can't be loaded says why. It showed a technical text in English.
- When a submission can't be deleted or downloaded, or a quiz can't be deleted, the reason shows too. The quiz showed a technical text in English.
- The API's refusals about hand-ins, which existed only in English, are in Spanish.
- A quiz shows its description and questions. The page stopped after the title when the quiz came without its course.
- "Quizzes" instead of "Quizes", on the list and on a quiz. The quiz form keeps its own until S16.
- The buttons to download, delete and remove a file have names for screen readers.
- Tab titles name the screen.

## Out of scope for this slice
- The course page, submissions review, forms (S16); student record and grade report (S17); the mobile app (S23–S26).

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] The first page's download doesn't grow with the new texts (0.4 kB more, 1,644 kB)
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
