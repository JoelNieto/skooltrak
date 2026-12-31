# ACA-004-S03 — Schedule a quiz

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.6, .7, .1 (filter by state); BR-ACA-004.1 (all but *Publicado*), .2, .4, .5, .6 (no attempts), .19 |
| **Status** | In progress |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a teacher I choose when each group can take my quiz and how much time they have, and I see at a glance which quizzes are open."

## Acceptance criteria
```gherkin
Given a complete quiz of a course with groups 7° A and 7° B
When the teacher schedules both groups from tomorrow 8:00 to tomorrow 9:00
Then each group shows those times, in the school's timezone
And the quiz is "Programado", in its page and in the list

Given a quiz with a question that has no correct answer
When the teacher tries to schedule it
Then they read what is missing, with a way to the question, and nothing is scheduled

Given a quiz scheduled for 7° A and 7° B
When the teacher changes the closing time of 7° B
Then only 7° B changes
When they remove 7° A
Then 7° A has no schedule

Given a quiz open now for one group and closed for another
Then it is "Abierto"
And the list filtered by "Abiertos" has it, and by "Cerrados" doesn't

Given a closing time before the opening time, or in the past
Then it is refused, next to the field

Given a scheduled quiz
When the teacher saves a change that leaves it incomplete, or moves it to another course
Then it is refused and they read why

Given a student of 7° A who has started the quiz
Then the time limit is locked, 7° A can't be removed and its closing time can't move before now
And 7° B can still change

Given a teacher of another course, or a group that isn't the course's
When they schedule it
Then it is refused and nothing changes
```

## Decisions
- **Several groups at once.** The dialog takes one opening and one closing time for all the groups chosen; afterwards each group changes on its own. All or none are saved: `PUT /api/v1/quizzes/:id/schedules` replaces the one-group `PUT` of the FRD.
- **The school's clock.** The page sends what the teacher typed (`2027-01-12T08:00`) and the API turns it into an instant with the school's timezone, so a computer set to another timezone gives the same result. A quiz's times are always shown in the school's timezone.
- **A scheduled quiz stays complete.** While it has a schedule, a save that leaves something missing is refused with the list, and the course can't change. With no schedule it is a draft again and anything can be saved.
- **Opening in the past is allowed**: it opens at once. Closing must be in the future.
- **State** is worked out when it is read. *Publicado* arrives with the results (S05).
- **Unsaved changes** are saved first, and the button says so: *Guardar y programar*.
- **Tabs** *Preguntas* and *Programación* are in the address (`?tab=schedule`), so that a reload and the browser's back keep the place. *Resultados* arrives with S05.

## Data
`QuizSchedule`: `startDate` and `dueDate` are renamed `opensAt` and `closesAt`, `published` goes away, and there is one schedule per quiz and group. Rows that exist are kept; if a group has several for one quiz, they become one, from the earliest opening to the latest closing. `Quiz` gains `timeLimitMinutes`. The submission tables stay until S04.

## Layers touched
- [ ] Prisma migration, with its tests on a real PostgreSQL
- [ ] Nest: `PUT /api/v1/quizzes/:id/schedules`, `DELETE /api/v1/quizzes/:id/schedules/:classGroupId`, `timeLimitMinutes` in `PATCH`, `state` in the list and its filter
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular: tabs, the schedule tab, its dialog, the state in the list and its filter
- [ ] Tests: Nest unit and http, web unit, Playwright tagged `@FR-ACA-004.6`, `.7`, `.1`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Everything the student sees (S04), including the quizzes opening for them.
- Notifications when a quiz is scheduled (S08) and more time for one student (S09).
- Archiving a quiz with attempts (S05).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] Every screen looked at in both languages, at 390 px and desktop width
- [ ] FRD slice table + `capabilities.md` updated
