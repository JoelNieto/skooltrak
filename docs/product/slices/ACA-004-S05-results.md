# ACA-004-S05 — Scores and results

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.8 (the result), .13, .15, .17; BR-ACA-004.1 (*Publicado*), .10, .11, .13, .14, .19 |
| **Status** | Done (#295) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a student I see my score as soon as I hand in a quiz with no written answers, and what I got right once it has closed for everyone. As a teacher I see how each group did, who is missing and which questions were hard, and I publish the results."

## Acceptance criteria
```gherkin
Given a quiz with no written answers
When a student hands it in, or their time runs out
Then the closed questions are graded and the student reads their score at once
And they read that the right answers come when the quiz closes for every group

Given a multiple choice question
Then it gives all its points only when exactly the correct options are chosen, and none otherwise
And an unanswered question gives 0

Given a quiz with no written answers that has closed for every group
When the student opens it
Then each question shows their answer, the correct one and its points

Given a quiz still open for another group
Then the student sees only their total score
And no answer of the API to them carries the correct options or the points of a question

Given a teacher who turned off showing the right answers
Then students see their score and never the right answers

Given a quiz with written answers
When a student hands it in
Then they read "Tu docente publicará los resultados" and no score
When the group has closed, nothing is left to grade and the teacher publishes
Then the student sees the score

Given a quiz with written answers still to grade, or a group that hasn't closed
When the teacher tries to publish
Then it is refused and they read why

Given published results
Then a teacher can't take them back, and an administrator can

Given a scheduled group
When the teacher opens "Resultados"
Then they see who handed it in, who is taking it and who hasn't started, each score, the average and the share of right answers per question
And they can open any attempt that was handed in

Given a quiz handed in before this slice
Then it is graded too

Given another teacher, or a student
Then the results answer "Quiz no encontrado" or are refused
```

## Decisions
- **When it is graded.** On handing in, in the same transaction. Attempts handed in by the clock, and those from before this slice, are graded by the job of every minute, and by any read that finds one first.
- **Score** is the sum of the points of every question. It stays empty while a written answer waits to be graded. A blank written answer gives 0 and waits for nobody (BR .10).
- **Written answers are graded in S06.** Until then, a quiz with written answers can only be published when nobody wrote in them.
- **"With written answers"** means that the quiz has a written question, whether or not this student answered it.
- **The average** counts the attempts handed in that already have a score. The share of right answers per question counts the attempts handed in; for a written question it is the average of its points, once none is waiting to be graded. While some attempts have no score yet, the average says how many it counts.
- **Who is in a group's results:** the students of the group enrolled in the course, plus anyone who started the quiz with that group's schedule and has since moved.
- **Published results lock the group's times.** To change them, an administrator takes the results back first. With no written answers there is nothing to publish, and closing times can still change: if a closed quiz is opened again, the right answers are hidden again, and the teacher is told that students may have seen them.
- **Showing the right answers** is chosen in *Programación*, on unless the teacher turns it off, and can change at any time.
- **No grade yet.** Scores are shown in points and as a percentage. The course's scale arrives with S07.

## Data
- `Quiz` gains `showAnswers` (true).
- `QuizSchedule` gains `resultsPublishedAt?` and `resultsPublishedById?`.
- `QuizAttempt` gains `score?` and `gradedAt?` (when its closed questions were graded).
- `QuizAnswer` gains `points?`. Who graded it, and the comment, arrive with S06.
- Nothing is removed.

## Layers touched
- [x] Prisma migration, with its tests on a real PostgreSQL
- [x] Nest: `GET /api/v1/quizzes/:id/results?classGroupId=`, `GET /api/v1/quizzes/:id/attempts/:attemptId`, `POST` and `DELETE /api/v1/quizzes/:id/schedules/:classGroupId/publish`, `showAnswers`, the *Publicado* state in the list and its filter; the score and the right answers in `GET /api/v1/me/quizzes` and `/:id`; the job
- [x] OpenAPI → `bun run openapi`
- [x] Angular: the *Resultados* tab, one attempt, publishing, the choice in *Programación*; the student's score, waiting and review
- [x] Tests: Nest unit and http, web unit, Playwright tagged `@FR-ACA-004.13`, `.15` and `.17`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Grading written answers, changing a score and correcting the answer key (S06).
- The gradebook (S07), the homes and notifications (S08), another chance (S09).
- Exporting the results.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] FRD slice table + `capabilities.md` updated
