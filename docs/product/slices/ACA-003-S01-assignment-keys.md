# ACA-003-S01 — Assignment keys

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.1, .2, .3; BR-ACA-003.1–.7 |
| **Status** | In progress: built on branch `claude/inspiring-mendel-7zc8eb` (commit `feat(ACA-003-S01): assignment keys`), awaiting review |
| **Branch** | `feat/ACA-003-S01-assignment-keys` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a teacher, every assignment I create gets a short key like `MAT7-12`. I see it next to the title, I can copy it, and anyone in the course can open the assignment at `/assignments/MAT7-12`."

## Acceptance criteria
```gherkin
Scenario: a new assignment gets the next key @FR-ACA-003.1
  Given teacher T's course "Matemáticas 7°" has code "MAT7" and its school's last "MAT7" key is "MAT7-11"
  When T creates the assignment "Guía 4: fracciones"
  Then the assignment's key is "MAT7-12"

Scenario: keys stay unique after a course code changes @FR-ACA-003.1
  Given course A had code "MAT" and created "MAT-1" and "MAT-2"
  And an admin changes A's code to "MAT7" and gives "MAT" to course B
  When a teacher creates an assignment on course B
  Then its key is "MAT-3"
  And A's assignments keep "MAT-1" and "MAT-2"

Scenario: concurrent creates don't collide @FR-ACA-003.1
  When two assignments are created on the same course at the same time
  Then they get two different consecutive keys

Scenario: existing assignments are numbered @FR-ACA-003.1
  Given a school with assignments created before this slice
  When the migration runs
  Then each has a key, numbered per school and prefix in creation order

Scenario: the key is shown and copied @FR-ACA-003.2
  When teacher T opens the assignment "Guía 4: fracciones"
  Then "MAT7-12" is shown above the title
  And pressing "Copiar clave" copies "MAT7-12" and shows "Clave copiada"
  And the Asignaciones list and the course page show "MAT7-12" before the title

Scenario: open by key @FR-ACA-003.3
  Given student S is in a group of "Matemáticas 7°"
  When S opens "/assignments/mat7-12"
  Then S sees the assignment "Guía 4: fracciones"

Scenario: a key the caller may not see answers like a missing one @FR-ACA-003.3
  Given student S2 is in no group of "Matemáticas 7°"
  When S2 opens "/assignments/MAT7-12"
  Then S2 sees "Asignación no encontrada"
  And GET /v1/assignments/by-key/MAT7-12 answers 404 for S2

Scenario: other organizations are refused @FR-ACA-003.3
  Given a teacher of another organization whose school also has a "MAT7-12"
  When they call GET /v1/assignments/by-key/MAT7-12?schoolId={our school}
  Then the API answers 404 "Asignación no encontrada"
```

## Layers touched
- [x] **Prisma migration:** `Assignment.key String`, `Assignment.keyNumber Int`, `@@unique([schoolId, key])`; new `AssignmentKeySequence(schoolId, prefix, last)` with `@@id([schoolId, prefix])`. SQL backfill per school and prefix in `createdAt` order, then seed each sequence with its max; columns made `NOT NULL` after the backfill.
- [x] **Nest (`apps/dashboard-backend/src/app/assignments`):**
  - `assignment-key.ts`: `keyPrefix(courseCode)` (BR .1) and `nextAssignmentKey(tx, schoolId, prefix)`: insert-if-missing, `SELECT … FOR UPDATE`, increment, as in `finance/payments.service.ts:124`.
  - `AssignmentsService.create` runs the key and the insert in one `$transaction` (the Q&A channel stays as it is).
  - `GET /v1/assignments/by-key/:key` (`VIEW_ASSIGNMENTS`): resolves per BR .6 within the caller's organizations, then the same `AssignmentAccessService` check as `GET :id`; any refusal is `404 Asignación no encontrada` (BR .7). Declared before `:id`.
  - `key` added to every assignment response (list, by-school, by-course, `:id`).
- [x] **OpenAPI:** `bun run openapi`.
- [x] **Angular (`apps/web-dashboard`):**
  - `assignments/assignment.ts`: if the route param looks like a key (`/^[A-Za-z0-9]+-\d+$/`) load by key, else by id. Key chip above the title; *Copiar clave* button (clipboard + toast).
  - Key chip before the title in `assignments/assignments.ts`, `courses/course-assignments-list.ts`, `courses/course-overview.ts`, and in the Q&A channel header.
  - Links keep using the id (no change to existing URLs).
  - Check that students and parents can open `/assignments/:id` today (it is guarded by `VIEW_ASSIGNMENTS`, which both hold). *(Checked: both hold it; the e2e opens it as the student.)*
- [x] **Mobile:** key chip on the assignment page (`apps/mobile/src/app/courses/assignment.ts`).
- [x] **Tests:**
  - Nest unit: prefix rules (accents, spaces, empty → `T`), sequence per school + prefix, code change, concurrent creates (two transactions), by-key 404 for a student outside the groups and for another organization.
  - Playwright `@FR-ACA-003.1`, `.2`, `.3`: teacher creates → sees key → copies; student opens by key; outsider gets not found. Add the course code to `fixtures.ts` / `prepare-db.ts`.

## Build notes
- `by-key` with a `schoolId` outside the caller's organizations is refused outright (404), even when the caller's own school has that key; this is what makes the "other organization" scenario answer 404. A `schoolId` of the caller's own organization that lacks the key falls back to the caller's only match (BR .6).
- The key is also on the course page's work items, the Q&A channel summary (`assignmentKey`, shown in its header) and the parent's assignment page (`key`, mobile chip).
- Teacher creation in the e2e goes through the API; the form itself is covered by its own specs. The "other organization" scenario is covered by Nest unit tests (the e2e database has one organization).
- Concurrency: unit test of the locking SQL, plus a real-Postgres check (`assignment-key.db.spec.ts`, runs with `ASSIGNMENT_KEY_TEST_DATABASE_URL`).

## Out of scope for this slice
- Mentions in messages (S02), `#` suggestions (S03), search by key and ⌘K (S05).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
