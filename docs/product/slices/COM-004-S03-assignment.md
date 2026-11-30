# COM-004-S03 — Take, assign and reassign inbox conversations, with history

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.9 (filters *Sin asignar*, *Asignadas a mí*, *Todas*), .10; BR-COM-004.6 (unassign when a handler is removed), .7, .8 |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 2 days |

## User-visible outcome
"As office staff I see which questions nobody has taken yet, I take one, and I can hand it to a colleague. As an admin I can assign any question. Everyone on staff can see who handled it and when; parents can't."

## Acceptance criteria
```gherkin
Background:
  Given Sofía and Marta handle the inbox of Colegio E2E
  And Paula has asked "Certificado de notas" and "Horario de diciembre"

Scenario: answering takes the conversation @BR-COM-004.8
  When Sofía answers "Certificado de notas" while nobody has it
  Then it is "Asignada a Sofía Secretaría" and the thread shows "Sofía Secretaría tomó la conversación"

Scenario: taking from "Sin asignar" @FR-COM-004.9 @FR-COM-004.10
  When Sofía filters "Sin asignar", opens "Horario de diciembre" and presses "Tomar"
  Then it is assigned to her, listed under "Asignadas a mí" and no longer under "Sin asignar"

Scenario: an admin reassigns @FR-COM-004.10
  When the admin chooses "Reasignar a: Marta Recepción"
  Then it is "Asignada a Marta Recepción" and the thread shows "Ada Admin asignó la conversación a Marta Recepción"

Scenario: who may (re)assign @BR-COM-004.7
  Then Sofía taking it back gets 409, Sofía handing it on gets 403
  And assigning it to someone who doesn't handle the school gets 400, and teachers get 403

Scenario: removing a handler @BR-COM-004.6
  When the admin removes Marta from the school's inbox
  Then her conversations there are "Sin asignar" again and the history records it
  And the parent's view never shows who handled it
```

## Layers touched
- [x] Prisma migration `20261203120000_com004_inbox_assignment`: `DirectConversation.assigneeUserId`; enum `DirectInboxEventType` (`ASSIGNED`, `UNASSIGNED`); table `direct_inbox_events` (`conversationId`, `type`, `actorId`, `assigneeUserId`, `createdAt`).
- [x] Nest (`InboxService`): `assign` (take / reassign, optimistic on the current assignee, 409 on a race), `assignees`, implicit take on the first staff answer, unassign on handler removal; `GET inbox?filter=ALL|UNASSIGNED|MINE`, `GET inbox/handlers?schoolId=`, `POST inbox/:id/assign`. The detail carries `history`, `canTake`, `canReassign`. Parent responses unchanged (BR .14).
- [x] OpenAPI regenerated.
- [x] Angular *Bandeja de la escuela*: filter buttons, assignee on each row (*Sin asignar* badge), *Tomar*, *Reasignar a…*, history lines inline in the thread.
- [x] Tests: Nest unit (7 cases); Playwright `school-inbox.after.spec.ts` (6 more tests).

## Out of scope for this slice
- Resolve / reopen and the parent-facing status (S04).
- Per-handler unread counts and badges (S05).
- Auto-assignment by category (S06); the history already supports automatic events (`actorId` null).

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-role / other-school access refused (unit + e2e)
- [x] FRD slice table + `capabilities.md` updated
