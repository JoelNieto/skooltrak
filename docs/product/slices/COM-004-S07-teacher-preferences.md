# COM-004-S07 — Teacher preferences: accept parent messages, office hours

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.5, .6; BR-COM-004.12 |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 1 day |
| **Decided** | 2026-11-30: opt-out and office hours in v1 (Q7) |

## User-visible outcome
"As a teacher I can stop parents from starting new conversations with me, and tell them when I usually answer. As a parent I see that before I write."

## Acceptance criteria
```gherkin
Scenario: the teacher sets office hours @FR-COM-004.6
  When Tomás opens "Preferencias" in Mensajes directos and saves "Lunes a viernes, 7:00–15:00"
  Then Paula sees it on Tomás's row in "Nuevo mensaje" and above the composer of their conversation

Scenario: the teacher opts out @FR-COM-004.5 @BR-COM-004.12
  When Tomás unchecks "Recibir mensajes de acudientes"
  Then Paula's "Nuevo mensaje" no longer lists him (no reason shown)
  And a new conversation with him is refused (403 "Este docente no recibe mensajes nuevos de acudientes", unit)
  But their existing conversation goes on

Scenario: only teachers have preferences @FR-COM-004.5
  Then a parent or student gets 403 on the preferences API
```

## Layers touched
- [x] Prisma migration `20261207120000_com004_teacher_preferences`: `Teacher.acceptsParentMessages` (default true), `Teacher.officeHours`.
- [x] Nest (`DirectService`): `preferences` / `updatePreferences` (`GET`/`PUT direct/preferences`, teachers only, ≤ 120 characters, empty clears); opted-out teachers left out of `direct/teachers`; new conversations refused, those with messages allowed; `officeHours` on `DirectTeacher` and on the parent's conversation detail.
- [x] OpenAPI regenerated.
- [x] Angular *Mensajes directos*: *Preferencias* panel for teachers; office hours on the teacher's row, as a hint in the parent's composer (*"Los docentes responden en horario escolar."* when there are none) and above the conversation's composer.
- [x] Tests: Nest unit (5 cases in `parent-direct.spec.ts`); Playwright `direct.after.spec.ts` (4 tests).

## Out of scope for this slice
- Office hours that block or delay messages, or an admin policy forcing teachers to accept them (FRD §9).

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-role access refused (unit + e2e)
- [x] FRD slice table + `capabilities.md` updated
