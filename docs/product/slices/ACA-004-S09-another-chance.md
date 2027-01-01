# ACA-004-S09 — Another chance or more time for one student

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.22; the exception of BR-ACA-004.9 |
| **Status** | Done (#302) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a teacher I can give one student more time, or let them take the quiz again, without moving the closing time of the whole group. As a student I see my own closing time and time limit, and if I take it again, the last attempt is the one that counts."

## Acceptance criteria
```gherkin
Given a student who was absent and the group already closed
When the teacher gives them another chance until tomorrow, with a reason
Then the quiz is open for that student until tomorrow, and closed for everyone else
And the student is notified, without the reason

Given a quiz with a limit of 20 minutes
When the teacher gives a student 10 minutes more before they start
Then that student has 30 minutes, and the others 20

Given a student who is answering
When the teacher gives them 10 minutes more
Then their time goes on from where it was, and nothing they answered is lost
And nothing the teacher does here can leave them with less time than they had

Given a student who handed the quiz in
When the teacher gives them another chance
Then the student reads, before starting, that the new attempt counts in place of the one before
And until they start, the earlier attempt still counts
And once they start, results, averages, grading and the gradebook use the new one
And the teacher can still open the earlier one, which can no longer be graded

Given a chance that the student didn't use
When its closing time passes
Then everything is as before it was given

Given a chance still open for one student
Then nobody sees the right answers, even if every group has closed
But the teacher can publish the group's results, and that student's score shows when it is ready

Given a teacher gave a chance by mistake
When the student hasn't started it
Then the teacher can take it back, and its notification goes
```

## Decisions
- **One form for both.** *Dar más tiempo* for who hasn't handed it in, *Dar otra oportunidad* for who did or missed it. It asks for the student's own closing time, extra minutes when the quiz has a limit, and a reason.
- **Its own closing time** is needed when the group has closed, and can't be before the group's. Without one, the student closes with their group. If the group's closing is later moved past it, the later one holds.
- **Extra minutes** add to the quiz's limit, from 1 to 600. Without a limit there is nothing to add to.
- **The reason** is for the staff, 3 to 300 characters. The student isn't shown it, nor told it in the notification: it may be about their health.
- **One per student and attempt.** Giving it again changes it, and the last reason, author and time are the ones kept.
- **The latest attempt counts from the moment it is started,** even if its score is lower. The one before is kept, can be read, and no longer waits to be graded.
- **A new attempt starts empty.**
- **Right answers wait for every chance,** until its closing time, as they wait for every group (BR .14). If they were already out, the form warns the teacher: the student may have seen them.
- **Publishing doesn't wait** for a student with more time than the group: one absence doesn't hold back the class. In a published group, their score shows when nothing is left to grade, and they are notified then.
- **The first grading of a late attempt needs no reason,** also in a published group: nobody has seen a score yet (BR .12).
- **The gradebook** isn't touched by itself: the teacher sends again and sees what changes (S07).
- **The state of the quiz** is still that of its groups: a chance doesn't open it again in the list.
- **It follows the student:** if they move to another group, they keep the chance they were given.

## Data
- **`QuizExtension`** (new): quiz, schedule, student (`Cascade`), `number` (the attempt it is for), `closesAt?`, `extraMinutes`, `reason`, author (`SetNull`), times; unique by quiz, student and number.
- **`QuizAttempt.supersededAt?`**: set when a later attempt starts.

It only adds; nothing is removed.

## API
- `POST /api/v1/quizzes/:id/extensions`: gives or changes one. It carries the attempt number the teacher was seeing: if the student has started or handed in since, `409` and nothing is saved.
- `DELETE /api/v1/quizzes/:id/extensions/:extensionId`: takes back one not started.

Both need `MANAGE_QUIZZES` and reach what the other quiz routes reach.

## Layers touched
- [x] Prisma migration: one table and one column
- [x] `libs/shared`: limits, the texts of two notifications
- [x] Nest: give, change and take back; the student's own times; the latest attempt in results, grading, gradebook and the teacher's home
- [x] OpenAPI → `bun run openapi`
- [x] Angular: the form and what *Resultados* shows; earlier attempts; the student's list, home and start page
- [x] Tests: Nest unit and http, on PostgreSQL (giving time while the student starts, saves or hands in), web unit, Playwright tagged `@FR-ACA-004.22`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Giving it to several students at once. To the whole group: move its closing time.
- Going on from the answers of an attempt already handed in.
- Keeping the best score of several attempts.

## Done checklist
- [x] Acceptance criteria pass
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] FRD slice table, section 5 and 6, and `capabilities.md` updated
