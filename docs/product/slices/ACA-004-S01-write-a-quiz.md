# ACA-004-S01 — Write a quiz

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.1, .2, .3 (single choice, true or false); BR-ACA-004.1 (*Borrador* only), .3, .6 (delete), .19, .20 |
| **Status** | Proposed (waits for the FRD's Q4) |
| **Branch** | `feat/ACA-004-S01-write-a-quiz` |
| **Estimate** | 3 days |

## User-visible outcome
"As a teacher I can write a quiz for one of my courses, leave it half done and come back to it later."

## Acceptance criteria
```gherkin
Given a teacher with two courses
When they open Quizzes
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
- [ ] Prisma migration: `Quiz` new columns; `QuizQuestion` `position`, `points`, no `timeLimit`; `QuizQuestionOption` `position`. Existing quizzes keep their questions, in their present order. The production row counts are checked and reported before it runs. The old schedule and submission tables stay until S03 and S04 replace them.
- [ ] Nest (`apps/dashboard-backend/src/app/quizzes`): rewritten service and controller; validated DTOs; formats cleaned on save; errors in the catalogue, in both languages
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular: `quizzes/` rewritten (list, editor); the old form and page removed
- [ ] Demo and e2e seeds follow the new columns
- [ ] Tests: Nest unit (other organization, other teacher's course, student), Playwright tagged `@FR-ACA-004.1`, `.2`, `.3`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Multiple choice, written answers, reordering, preview and copies (S02).
- Scheduling (S03) and everything the student does (S04).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] Every screen looked at in both languages, at 390 px and desktop width
- [ ] FRD slice table + `capabilities.md` updated
