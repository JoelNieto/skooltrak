# LOC-001-S15 — Teacher: home, gradebook with CSV, attendance

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9, .13 (the gradebook's CSV) · BR-LOC-001.7, .8, .10, .11 |
| **Status** | In review |
| **Estimate** | 8 days, built in two parts: gradebook; home and attendance |

## User-visible outcome
"As a teacher who reads Skooltrak in English, I can see my day, grade and take attendance without meeting a word of Spanish that my school didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a teacher who reads in English
When they open their home page, the gradebook, a grade, or take or correct attendance
Then every label, status, count, empty, loading and error state, dialog, toast, screen-reader label and tab title is in English

@FR-LOC-001.9
Given a teacher who reads in English
When saving grades or attendance is refused
Then the reason is in English, with the same status as before

@FR-LOC-001.7
Given a teacher with grades or attendance typed and not saved
When they switch language
Then everything typed is kept, and nothing is saved or published

@FR-LOC-001.13
Given the gradebook of a course
When a teacher exports it
Then the headings, statuses and file name are in their language, and the grades have the same values and decimals in both

@BR-LOC-001.8
Given a student, course, group, period, category, grade title, comment or reason
When it is read in English
Then it is exactly as it was written

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail
```

## Screens
| Screen | Route | Seen by |
|---|---|---|
| Gradebook, and its tab in a course | `/teacher/gradebook`, `/courses/:id` | Who manages grades |
| A grade | `/grades/:id` | Who sees grades |
| Teacher home | `/home` | Teachers |
| Take and correct attendance, and its tab in a course | dialog, `/courses/:id` | Who manages attendance |

## Design
- Text areas `gradebook`, `attendance` and `teacherHome`. Attendance and grade statuses have one bilingual table each, which S16 and S17 reuse.
- The gradebook and attendance tabs of a course are translated here because they are the same components; the rest of the course page is S16.
- **Errors** of grades, attendance and teacher home join the S04 catalog. Status codes don't change.
- **CSV**: same columns, separator and encoding. Nothing reads this file back in.
- `EX` is what a teacher types for an excused grade, in both languages.

## Spanish that changes
- Saving in a period that closed meanwhile gives that reason. It said that another person had changed the grades.
- When a request fails, the message is in plain words, and a list that can't be loaded offers to try again.
- A course's attendance list updates after a session is created or corrected.
- The window to change a score on a grade's page opens, and takes decimals.
- A card of the home page that can't be loaded says so. Some were hidden or looked empty.
- Missing accents ("Calificación", "Título") and tab titles that name the screen.

## Out of scope for this slice
- The rest of the course page, assignments, quizzes, files and groups (S16); student records and the grade report (S17); closing periods (S19).
- `/teacher/attendance` and `/teacher/reports`, which show sample data and aren't connected yet.

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
