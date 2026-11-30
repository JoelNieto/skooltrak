# COM-004-S02 — School inbox: parents write to *Personal de la escuela*

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.7, .8, .9, .11, .15; BR-COM-004.4, .5, .6, .14, .11 (inbox part) |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 3 days |
| **Decided** | 2026-11-30: new `STAFF` role (Q1); one inbox per school with handlers chosen by admins (Q2); parents only see "Personal de la escuela" (Q3) |

## User-visible outcome
"As a parent I can send a general question to *Personal de la escuela*. As office staff I see it in *Bandeja de la escuela* and answer it, and the parent sees the answer from the school, not from me. As an admin I choose who answers each school's inbox."

## Acceptance criteria
```gherkin
Background:
  Given Paula is the parent of Ana (active, Colegio E2E)
  And Sofía has the role "Personal administrativo" (STAFF)

Scenario: a school without handlers can't be written to @BR-COM-004.4
  Given nobody handles the inbox of Colegio E2E
  Then Paula is not offered "Personal de la escuela" and a direct API call gets 403

Scenario: the admin chooses who handles the inbox @FR-COM-004.15
  When the admin opens the school page, tab "Bandeja", and adds Sofía
  Then Sofía is listed as handling the inbox

Scenario: the parent writes to the school @FR-COM-004.7 @FR-COM-004.8 @BR-COM-004.5
  When Paula presses "Nuevo mensaje", chooses Ana, then "Personal de la escuela · Colegio E2E"
  And writes the subject "Certificado de notas" and a message
  Then a new conversation "Personal de la escuela · Colegio E2E" opens with her message

Scenario: the office staff answers @FR-COM-004.9 @FR-COM-004.11
  When Sofía opens "Bandeja de la escuela"
  Then she sees "Certificado de notas" from Paula, marked "Por responder"
  And she answers it

Scenario: the parent never sees who answered @BR-COM-004.14
  Then Paula sees the answer from "Personal de la escuela"
  And neither the page nor the API response contains Sofía's name or email

Scenario: only handlers and admins reach the inbox @BR-COM-004.6
  Then teachers and parents get 403 on the inbox API, admins see it, and only admins manage handlers
```

## Layers touched
- [x] Prisma migration `20261202120000_com004_school_inbox`: enum `DirectConversationKind` (`TEACHER`, `SCHOOL_INBOX`); `DirectConversation.kind`, `schoolId`, `subject`; `staffUserId` nullable; table `school_inbox_handlers` (`schoolId`, `userId`, `addedById`).
- [x] Seed: permission `COMMUNICATION_INBOX`; role `STAFF` (*School office staff*) with `VIEW_SCHOOLS`, `VIEW_STUDENTS`, `VIEW_PARENTS`, `VIEW_CLASS_GROUPS`, `COMMUNICATION_VIEW`, `COMMUNICATION_DIRECT`, `COMMUNICATION_INBOX`; also in `libs/auth` `Perm` / `DefaultRole`.
- [x] Nest: `InboxService` + `InboxController` (`/v1/communication/inbox`, `@RequirePermissions(COMMUNICATION_INBOX)`); parent endpoints `GET direct/schools`, `POST direct/inbox` in `DirectService`; parent responses anonymised (`SCHOOL_STAFF`), also on the parent home's message list; reports and admin review show "Personal de la escuela · {escuela}" as the staff side.
- [x] OpenAPI → `bun nx run dashboard-backend:openapi`
- [x] Angular: `/communication/inbox` (*Bandeja de la escuela*, sidebar item for `COMMUNICATION_INBOX`); the school option, *Asunto* and inbox threads in *Mensajes directos*; school page tab *Bandeja* (admins) to manage handlers; `STAFF` users' `/home` shows the inbox.
- [x] Tests: Nest unit (`inbox.service.spec.ts`, `parent-direct.spec.ts`: scope per school, cross-organization 404, parents/students refused, anonymisation, subject rules, handler eligibility); Playwright `school-inbox.after.spec.ts` with a new `staff` persona.

## Out of scope for this slice
- Assignment, *Tomar*, history (S03); resolve/reopen and parent-facing status (S04); per-handler unread and badges (S05); categories (S06); teacher preferences (S07).
- A way for school admins to give someone the `STAFF` role (FRD Q9).
- Handlers reporting an inbox conversation (parents can, through the existing report flow).

## Done checklist
- [x] Acceptance criteria pass (`school-inbox.after.spec.ts`, 6 tests)
- [x] Cross-tenant / wrong-role access refused (unit + e2e)
- [x] FRD slice table + `capabilities.md` updated
- [x] `personas.md`: new persona *School office staff* (`STAFF`)
