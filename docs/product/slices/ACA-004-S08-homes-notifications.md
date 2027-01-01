# ACA-004-S08 — Quizzes on the homes, in the course and in the notifications

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.20, .21; FR-HOM-001.15 and the quiz rows of FR-HOM-001.8 |
| **Status** | Done (#301) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a student I find out that I have a quiz, and when my results are out, without opening *Quizzes*; my home shows what is open now and what opens this week. As a teacher my home says which quizzes wait for me to grade them or to schedule them, and I find a course's quizzes in the course."

## Acceptance criteria
```gherkin
Given a student with a quiz open now and another that opens in 3 days
When they open their home
Then the first shows with its closing time and "Comenzar", and the second with its opening time
And a quiz that opens in 8 days doesn't show yet
And a started one says "Continuar"

Given a student with nothing open and nothing in the next 7 days
Then the home has no quiz section

Given a teacher with written answers to grade in two quizzes
Then "Pendientes" says how many answers, and opens the quiz with the most
And it stops showing when none is left

Given a teacher with quizzes that have no schedule
Then "Pendientes" says how many, and opens that quiz, or the list of drafts when there are several

Given a teacher schedules a quiz for a group
Then each student of the course in that group gets "Nuevo quiz" with its title, course and times
And nobody of another group does

Given the teacher changes the times of a group
Then the student's notification has the new times and counts as unread again, and there is still one
But sending the same times again changes nothing

Given the schedule is removed, or the quiz deleted
Then its notifications are gone

Given the teacher publishes a group's results
Then each student who handed it in gets a notification, without the score
And when an administrator takes the results back it is gone

When the student opens one of these notifications
Then it is read and they are on the quiz

Given a course's teacher or an administrator
Then the course page has a "Quizzes" tab with that course's quizzes, and "Nuevo quiz" starts with the course chosen
And students, guardians and the homeroom teacher of another course don't see it
```

## Decisions
- **Student's home:** its own section, before the work. It shows only when there is something in it. The same list as *Quizzes*, filtered by the server (`GET /me/quizzes?soon=true`).
- **Quizzes stay out of the work list,** which guardians also read, here and in the app (Q6: nothing new for them).
- **"Opens within 7 days"** counts from now, to the minute.
- **Teacher's rows** go last in *Pendientes* (BR-HOM-001.23). Only with `MANAGE_QUIZZES`, and only the courses they teach in the school on screen.
- **To grade** counts the answers handed in and waiting for points, also while the group is still open, as *Calificar* does.
- **Who is told of a schedule:** the students enrolled in the course, in that group, with an account. Who already handed it in isn't told of a change of times.
- **One notification per student and group.** A change replaces it; undoing what it says removes it.
- **Results:** only quizzes with written answers, which are the ones a teacher publishes. The others show the score at hand-in.
- **In the same transaction** as the change, with the quiz held: two changes at once can't leave two notifications or an old one.
- **Only inside Skooltrak:** no email and no push. The phone app is for families; a student reads these on the web.
- **Opening a notification:** the web page only marked it as read. The quiz ones now also open the quiz. The others stay as they are: some belong to another school of the same person, which the web can't switch to from a link.
- **Course tabs on a phone** are taller (64 px): a label wraps under its icon, and the 40 px tab cut it close.
- **Languages:** *Quizzes*, the student's home and the notifications are in Spanish and English. The teacher's home and the course page are still in Spanish until their LOC-001 slice, and so are the new rows there.

## Data
`Notification` gains `quizScheduleId?` (`Cascade`): a notification goes with the schedule it is about, also when the quiz, the course or the group is deleted. Nothing is removed.

## Layers touched
- [x] Prisma migration: one column, its index and key
- [x] `libs/shared`: the texts of `QUIZ_SCHEDULED` and `QUIZ_RESULTS`
- [x] Nest: notifications when scheduling, unscheduling, deleting, publishing and taking back; `soon` in `GET /me/quizzes`; `quizzes` in the teacher's summary
- [x] OpenAPI → `bun run openapi`
- [x] Angular: the student's section, the teacher's rows, the course tab, opening a notification
- [x] Tests: Nest unit and http, on PostgreSQL, web unit, Playwright tagged `@FR-ACA-004.20` and `.21`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Another chance or more time (S09).
- A reminder before a quiz opens or closes.
- The phone app.
- Telling a student who joins the group after the quiz was scheduled: their home and *Quizzes* show it. Renaming a quiz doesn't rewrite the notifications already sent.

## Done checklist
- [x] Acceptance criteria pass
- [x] Another group, course or school gets nothing (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] HOM-001 Q12 and its FR .8 and .15 no longer say that quizzes wait
- [x] FRD slice table + `capabilities.md` updated
