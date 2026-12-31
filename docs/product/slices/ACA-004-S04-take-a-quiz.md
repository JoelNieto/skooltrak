# ACA-004-S04 — Take a quiz

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.8 (no result yet), .9, .10, .11, .12, .23; BR-ACA-004.5, .7, .8, .9, .11, .19 |
| **Status** | Done (#292) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a student I see the quizzes I have, take one on my phone or a computer without losing what I answered, and hand it in. As a teacher I choose whether they see all the questions or one at a time."

## Acceptance criteria
```gherkin
Given a quiz scheduled for 7° A
When a student of 7° A enrolled in the course opens Quizzes
Then it is in "Próximos" before it opens, in "Abiertos ahora" while it is open and in "Anteriores" after
And a student of another group, or not enrolled in the course, doesn't see it

Given an open quiz
When the student opens it
Then they read the instructions, the questions, the points, the time limit, the closing time and that there is one attempt
And no question has been sent to the page yet
When they press "Comenzar"
Then the questions appear and the clock runs

Given a quiz being taken
When the student answers
Then the page says "Guardado"
When they reload, or go on from another device
Then their answers are there and the clock has kept running

Given a connection that is lost
Then the page says so and keeps the answers
When it comes back
Then they are saved by themselves

Given a quiz set to one question at a time
Then the student goes back and forward, jumps to any question and sees which have no answer
And the preview shows it the same way

Given a quiz with unanswered questions
When the student presses "Entregar"
Then they read which ones, and can go to each
When they confirm
Then it is handed in and can't be changed

Given a time limit of 30 minutes and a group that closes in 20
Then the student has 20 minutes
When the time runs out, with the page open or closed
Then what was saved is handed in, at that time

Given two tabs, or a double click
When both start the quiz
Then there is one attempt

Given a quiz that isn't open yet, has closed, or isn't theirs
When the student tries to start it
Then it is refused, and they read why
And no answer of the API to a student carries the correct options

Given a student who has started
Then the teacher can't change the questions, the time limit or the way they are shown
```

## Decisions
- **One at a time or all together** (FR .23) is chosen in *Programación*, next to the time limit. All together unless the teacher changes it. In both ways the student can answer in any order.
- **The clock follows the group's closing time.** If the teacher moves it while someone is answering, their time left moves too, within the limit.
- **Ten seconds of grace** for answers that were on their way when the time ended (BR .8).
- **Written answers** are saved while typing, after a short pause, and when leaving the question.
- **Without a time limit** the page shows the closing time, and the time left during the last hour.
- **The page to take it** has its own address and hides the menu.
- **The score** arrives with S05: for now the student reads that the quiz was handed in, and when.
- **Deleting** a course, class group, study plan, subject, degree or school with answered quizzes is refused with a message.
- **What someone could read before starting** is only the title, course, times, number of questions, points, limit and, once it is open, the instructions.

## Data
- `Quiz` gains `oneAtATime` (false).
- `QuizAttempt` (quiz, schedule, student, `number`, `startedAt`, `deadlineAt`, `submittedAt?`, `autoSubmitted`), one per student, quiz and number.
- `QuizAnswer` (attempt, question, chosen options, `text?`), one per attempt and question.
- `quiz_submissions` and `quiz_submission_questions` are removed: no screen could ever fill them. Their rows in production are counted and reported before this is merged (FRD section 5).

## Layers touched
- [x] Prisma migration, with its tests on a real PostgreSQL
- [x] Nest: `GET /api/v1/me/quizzes`, `GET /api/v1/me/quizzes/:id`, `POST /api/v1/me/quizzes/:id/attempt`, `PUT /api/v1/me/quiz-attempts/:id/answers/:questionId`, `POST /api/v1/me/quiz-attempts/:id/submit`; `oneAtATime`; a job every minute that hands in what ran out of time
- [x] OpenAPI → `bun run openapi`
- [x] Angular: the student's list, the page to take a quiz, the menu entry, the teacher's choice and the preview
- [x] Tests: Nest unit and http, web unit, Playwright tagged `@FR-ACA-004.8` to `.12` and `.23`, in Spanish and English, at 390 px and desktop
- [x] 40 students starting within 10 seconds and saving every 5: 95 % of saves under 500 ms (measured against the built API: 33 ms; 289 ms when all 40 start at the same moment)

## Out of scope for this slice
- Grading and results (S05, S06), the home and notifications (S08), another chance (S09).
- The mobile app.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] FRD slice table + `capabilities.md` updated
