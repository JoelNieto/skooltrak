# COM-004-S04 — Resolve and reopen inbox conversations; the status parents see

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.8 (status), .9 (*Resueltas*), .12; BR-COM-004.9, .10 (no *por responder* once resolved), .6 (resolved ones kept on handler removal) |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 1–2 days |

## User-visible outcome
"As office staff I close a question once it's answered, and it leaves my open lists. If the parent writes again it comes back to me. As a parent I can see whether my question was *Recibido*, is *En atención* or is *Resuelto*, but never who handles it."

## Acceptance criteria
```gherkin
Background:
  Given "Certificado de notas" is assigned to Sofía and "Horario de diciembre" is unassigned

Scenario: the parent sees the status, never who @FR-COM-004.8
  Then Paula's list shows "En atención" on "Certificado de notas" and "Recibido" on "Horario de diciembre"

Scenario: the assignee resolves it @FR-COM-004.12 @FR-COM-004.9
  When Sofía presses "Marcar como resuelta"
  Then it shows "Resuelta por Sofía Secretaría", leaves "Todas" and is listed under "Resueltas"

Scenario: only the assignee or an admin resolves @BR-COM-004.9
  Then Sofía resolving the unassigned "Horario de diciembre" gets 403, and teachers get 403

Scenario: the parent writing again reopens it @BR-COM-004.9
  Given Paula sees "Resuelto"
  When she writes again
  Then she sees "En atención", it is open and still Sofía's,
  And staff see "Paula Acudiente escribió de nuevo y la conversación se reabrió"

Scenario: reopening by hand @FR-COM-004.12
  When the admin resolves it and presses "Reabrir"
  Then it is open again, still Sofía's, and the history shows "Ada Admin reabrió la conversación"
```

## Layers touched
- [x] Prisma migration `20261204120000_com004_inbox_status`: enum `DirectInboxStatus` (`OPEN`, `RESOLVED`); `DirectConversation.status`, `resolvedAt`, `resolvedById`; `DirectInboxEventType` gains `RESOLVED`, `REOPENED`.
- [x] Nest: `InboxService.resolve` / `reopen` (`POST inbox/:id/resolve`, `POST inbox/:id/reopen`), filter `RESOLVED`, open-only default lists, `canResolve` / `canReopen`; `DirectService` reopens on the parent's message (`reopenInbox`) and returns `inboxStatus` (`RECEIVED`, `IN_PROGRESS`, `RESOLVED`) to parents.
- [x] OpenAPI regenerated.
- [x] Angular: *Resueltas* filter, *Marcar como resuelta*, resolved banner with *Reabrir*, history lines; the parent's status chip in *Mensajes directos*.
- [x] Tests: Nest unit (7 cases across `inbox.service.spec.ts`, `parent-direct.spec.ts`); Playwright `school-inbox.after.spec.ts` (5 more tests).

## Out of scope for this slice
- Unread counts per handler and sidebar badges (S05).
- Auto-closing old conversations.

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-role access refused (unit + e2e)
- [x] FRD slice table + `capabilities.md` updated
