# COM-004-S05 — Inbox badges, unread per handler, admin home tile

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.13; BR-COM-004.10 |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 1–2 days |

## User-visible outcome
"As office staff I see on the sidebar how many questions need me, and which conversations have messages I haven't read. As an admin my home tells me when parents' questions are waiting."

## Acceptance criteria
```gherkin
Scenario: the badge counts what needs the handler @FR-COM-004.13 @BR-COM-004.10
  Given Paula has asked "Certificado de notas" and nobody has taken it
  Then Sofía's "Bandeja de la escuela" badge is 1 and the conversation shows 1 unread
  And a teacher's inbox badge is 0

Scenario: unread is per handler @BR-COM-004.10
  When the admin opens the inbox
  Then Sofía's unread count is unchanged
  When Sofía opens and answers it
  Then her badge is 0

Scenario: the admin home shows waiting questions @FR-COM-004.13
  Then the admin home shows "1 Pregunta en la bandeja · 1 sin asignar · 1 por responder", linking to the inbox
```

## Rules
- Badge = open conversations of the schools the caller handles that nobody has taken, plus the caller's own whose latest message is from the parent. Resolved ones never count.
- Unread per conversation = messages from anyone else since the caller last opened it. Opening marks it read for the caller only; the parent's *Leído* still turns on when any handler reads it.
- Admin home tile: each open conversation counted once if it is unassigned or awaiting an answer; the detail splits *sin asignar* and *por responder*.

## Layers touched
- [x] Prisma migration `20261205120000_com004_inbox_reads`: table `direct_inbox_reads` (`conversationId`, `userId`, `lastReadAt`).
- [x] Nest: `InboxService.badge`, per-row `unread`, read marked on open and on send; `GET /v1/communication/unread` returns `inbox`; `inbox-attention.ts` shared with the admin home (`AdminAttentionTiles.inbox`).
- [x] OpenAPI regenerated.
- [x] Angular: sidebar badge on *Bandeja de la escuela*, unread and *Por responder* on rows, the admin home tile.
- [x] Tests: Nest unit (3 inbox cases, admin home tile); Playwright `school-inbox.after.spec.ts` (badge, per-handler unread, home tile).

## Out of scope for this slice
- A home page of its own for office staff (their home is still the inbox).
- Email or push about waiting questions.

## Done checklist
- [x] Acceptance criteria pass
- [x] FRD slice table + `capabilities.md` updated
