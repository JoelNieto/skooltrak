# COM-004-S01 — Parent writes to a child's teacher

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.1, .2, .3, .4; BR-COM-004.1, .2, .3, .11 (BR-COM-003.1 amended; BR-COM-003.7, .9 kept) |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 2–3 days |
| **Decided** | 2026-11-30: conversations close for both sides when the teacher no longer teaches the child (Q6) |

## User-visible outcome
"As a parent, I can press *Nuevo mensaje*, pick my child and one of their teachers, and write to them. The teacher sees it in *Mensajes directos* and answers."

## Acceptance criteria
```gherkin
Background:
  Given Paula is the parent of Ana (active, group 7°A)
  And the teacher Luis teaches Matemáticas, with Ana on its roster
  And the teacher Marta is the homeroom teacher of 7°A
  And the teacher Omar teaches only courses Ana is not on

Scenario: the parent sees only her child's teachers @FR-COM-004.1 @BR-COM-004.1
  When Paula opens "Mensajes directos" and presses "Nuevo mensaje"
  And chooses Ana
  Then she sees "Luis" with "Matemáticas" and "Marta" with "Consejero/a de 7°A"
  And she does not see "Omar"

Scenario: the parent starts the conversation @FR-COM-004.2 @FR-COM-004.3
  When Paula chooses Luis and writes "¿Puedo hablar sobre la última prueba?"
  Then the conversation opens with her message, about Ana
  And Luis sees it in "Mensajes directos" with 1 unread
  And Luis replies and Paula sees the reply

Scenario: writing again reopens the same conversation @FR-COM-004.2 @BR-COM-004.3
  Given Luis had already written to Paula about Ana
  When Paula starts a new message to Luis about Ana
  Then her message is added to that conversation and no second one is created

Scenario: out-of-reach teacher, unlinked child, empty message @BR-COM-004.1 @BR-COM-004.2 @BR-COM-004.3
  When Paula posts to start a conversation with Omar about Ana, she gets 403
  When she posts about a student she isn't linked to, she gets 404
  When she posts without a child, she gets 400
  When she posts with an empty message, she gets 400

Scenario: the conversation closes when the teacher stops teaching the child @FR-COM-004.4 @BR-COM-004.11
  Given Paula and Luis have a conversation about Ana
  When Ana is excluded from the Matemáticas roster
  Then both see "Esta conversación está cerrada: Luis ya no es docente de Ana." and no composer
  And sending a message gets 403 "Esta conversación está cerrada"
  When Ana is added back to the roster
  Then both can write again

Scenario: students and other organizations stay out @BR-COM-003.7 @BR-COM-004.1
  When Ana (student) calls "GET direct/teachers", she gets 403
  When a parent of another organization asks for Ana's teachers, they get 404
```

## Layers touched
- [x] Prisma migration: `DirectConversation.startedById String?` (backfilled to `staffUserId`), for the adoption metric. No other schema change: the conversation stays `(staffUserId = teacher, parentUserId, studentId)`.
- [x] Nest (`communication/`): `parentReachableTeachers(parentUserId, studentId)` in `communication-access.ts` (BR .1: active roster course teachers + homeroom teacher, with a user account); `DirectService.teachers()`; `DirectService.start()` branches on role, so a parent needs `teacherUserId` + `studentId` + `body`; staff behaviour unchanged. `DirectService.send()` and `get()` check BR .11 (an `open` flag on the detail; parent-started → BR .1 reach, teacher-started → BR-COM-003.8 reach, child active and linked). `GET direct/teachers` and `POST direct/teachers` under `@RequirePermissions(Perm.COMMUNICATION_DIRECT)` (a separate endpoint, so the staff `POST direct` keeps refusing parents). Reuses `requireDirectUser` (BR-COM-003.7).
- [x] OpenAPI → `bun run openapi`
- [x] Angular `communication-api.ts`: `teachers(studentId)`, extended `start`.
- [x] Angular `direct.ts`: closed banner + hidden composer when `open` is false; show *Nuevo mensaje* to parents; child picker (skipped with one child) → teacher list with course chips and homeroom badge → composer. `libs/ui` components only.
- [x] Tests: Nest unit tests for reach (roster, homeroom, excluded enrolment, inactive child, teacher without account, cross-tenant 404, student 403, closed conversation 403 for both sides and reopening); Playwright `@FR-COM-004.1` – `.4` using the existing dataset (Paula → Tomás about Beto, reopening the COM-003 conversation; Olga not listed) in `direct.after.spec.ts`. The closing scenario (FR .4) is covered by Nest unit tests only: toggling a roster in e2e would race the other `after` specs that assert on the same rosters.

## Out of scope for this slice
- The school inbox (S02+).
- Notifications to the teacher beyond the existing unread badge.
- Teacher opt-out and office hours (S07).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
- [ ] `personas.md` permission matrix: Parent → Communication "`VIEW` + `DIRECT` (starts with their children's teachers)"
