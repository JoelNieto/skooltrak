# ACA-004-S02 — Reorder, preview and copy

| | |
|---|---|
| **FRD** | [ACA-004](../frd/ACA-004-quizzes.md) |
| **Implements** | FR-ACA-004.3 (reorder and copy), .4, .5; BR-ACA-004.2 (limits), .19, .20 |
| **Status** | In progress |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 2 days |

## User-visible outcome
"As a teacher I can put my questions in order, see the quiz as my students will, and reuse it in another course."

## Acceptance criteria
```gherkin
Given a quiz with three questions
When the teacher moves the third one up and saves
Then it is the second one, also after reloading the page

Given an open question with three options and the first one marked as correct
When the teacher moves the first option down
Then the options change places and the same option is still the correct one

Given a quiz with two questions
When the teacher duplicates the first one
Then the copy is the second of three, open, with the same type, text, points, options and correct answer
And changing the copy doesn't change the original

Given a quiz with unsaved changes
When the teacher opens the preview
Then they see the title, instructions, number of questions, total points and the questions as a student will, with those changes
And no correct answer is marked
And they can try the answers, and nothing is saved
When they go back, with the button or the browser
Then they are writing again, with their changes still there

Given a saved quiz and a teacher with two courses
When they copy it to the other course
Then the copy opens, with its own title, the same questions in the same order, as "Borrador"
And the first quiz is as it was

Given a teacher of another course
When they ask to copy the quiz, or to copy their own into a course they don't teach
Then it is refused with 404 and nothing is created
```

## Decisions
- **Moving is done with buttons**, not by dragging: it works the same with a finger, the keyboard and a screen reader. A question has *Subir*, *Bajar*, *Mover al inicio* and *Mover al final*; an option, *Subir* and *Bajar*. The change is announced.
- **Options aren't copied.** Two equal options are one of the things a question can't have (BR .2). Only questions and quizzes are.
- **The preview shows what is on the page**, saved or not. It is the editor's own address with `?preview=true`, so the browser's back button returns to writing. The questions are drawn by one component that S04 uses for the student's page.
- **Copying a quiz with unsaved changes** saves it first, and the button says so: *Guardar y copiar*.

## Layers touched
- [ ] Prisma migration: none
- [ ] Nest (`apps/dashboard-backend/src/app/quizzes`): `POST /api/v1/quizzes/:id/copy` with title and course
- [ ] OpenAPI → `bun run openapi`
- [ ] Angular: actions of a question and an option, `quiz-paper` (the student's view of the questions), the preview, the copy dialog in the list and the editor
- [ ] Tests: Nest unit and http (other organization, other teacher's course, student), web unit, Playwright tagged `@FR-ACA-004.3`, `.4`, `.5`, in Spanish and English, at 390 px and desktop

## Out of scope for this slice
- Scheduling, the time limit and the filter by state (S03).
- Sharing a quiz with another teacher (Q7).
- Hiding the menu while taking a quiz (S04).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] Every screen looked at in both languages, at 390 px and desktop width
- [ ] FRD slice table + `capabilities.md` updated
