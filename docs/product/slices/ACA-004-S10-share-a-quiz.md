# ACA-004-S10 — Share a quiz with the teachers of the school

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.24; BR-ACA-004.19, .21 |
| **Status** | In progress |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 2 days |

## User-visible outcome
"As a teacher I can let my colleagues use a quiz I wrote, and use theirs, without anyone touching my original or seeing my students."

## Acceptance criteria
```gherkin
Given a quiz that its teacher never shared
When another teacher of the school opens "Compartidos en el colegio", or asks for the quiz by its address
Then it isn't in the list, and the answer is 404

Given a teacher writing a quiz
When they check "Compartir con los docentes del colegio" and save
Then it says "Compartido" in their list
And another teacher of the school finds it under "Compartidos en el colegio", with its course, teacher, questions and points

Given a shared quiz
When a colleague opens it
Then they read the instructions, the questions and the right answers
And nothing says its groups, times, students, results or grades
And they can't change, schedule, grade or delete it: each request answers 404

Given a shared quiz and a colleague with two courses
When they copy it to one of them
Then the copy opens as their own draft, private, with the same questions in the same order
And the original is as it was

Given a copy made from a shared quiz
When the original changes, stops being shared or is deleted
Then the copy is as it was

Given a shared quiz
When its teacher turns sharing off and saves
Then colleagues no longer find it, and its address answers 404

Given a teacher of another school of the organization, a teacher of another organization, a student or a guardian
When they ask for the shared quizzes or for one of them
Then they get none of this school's

Given a shared quiz with no schedule
When its teacher moves it to a course of another school
Then it is private again
```

## Decisions
- **One checkbox on the quiz**, next to its details, saved with *Guardar* like the rest. It says who will see it and what they won't see. A save sends it only when it changed, so a page left open can't share again a quiz that someone stopped sharing.
- **"The teachers of the school"** are those who teach a course there now. Nothing else links a teacher to a school.
- **Two lists.** A teacher's quizzes stay as they are; the shared ones have their own tab, without those of their own courses. An administrator already sees every quiz, so there is no second tab for them.
- **The quiz to read is its own page** and its own answer from the API, with only what BR .21 allows. It isn't the editor with its buttons off.
- **The answer key shows.** A colleague needs it to decide whether the quiz is useful, and would have it in the copy anyway.
- **The date it was shared is kept,** not just a yes or no: the list shows the newest first. Saving a shared quiz again doesn't change it.
- **Nobody is notified** when a quiz is shared or copied.

## Layers touched
- [x] Prisma migration: `quizzes.sharedAt`, empty for the quizzes that exist
- [x] Nest (`apps/dashboard-backend/src/app/quizzes`): `GET /quizzes/shared`, `GET /quizzes/shared/:id`; `shared` in create and save; copy takes a shared quiz
- [x] OpenAPI → `bun run openapi`
- [x] Angular: the checkbox in the editor, *Compartido* in the list, the tab, the page to read a shared quiz, copying from it
- [x] Tests: Nest unit and http (private, other school, other organization, student), PostgreSQL, web unit, Playwright tagged `@FR-ACA-004.24`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Editing together, sharing with chosen colleagues or with other schools, and a bank of questions.
- Comments or ratings on a shared quiz, and how many times it was copied.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [x] FRD slice table + `capabilities.md` updated
