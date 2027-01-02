# ACA-004 — Quizzes

| | |
|---|---|
| **Status** | Shipped (S01–S09 on `main`, 2027-01-01); S10 in progress |
| **Context** | ACA — Academics (see [capabilities](../capabilities.md#aca-academics)); scores can go to the ASM gradebook |
| **Owner** | — |
| **Last updated** | 2027-01-01 |
| **Related** | [ASM-001](ASM-001-teacher-gradebook.md) (columns, publishing, revisions) · [ASM-002](ASM-002-period-and-year-closure.md) (closed periods) · [HOM-001](HOM-001-persona-home-dashboards.md) FR .8, .15 and Q12 (quizzes on the homes, waiting for scheduling) · [MOB-007](MOB-007-student-mobile-experience.md) BR .7 (the app opens the web) · [ACA-003](ACA-003-assignment-keys-and-mentions.md) Q5 (keys for quizzes, deferred) · [LOC-001](LOC-001-interface-language.md) S16 (teacher screens in English: the quiz form leaves that slice, because this FRD replaces it) · code replaced: `apps/web-dashboard/src/app/quizzes/`, `apps/dashboard-backend/src/app/quizzes/` |

## 1. Problem & outcome
Skooltrak has quiz screens, but no quiz has ever reached a student. A teacher can write questions, and that is where it ends: there is no way to schedule a quiz for a group, no screen to take one, no grading and no results. The tables for schedules and submissions exist, and nothing writes to them except the demo data. Teachers use paper or another tool, then type every score into the gradebook by hand.

When this ships, a teacher writes a quiz, chooses the groups and when it opens and closes, and the students take it on the web, from a computer or a phone. Closed questions are graded at once, the teacher grades the written ones, and the teacher decides per quiz whether the scores go to the gradebook. The module is rebuilt from scratch; the current screens go away.

**Success metric:** *proposal:* 8 weeks after S07, at least 30 % of teachers with active courses have closed one quiz, and 90 % of the attempts started are handed in by the student rather than by the clock running out.

**Decided 2026-12-30:**
1. The teacher chooses per quiz whether it counts towards the grade.
2. Closed questions are graded automatically; the teacher grades written answers.
3. One attempt, with an optional time limit for the whole quiz.
4. Web first. The mobile app comes later under its own FRD.
5. Points become a grade in proportion, from the scale's minimum (Q1).
6. A quiz with no written answers shows its score as soon as it is handed in; the rest wait for the teacher (Q2).
7. A student who doesn't take a quiz gets no grade until the teacher decides (Q3).
8. No matching questions in this release (Q4).

## 2. Personas & access
No new permission keys.

| Persona | Can | Permission | Scope |
|---|---|---|---|
| Teacher | Write, schedule, grade and publish quizzes; send scores to the gradebook | `MANAGE_QUIZZES` (gradebook: also `MANAGE_GRADES`) | Courses they teach (`assertCourseStaff`) |
| School admin | The same, for every course | All | Their organization |
| Student | See the quizzes scheduled for them, take each once, see their own result (BR .13) | `VIEW_QUIZZES` + a student record | Self: courses they are enrolled in, schedules of their own class group |
| Guardian | Nothing new. A quiz that counts shows as any other grade (Q6) | — | — |
| School office staff | Nothing | — | — |

## 3. Functional requirements
**Writing**
- **FR-ACA-004.1**: A teacher sees **Quizzes**: the quizzes of their courses with title, course, number of questions, total points and state (BR .1). They can search, filter by course and state, and sort.
- **FR-ACA-004.2**: A teacher creates a quiz with a title, a course, optional instructions and at least one question. It is saved as a **draft** at any point, even incomplete.
- **FR-ACA-004.3**: A teacher adds questions of four types: **single choice**, **multiple choice**, **true or false** and **written answer**. Each has a text, a number of points and, for closed questions, its options and the correct ones. Questions and options can be reordered and removed, and questions copied.
- **FR-ACA-004.4**: A teacher sees a **preview** of the quiz exactly as a student will, without creating an attempt.
- **FR-ACA-004.5**: A teacher copies a quiz, to the same course or another one they teach. The copy is a draft with no schedule and no results.
- **FR-ACA-004.24**: A teacher **shares** a quiz with the teachers of its school *(decided 2027-01-01, Q7)*. A quiz is private until they do, and they can stop sharing at any time. The other teachers find it in **Compartidos en el colegio**, with its title, course, teacher, number of questions, total points and the date it was shared, the newest first. They open it to read the instructions, the questions and the right answers, and copy it to one of their courses (BR .21).

**Scheduling**
- **FR-ACA-004.6**: A teacher schedules a quiz for one or more class groups of the course. Each group has its own opening and closing time. An optional time limit in minutes applies to the whole quiz.
- **FR-ACA-004.23**: The teacher chooses, for each quiz, how students see the questions: **all on one page** or **one at a time** *(decided 2026-12-31, Q8)*. A new quiz starts with all on one page. The preview shows the way chosen, and a copy keeps it.
- **FR-ACA-004.7**: A teacher changes or removes a group's schedule, within BR .5.

**Taking it**
- **FR-ACA-004.8**: A student sees **Quizzes** in three groups: *Abiertos ahora* (with the closing time and *Comenzar*), *Próximos* (with the opening time) and *Anteriores* (handed in or missed, with the result when there is one).
- **FR-ACA-004.9**: Before starting, the student sees the instructions, the number of questions, the total points, the time limit, the closing time and that there is only one attempt. *Comenzar* creates the attempt and starts the clock.
- **FR-ACA-004.10**: The student answers in any order. One at a time, they go back and forward, jump to any question and see which ones have no answer. Each answer is saved as it is given, and the page says so (*Guardado*). Closing the browser, losing the connection or changing device keeps what was saved, and the student can continue while there is time.
- **FR-ACA-004.11**: The time left is always visible when there is a limit. It is announced at 5 minutes and at 1 minute.
- **FR-ACA-004.12**: The student hands it in with *Entregar*, after a summary that lists the unanswered questions. When time runs out, what was saved is handed in by itself.

**Grading and results**
- **FR-ACA-004.13**: Closed questions are graded when the attempt is handed in (BR .10).
- **FR-ACA-004.14**: A teacher grades written answers question by question: the text of the answer, the points and an optional comment, going from one student to the next without leaving the page.
- **FR-ACA-004.15**: A teacher sees each group's **results**: who handed it in, who is taking it, who hasn't started, the scores, the average and, per question, the share of correct answers. They open any attempt.
- **FR-ACA-004.16**: A teacher can change the points of any answer, including one graded automatically, and correct a wrong answer key (BR .12).
- **FR-ACA-004.17**: A student sees their result *(decided 2026-12-30, Q2)*:
  - **no written answers:** their score as soon as they hand it in;
  - **with written answers:** their score, points and comments when the teacher publishes the group's results (*Publicar resultados*).

  Which answers were right, and the correct ones, follow BR .14.

**Gradebook**
- **FR-ACA-004.18**: When writing or scheduling, a teacher marks the quiz as **Cuenta para la nota** and chooses its category and period. Sending the scores creates one **draft column** in the gradebook, named as the quiz, with each student's score converted to the course's scale (BR .15). The teacher publishes it from the gradebook as always (ASM-001 FR .7).
- **FR-ACA-004.19**: When scores change after being sent, the teacher sees which cells would change and sends them again (BR .17).

**Around it**
- **FR-ACA-004.20**: The student's home shows quizzes open now and those opening within 7 days (HOM-001 FR .15). The teacher's *Pendientes* gains quizzes with written answers to grade and quizzes with no schedule (HOM-001 FR .8).
- **FR-ACA-004.21**: A student gets an in-app notification when a quiz is scheduled for them and when the teacher publishes its results. Neither says the score.
- **FR-ACA-004.22**: A teacher gives one student another chance (*Dar otra oportunidad*) or more time: a later closing time, extra minutes or a new attempt, with a reason (BR .9).

## 4. Business rules
**Quizzes and schedules**
- **BR-ACA-004.1**: **State** is worked out, not stored. *Borrador*: no schedule. *Programado*: scheduled, not open for any group. *Abierto*: open for at least one group. *Cerrado*: closed for every group. *Publicado*: closed, and the results of every group published; a quiz with no written answers goes from *Cerrado* straight to it.
- **BR-ACA-004.2**: **Complete before scheduling.** A quiz needs a title, at least one question, points above 0 in every question, and in each closed question at least 2 options with text and a correct one (exactly one for single choice and true or false). Otherwise scheduling is refused with `400` and the list of what is missing. At most 100 questions, and 10 options per question.
- **BR-ACA-004.3**: **Points** are between 0.5 and 100, in steps of 0.5.
- **BR-ACA-004.4**: **Schedule.** Closing must be after opening, and in the future, and the group must belong to the course (`400`). A quiz has at most one schedule per group. Times are in the school's timezone. While a quiz is scheduled it stays complete (BR .2) and its course can't change.
- **BR-ACA-004.5**: **What can change after the first attempt starts.** The questions, options, points, time limit and way of showing the questions (FR .23) are locked: `409 Un estudiante ya comenzó este quiz; ya no puedes cambiar las preguntas`. The title, instructions, answer key (BR .12) and closing time can still change. A group's schedule can't be removed once someone in it has started, and its closing time can't move before now.
- **BR-ACA-004.6**: **Deleting.** A quiz with no attempts can be deleted. One with attempts can't (`409 Este quiz ya tiene respuestas; no se puede eliminar`): it can be archived, which hides it from the list and keeps results and grades.

**Attempts**
- **BR-ACA-004.7**: **Who may start.** A student enrolled in the course, in a group with a schedule, between opening and closing, with no attempt yet. Anything else is refused: not theirs `404 Quiz no encontrado`; not open yet `409 Este quiz todavía no abre`; closed `409 Este quiz ya cerró`.
- **BR-ACA-004.8**: **The server's clock decides.** An attempt ends at the earliest of its start plus the limit and the group's closing time. The page only shows the count. Answers that arrive up to 10 seconds late are kept, to allow for the connection; later ones are refused with `409 Se acabó el tiempo`. An attempt whose time ran out counts as handed in at its deadline, whether or not the student's page was open.
- **BR-ACA-004.9**: **One attempt** per student and quiz, guaranteed by the database: two tabs or a double click open the same one. FR .22 is the only exception; the earlier attempt is kept and the latest one counts.
- **BR-ACA-004.10**: **Automatic grading.** Single choice and true or false: all the points or none. Multiple choice: all the points only when exactly the correct options are chosen. An unanswered question scores 0, a written one too, with nothing for the teacher to grade.
- **BR-ACA-004.11**: **What the student's page receives.** Until BR .14 allows it, no answer to a student carries the correct options, the points earned in a single question or the comments. What each question is worth is shown while answering. The total score is the only thing sent before, and only as FR .17 says. Before opening, only the title, course, times, number of questions and total points are sent.
- **BR-ACA-004.12**: **Changing a score.** Points stay between 0 and the question's points (`400`). Correcting the answer key grades that question again for everyone, and keeps scores that a teacher set by hand. Once a student can see the score, both need a reason of 3 to 300 characters. Every change by hand is kept with its author, time, previous and new points.

**Results and grades**
- **BR-ACA-004.13**: **Publishing.** A quiz with written answers needs the group to be closed and none left to grade: `409 Faltan respuestas por calificar`. It can't be undone by the teacher; an administrator can (as in ASM-001 BR .9). A quiz with no written answers has no publishing step: each score shows at hand-in, and the group's results count as published when it closes.
- **BR-ACA-004.14**: **Right and wrong answers** (the points per question and the correct options) are shown to a student only when the group's results are published **and** the quiz has closed for every group and for every student with their own closing time (FR .22). A student who finishes early sees their score but can't pass the answers on. A teacher can turn them off for a quiz.
- **BR-ACA-004.15**: **From points to a grade** *(decided 2026-12-30, Q1)*. `minimum + (maximum − minimum) × points ÷ total`, with the course's scale and one decimal (`scoreError` in `libs/shared`). On a 1.0–5.0 scale, 10 of 20 points is 3.0 and 14 of 20 is 3.8.
- **BR-ACA-004.16**: **Sending to the gradebook.** Only a published group's scores are sent. The category must be the course's, and the period must accept grades (`assertPeriodWritable`; `409` as in ASM-002). The period proposed is the one that contains the closing date. One quiz fills one column at most, and a column comes from a quiz or from an assignment, never both.
- **BR-ACA-004.17**: **Sending again** never overwrites in silence. It lists the cells that would change, including those edited in the gradebook, and the teacher confirms. If the column is already published, ASM-001 BR .8 applies: a reason, and a revision per cell.
- **BR-ACA-004.18**: **A student who didn't take it** *(decided 2026-12-30, Q3)*: no score. The cell stays empty and the teacher decides, in the gradebook, on a grade or *Exento*.

**Access**
- **BR-ACA-004.19**: Every read and write is limited to the caller's organization and to the scope in section 2. A teacher only reaches the quizzes of courses they teach; a student only the quizzes scheduled for their group, and only their own attempt. Anything else answers `404 Quiz no encontrado`. The only exception is a shared quiz (BR .21).
- **BR-ACA-004.20**: **Text with format.** Instructions and questions accept the editor's formats only; the API removes everything else before saving. Options and written answers are plain text.
- **BR-ACA-004.21**: **Sharing** *(decided 2027-01-01, Q7)*.
  - Private by default: a new quiz is private, and so is a copy, even of a shared quiz. Quizzes written before this rule stay private.
  - Who works on the quiz decides: the teacher of its course, or an administrator. Any saved quiz can be shared, complete or not, scheduled or not.
  - It reaches the teachers who teach a course at the quiz's school now and have `MANAGE_QUIZZES`. Nobody else: not another school of the organization, not students, not guardians. Administrators already see every quiz.
  - They see the quiz as it was last saved: title, instructions, course, teacher, time limit, way of showing the questions, and the questions with their points, options and right answers. Never its groups, times, students, answers, results or what it does in the gradebook.
  - They can only read it and copy it. Any other request answers `404 Quiz no encontrado`, as for a quiz that isn't shared.
  - The copy belongs to whoever made it. Changing the original, deleting it or no longer sharing it doesn't touch the copies already made.
  - Moving a quiz to a course of another school makes it private again.

## 5. Data
The current tables are reshaped, not carried along:

- **`Quiz`** keeps its id, title, `details` (instructions), course, teacher and organization. New: `timeLimitMinutes Int?`, `oneAtATime Boolean @default(false)` (FR .23), `counts Boolean`, `bucketId String?`, `periodId String?`, `showAnswers Boolean`, `archivedAt DateTime?`, `sharedAt DateTime?` (FR .24; empty while private).
- **`QuizQuestion`**: new `position Int`; `value` becomes `points Decimal(5,1)?`, empty until the teacher sets it; `timeLimit` per question goes away; the type `MATCH` goes away. **`QuizQuestionOption`**: new `position Int`.
- **`QuizSchedule`**: `opensAt`, `closesAt`, `resultsPublishedAt`, `resultsPublishedById`; `published` goes away; `@@unique([quizId, classGroupId])`.
- **`QuizAttempt`** replaces `QuizSubmission`: quiz, schedule, student, `number Int`, `startedAt`, `deadlineAt`, `submittedAt?`, `autoSubmitted Boolean`, `score Decimal?`; `@@unique([quizId, studentId, number])`.
- **`QuizAnswer`** replaces `QuizSubmissionQuestion`: attempt, question, chosen options, `text?`, `points Decimal?`, `gradedById?`, `gradedAt?`, `comment?`; `@@unique([attemptId, questionId])`.
- **`QuizScoreRevision`**: answer, previous and new points, reason, author, time (BR .12).
- **`QuizExtension`**: quiz, schedule, student, `number` (the attempt it is for), `closesAt?`, `extraMinutes`, reason, author (FR .22). `QuizAttempt.supersededAt?` is set when a later attempt starts.
- **`Grade`**: `quizId String? @unique` (`onDelete: SetNull`), next to `assignmentId`.
- **Quizzes that already exist** *(proposal, Q5)* stay as drafts with their questions, numbered in the order they have today. The old schedules and submissions, which no screen could create, are removed. Before the migration runs, the number of rows in each table in production is checked and reported.
- **Scope:** through the quiz's organization and course on every query (BR .19).
- **Audit:** score revisions, extensions, and who published and when.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/quizzes` | The teacher's list | `MANAGE_QUIZZES` | .1 |
| `POST /api/v1/quizzes` · `PATCH`, `DELETE /api/v1/quizzes/:id` | Create, save, delete | `MANAGE_QUIZZES` | .2 .3 |
| `GET /api/v1/quizzes/:id` | Quiz with its answer key (staff) | `MANAGE_QUIZZES` | .2 .4 |
| `POST /api/v1/quizzes/:id/copy` · `/archive` | Copy, archive | `MANAGE_QUIZZES` | .5 |
| `GET /api/v1/quizzes/shared` · `GET /api/v1/quizzes/shared/:id` | The quizzes shared at the caller's schools; one of them, to read | `MANAGE_QUIZZES` | .24 |
| `PUT /api/v1/quizzes/:id/schedules` · `DELETE /api/v1/quizzes/:id/schedules/:classGroupId` | Schedule one or more groups; remove one | `MANAGE_QUIZZES` | .6 .7 |
| `GET /api/v1/quizzes/:id/results?classGroupId=` | Results and progress | `MANAGE_QUIZZES` | .15 |
| `GET /api/v1/quizzes/:id/to-grade?questionId=` · `PATCH /api/v1/quiz-answers/:id` | Grade answers | `MANAGE_QUIZZES` | .14 .16 |
| `PUT /api/v1/quizzes/:id/questions/:questionId/key` | Correct the answer key | `MANAGE_QUIZZES` | .16 |
| `POST /api/v1/quizzes/:id/schedules/:classGroupId/publish` | Publish results (quizzes with written answers) | `MANAGE_QUIZZES` | .17 |
| `GET`, `PATCH`, `POST /api/v1/quizzes/:id/gradebook` | What would change; category and period; send | `MANAGE_QUIZZES` + `MANAGE_GRADES` | .18 .19 |
| `POST /api/v1/quizzes/:id/extensions` · `DELETE /api/v1/quizzes/:id/extensions/:extensionId` | Another chance or more time; take it back before it is used | `MANAGE_QUIZZES` | .22 |
| `GET /api/v1/me/quizzes` · `GET /api/v1/me/quizzes/:id` | The student's list; one quiz before, during and after | `VIEW_QUIZZES` | .8 .9 .17 |
| `POST /api/v1/me/quizzes/:id/attempt` | Start, or continue | `VIEW_QUIZZES` | .9 .10 |
| `PUT /api/v1/me/quiz-attempts/:id/answers/:questionId` | Save one answer | `VIEW_QUIZZES` | .10 |
| `POST /api/v1/me/quiz-attempts/:id/submit` | Hand in | `VIEW_QUIZZES` | .12 |

The student's endpoints are separate from the teacher's, so the answer key never passes through them (BR .11).

**Side effects:** a job every minute hands in the attempts whose time ran out and grades their closed questions; a read that finds one first does the same. In-app notifications `QUIZ_SCHEDULED` and `QUIZ_RESULTS`, in the reader's language (`notification-texts.ts`).

## 7. UX
- **Teacher:** *Quizzes* in the menu and a *Quizzes* tab on the course page. The quiz page has the tabs *Preguntas*, *Programación* and *Resultados*, with one main action per state: *Programar*, *Calificar respuestas* or *Publicar resultados*.
- **Student:** *Quizzes* in the menu, plus the home (FR .20). The page to take a quiz hides the menu, shows one column with all the questions or one at a time (FR .23) and keeps the time and *Entregar* in view. It is designed for 390 px first.
- **States:** no quizzes (*"Aún no tienes quizzes"*, with *Nuevo quiz* for a teacher); loading; error with *Reintentar*; answer not saved (*"Sin conexión. Tus respuestas se guardarán cuando vuelva."*); handed in; the score at hand-in (*"Verás las respuestas correctas cuando el quiz cierre para todos los grupos"*); waiting for results (*"Tu docente publicará los resultados"*); missed (*"No presentado"*).
- **Components:** `libs/ui` only: table, page header, tabs, form fields, badge, dialog, meter, editor.

## 8. Non-functional
- **Reliability:** a full group starting at the same minute must work: 40 students starting within 10 seconds, each saving an answer every 5 seconds, with 95 % of saves under 500 ms.
- **Accessibility:** the whole quiz can be taken with the keyboard and a screen reader; the clock is announced only as FR .11 says; nothing depends on colour alone.
- **Language:** every text ships in Spanish and English (LOC-001). What the teacher writes is never translated.
- **Privacy:** students are minors. No answers or scores in logs, notifications or addresses.

## 9. Out of scope
- Taking a quiz inside the mobile app, and working with no connection at all.
- Watching the student: camera, blocked browser, detection of other tabs.
- Matching questions, several attempts for everyone, a time limit per question, partial points in multiple choice.
- A shared question bank, importing questions, and questions written by AI. Sharing is by whole quizzes (FR .24).
- Several teachers editing the same quiz, and sharing with chosen colleagues or with other schools of the organization.
- Keys for quizzes (`Q-…`, ACA-003 Q5).
- The assignment type *Quiz* stays: it is for one done on paper or in class.

## 10. Open questions
- [x] **Q1: From points to a grade.** **Decided 2026-12-30:** in proportion from the scale's minimum (BR .15). A share of the maximum was discarded.
- [x] **Q2: When a student sees the result.** **Decided 2026-12-30:** at once for quizzes with no written answers; when the teacher publishes for the rest (FR .17, BR .13).
- [x] **Q3: A student who doesn't take it.** **Decided 2026-12-30:** the cell stays empty and the teacher decides (BR .18).
- [x] **Q4: Matching questions.** **Decided 2026-12-30:** out of this release; added if teachers ask.
- [x] **Q8: All the questions or one at a time.** **Decided 2026-12-31:** the teacher chooses for each quiz (FR .23).

- [x] **Q5: Quizzes already written.** **Confirmed 2027-01-01:** they stay as drafts (section 5).
- [x] **Q6: Guardians.** **Confirmed 2027-01-01:** they see the grade when the quiz counts, as with any other, and not the quiz itself.
- [x] **Q7: Reuse.** **Decided 2027-01-01:** a teacher can share a quiz with the teachers of its school, who can see it and copy it. Private by default (FR .24, BR .21). Before, a teacher could only copy their own.

## 11. Slices
Every slice ships its texts in Spanish and English and its tests tagged `@FR-ACA-004.x`.

| Slice | Title | FRs | Status |
|---|---|---|---|
| [ACA-004-S01](../slices/ACA-004-S01-write-a-quiz.md) | Teacher: list, and writing a quiz with the four types of question (replaces the current screens) | .1 .2 .3 (partial) | Done (#287) |
| [ACA-004-S02](../slices/ACA-004-S02-reorder-preview-copy.md) | Teacher: reorder and copy questions, preview, copy a quiz | .3 .4 .5 | Done (#288) |
| [ACA-004-S03](../slices/ACA-004-S03-schedule.md) | Teacher: schedule per group, time limit, states (and the filter by state) and what locks | .6 .7 | Done (#290) |
| [ACA-004-S04](../slices/ACA-004-S04-take-a-quiz.md) | Teacher: all the questions or one at a time. Student: list, start, answers saved, clock, hand in, time runs out | .23 .8 .9 .10 .11 .12 | Done (#292) |
| [ACA-004-S05](../slices/ACA-004-S05-results.md) | Automatic grading, the score at hand-in, results by group, publishing, right answers after closing | .13 .15 .17 | Done (#295) |
| [ACA-004-S06](../slices/ACA-004-S06-grade-answers.md) | Teacher: grade written answers, change a score, correct the answer key | .14 .16 | Done (#299) |
| [ACA-004-S07](../slices/ACA-004-S07-gradebook.md) | Scores to the gradebook, and sending again | .18 .19 | Done (#300) |
| [ACA-004-S08](../slices/ACA-004-S08-homes-notifications.md) | Homes, *Pendientes*, course tab and notifications | .20 .21 | Done (#301) |
| [ACA-004-S09](../slices/ACA-004-S09-another-chance.md) | Another chance or more time for one student | .22 | Done (#302) |
| [ACA-004-S10](../slices/ACA-004-S10-share-a-quiz.md) | Share a quiz with the teachers of the school | .24 | In progress |
