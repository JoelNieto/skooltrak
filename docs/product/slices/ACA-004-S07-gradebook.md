# ACA-004-S07 — Scores to the gradebook

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.18, .19; BR-ACA-004.15, .16, .17, .18, .19 |
| **Status** | Done (#300) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a teacher I mark a quiz as counting toward the grade. When a group's results are out, I send the scores to the gradebook and they arrive as grades in a draft column. If a score changes later, I see which cells would change and send them again."

## Acceptance criteria
```gherkin
Given a quiz marked "Cuenta para la nota" with its category and period
And a group whose results are published
When the teacher sends the scores
Then the gradebook has one draft column with the quiz's title, in that category and period
And each student's score is on the course's scale, with one decimal
And whoever didn't take the quiz has an empty cell

Given a course on a 1.0 to 5.0 scale
Then 10 of 20 points is 3.0 and 14 of 20 is 3.8

Given a second group published later
When the teacher sends again
Then its scores join the same column

Given a score that changed after it was sent, or a cell edited in the gradebook
When the teacher sends again
Then they read each cell with its present and its new grade, and choose which ones to change
And nothing changes until they confirm

Given a column that is already published
Then changing its cells asks for a reason of 3 to 300 characters and keeps a revision of each

Given a period that no longer accepts grades
Then sending is refused with the reason, as in the gradebook

Given a cell that someone changed while the teacher was deciding
Then nothing is saved and the teacher sees the list again

Given a quiz that doesn't count, or a teacher without permission for grades
Then there is nothing to send

Given another teacher, or a student
Then they get "Quiz no encontrado" or are refused
```

## Decisions
- **Where it is marked:** *Programación*, in a card of its own that saves by itself, at any time, also after the quiz closed. Counting toward the grade needs a category of the course and a period. The period proposed is the one that contains the latest closing date, in the school's timezone; with none, the teacher chooses.
- **Who:** whoever manages the quiz and also has the permission for grades. Without it, the card and the sending don't show.
- **Where it is sent:** *Resultados*, one action for the whole quiz: *Enviar al libro de calificaciones*. It takes every group whose results are out and says which ones are still missing.
- **"Published"** for a quiz with no written questions means that the group has closed (BR .13).
- **The conversion** lives in `libs/shared` next to `scoreError`: `minimum + (maximum − minimum) × points ÷ total`, to one decimal, halves up, worked out in whole numbers so that no 3.35 turns into 3.3.
- **The column** takes the quiz's title and its latest closing date, and starts as a draft. The gradebook publishes it, as any other (ASM-001 FR .7); sending never does.
- **Once it exists,** its title, category and period are the gradebook's: the quiz shows them with a link and no longer changes them (`409`).
- **Sending again** lists what is new, what would change (present and new grade) and how many are the same. What fills an empty cell is chosen from the start; what would replace a grade or an *Exento* isn't until the teacher chooses it.
- **Empty and "didn't take it"** are never sent: that cell stays as it is, also if it has a grade.
- **No longer in the course:** a student who left it gets no grade; the list says how many.
- **Deleting the column** in the gradebook keeps the quiz; sending again makes a new one. **Deleting a quiz** (only without attempts) keeps the column.
- **Results taken back** by an administrator leave the cells already sent; that group isn't sent again until it is published.
- **Copying a quiz,** or changing its course, starts without counting toward the grade.
- **Notifications** stay as they are: publishing the column tells the families, as today.

## Data
- `Quiz` gains `counts` (false), `bucketId?` and `periodId?` (both `SetNull`).
- `Grade` gains `quizId? @unique` (`SetNull`). A column has an assignment or a quiz, never both: the database checks it.
- Nothing is removed.

## Layers touched
- [x] Prisma migration, with its tests on a real PostgreSQL
- [x] `libs/shared`: from points to a grade
- [x] Nest: `GET`, `PATCH` (the settings) and `POST` (send) `/api/v1/quizzes/:id/gradebook`; the column in the gradebook tells its quiz
- [x] OpenAPI → `bun run openapi`
- [x] Angular: the settings, sending and sending again, links between the quiz and its column in the gradebook
- [x] Tests: Nest unit and http, races on PostgreSQL, web unit, Playwright tagged `@FR-ACA-004.18` and `.19`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- The homes and notifications (S08), another chance (S09).
- Changing how the gradebook publishes or tells the families.

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong role or another school refused (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] ASM-001 §9 no longer lists quizzes as out of scope
- [x] FRD slice table + `capabilities.md` updated
