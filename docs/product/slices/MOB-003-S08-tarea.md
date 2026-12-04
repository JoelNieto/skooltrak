# MOB-003-S08 — An assignment's page

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.15 · BR-MOB-003.11, .1, .6 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S08-assignments` |
| **Estimate** | 2 days |
| **Design** | [10 · Detalle de la tarea](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP#artboard-Assignment-detail), without what the product doesn't have (materials, *En grupo*, a late window: FRD §9). |

## User-visible outcome
"As a guardian I tap one of my child's assignments and see what it asks, when it's due, whether my child handed it in (and open what they handed in), and the grade once published; I can write to the teacher about it."

## Acceptance criteria
```gherkin
@FR-MOB-003.15
Given Paula's child Ana is in 7°A, enrolled in Tomás's course, which has an assignment due for 7°A that requires a submission
When Paula opens the course's Tareas tab and presses the assignment
Then its page opens with the course's color and name, "Tomás Docente", the title and type
And the due date for 7°A with how long is left ("faltan 3 días") or how late it is
And the teacher's instructions, formatted as on the web
And "Sin entregar" while Ana hasn't handed it in

Given Ana handed in a file and Tomás reviewed it
Then the page says "Entregada el <fecha> · revisada"
When Paula presses the file
Then it opens on the phone

Given the assignment's grade is published with Ana's score
Then the page says "Calificada · 4.5"

Given an assignment that is handed in class
Then the page says "Presencial" and shows no submission

When Paula presses "Escribir"
Then Nuevo mensaje opens with Tomás and Ana chosen (FR .14)

@BR-MOB-003.11
Given an assignment of a course Ana isn't enrolled in, or due only for another group
When Paula opens it by its address
Then she sees "Tarea no encontrada" (the API answers 404)
And asking for the file of another student's submission answers 404
And asking for a child who isn't hers answers 403
```

## Layers touched
- [x] Prisma: none.
- [x] Nest (`home/parent-*`):
  - `GET /v1/home/parent/child/:studentId/assignments/:assignmentId`: course (name, color, icon, teacher), type, due date for the child's group, details, status (BR-HOM-001.12, as the course detail computes it), the child's submission (file name, `submittedAt`, `reviewedAt`) and the published score.
  - `GET …/:assignmentId/submission-file`: a 15-minute signed link to the child's own submission, through the same checks (`SubmissionFileStorage`; 503 without storage settings).
  - Response types in `libs/shared` (`ParentAssignmentDetail`); OpenAPI regenerated.
- [x] apps/mobile:
  - `courses/assignment.ts` (route `courses/:studentId/:courseId/assignments/:assignmentId`): the page, with skeleton, error and *Reintentar*, offline reading (FR .11).
  - The course detail's Tareas rows become links.
  - *Escribir* opens Nuevo mensaje with the child and teacher chosen and the text started (*"Sobre la tarea «…»: "*): Nuevo mensaje takes `?forChild=&toTeacher=&about=`.
  - The details render as sanitized HTML; links inside open outside the app.
- [x] Tests: Nest unit (each check of BR .11, the status, the file link only for the child's own submission); mobile unit; Playwright e2e tagged `@FR-MOB-003.15` with a seeded submission.

## Out of scope for this slice
- The calendar (S09).
- Materials, group work, a late window (not in the product).
- The assignment's Q&A channel (COM-003 FR .17): its audience never includes guardians.

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-child, wrong-group and other-student file access refused (test)
- [x] FRD slice table + `capabilities.md` updated
