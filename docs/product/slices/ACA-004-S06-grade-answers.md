# ACA-004-S06 — Grade written answers

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.14, .16, .17 (points and comments); BR-ACA-004.5 (the answer key), .11, .12, .13, .14, .19 |
| **Status** | Done (#299) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a teacher I grade the written answers of a group one after another, with points and a comment, and publish. If I marked the wrong option as correct, I fix it and everyone is graded again."

## Acceptance criteria
```gherkin
Given a group with written answers handed in
When the teacher chooses "Calificar respuestas"
Then they see one answer at a time, question by question, with the student, the points and a comment
And saving goes to the next answer waiting, without leaving the page
And they read how many are left

Given points below 0 or above what the question is worth
Then they are refused and the field says why

Given the last answer waiting of a student
When it is graded
Then the student's score is worked out

Given any answer that was handed in, one graded automatically included
When the teacher changes its points
Then the score follows and the change is kept with its author, time, previous and new points

Given a student who can already see the score
When the teacher changes points or the answer key
Then a reason of 3 to 300 characters is asked for

Given a question with the wrong option marked as correct
When the teacher corrects it
Then they read first how many scores would change
And everyone is graded again, except the answers with points set by hand

Given published results and a quiz closed for every group
Then the student reads the points and comment of their written answers

Given two people grading the same answer
Then the second is told that it changed and sees the new points before saving over them

Given another teacher, or a student
Then grading answers "Quiz no encontrado" or is refused
```

## Decisions
- **When an answer can be graded:** as soon as it is handed in, while the group is still open too. Publishing still needs the group closed.
- **Order:** by question, and within it by student, as in the results. The teacher can move freely, and return to the ones already graded.
- **Points** take one decimal, as the points of a question do.
- **Unanswered questions** stay at 0 and can't be given points: there is no answer to grade. If the question was wrong, the answer key is corrected.
- **What a student reads.** The comment and points of a written answer show with the right answers: results published and the quiz closed for every group (BR .11, .14), because a comment can give the answer away. If the teacher turned the right answers off, their written answers, points and comments still show then, without the closed questions.
- **"Can already see the score"** means: no written questions and handed in, or results published.
- **The answer key** is corrected from *Preguntas* on a started quiz, one question at a time and with its own confirmation, not with *Guardar*. Only which options are correct can change; a question keeps at least one, and exactly one where it takes one.
- **Points set by hand** win over the key, now and later. The teacher is told how many were kept.
- **Changes after publishing** show to students at once; results stay published.
- **History:** each answer shows its changes to the staff, in the attempt.
- **The reason for a new answer key** is asked for only when a score that a student can see changes.
- **A key that changes no points** leaves no record in the history.
- **While answers wait to be graded,** *Calificar respuestas* comes before *Publicar resultados*, which stays disabled.

## Data
- `QuizAnswer` gains `gradedById?`, `gradedAt?` (set only by a person) and `comment?`.
- New `quiz_score_revisions`: answer, previous and new points, reason, author, time.
- Nothing is removed.

## Layers touched
- [x] Prisma migration, with its tests on a real PostgreSQL
- [x] Nest: `GET /api/v1/quizzes/:id/to-grade`, `PATCH /api/v1/quiz-answers/:id`, `PUT /api/v1/quizzes/:id/questions/:questionId/key` (and what it would change), the history in the attempt, comments in the student's review
- [x] OpenAPI → `bun run openapi`
- [x] Angular: *Calificar respuestas* from *Resultados*, changing points in an attempt, correcting the key in *Preguntas*; the student's comments
- [x] Tests: Nest unit and http, races on PostgreSQL, web unit, Playwright tagged `@FR-ACA-004.14` and `.16`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- The gradebook (S07), the homes and notifications (S08), another chance (S09).
- Rubrics, and suggestions by a machine.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] FRD slice table + `capabilities.md` updated
