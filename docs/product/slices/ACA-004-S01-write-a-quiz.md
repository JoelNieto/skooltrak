# ACA-004-S01 — Write a quiz

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.1 (the filter by state comes with S03), .2, .3 (the four types; reorder and copy come with S02); BR-ACA-004.1 (*Borrador* only), .2 (what is missing, shown while writing), .3, .6 (delete), .19, .20 |
| **Status** | Done (#287) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a teacher I can write a quiz for one of my courses, leave it half done and come back to it later."

## Acceptance criteria
```gherkin
Given a teacher with two courses
When they open Quizzes from the menu
Then they see the quizzes of those two courses, with course, questions, points and state
And no quiz of a course they don't teach

Given a teacher writing a new quiz
When they add a title, a course and a single choice question with three options, and save
Then the quiz is in the list as "Borrador" with 1 question and its points

Given a draft with an incomplete question
When the teacher saves it
Then it is saved, and the question says what is missing

Given a saved draft
When the teacher opens it again, moves an option to "correct" and saves
Then the change is there after reloading the page

Given a quiz with no attempts
When the teacher deletes it and confirms
Then it leaves the list

Given a teacher of another course
When they ask for the quiz by its address
Then they read "Quiz no encontrado"

Given a student
When they open Quizzes
Then the page says there are no quizzes yet
```

## Layers touched
- [x] Prisma migration: `QuizQuestion` `position` and `points` (empty while the teacher hasn't set them), no `timeLimit`, no type `MATCH`; `QuizQuestionOption` `position`, plain text. `Quiz` gets its new columns in the slices that use them. The old schedule and submission tables stay until S03 and S04 replace them.
- [x] Existing quizzes keep their questions, in their present order:
  - points are rounded to steps of 0.5 and capped at 100; 0 becomes empty;
  - options lose their formats and keep their text;
  - a *true or false* question with other options than those two becomes *single choice*; a *matching* one becomes a written answer.
- [x] Nest (`apps/dashboard-backend/src/app/quizzes`): rewritten service and controller; validated DTOs; formats cleaned on save; questions and options keep their ids when saved again; errors in the catalogue, in both languages
- [x] *Quizzes* in the menu for teachers and administrators
- [x] OpenAPI → `bun run openapi`
- [x] Angular: `quizzes/` rewritten (list, editor); the old form and page removed
- [x] Demo and e2e seeds follow the new columns
- [x] Tests: Nest unit (other organization, other teacher's course, student), Playwright tagged `@FR-ACA-004.1`, `.2`, `.3`, in Spanish and English, at 390 px and desktop

## Decisions made while building
- `/quizzes/new` and `/quizzes/:id` are the same page: the first save changes the address and nothing else. Typing during a save is kept and stays unsaved.
- One question is open at a time. A saved quiz opens with all of them closed, each with its type, points, text and what it is missing.
- What is missing shows once a question has been left or saved, never while it is first being written. It never stops a save; a title, a course, or points outside 0.5–100 in steps of 0.5 do.
- Changing the type keeps the options, so going back brings them again until the page is left.
- Below 640 px the list shows the title with the rest under it, and an *Ordenar por* select in place of the column headers.
- The shared text editor takes an accessible name, and reports a change only when its text changed.

## Out of scope for this slice
- Reordering, preview and copies (S02).
- Scheduling (S03) and everything the student does (S04).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] FRD slice table + `capabilities.md` updated
