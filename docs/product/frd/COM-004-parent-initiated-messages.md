# COM-004 — Parents write to teachers and to the school office

| | |
|---|---|
| **Status** | Draft |
| **Context** | COM — Communication (see [capabilities](../capabilities.md#com-communication)) |
| **Owner** | — |
| **Last updated** | 2026-11-30 |
| **Related** | Extends [COM-003](COM-003-channels-and-direct.md) direct messages and **amends BR-COM-003.1** (parents may now start some conversations) · `apps/dashboard-backend/src/app/communication/direct.service.ts`, `communication-access.ts` · `apps/web-dashboard/src/app/communication/direct.ts` |

## 1. Problem & outcome
Today only staff can start a direct conversation (BR-COM-003.1). A parent with a question has to wait for a teacher to write, reply in a channel (if the channel allows it), or go outside the platform (WhatsApp, a phone call, a paper note). General questions about payments, documents, transport or enrolment have no channel at all. Nobody at the school can see them, assign them or follow them up, and the answers stay in whoever's personal phone received them.

When this ships, a parent can:

1. **write directly to a teacher of their child** (a teacher of one of the child's courses, or the child's homeroom teacher). The conversation is the same one-to-one direct conversation as in COM-003, and the teacher sees it in *Mensajes directos*.
2. **write to *Personal de la escuela***, a **shared school inbox** rather than any one person. Everyone who handles the inbox sees the new conversation. One of them takes it, or an admin assigns it to a handler, they answer, and they mark it resolved. If a handler is away, the others can still see the thread and continue it.

**Success metric:** the median time to a first staff answer in the school inbox is under 1 school day, and ≥ 90 % of inbox conversations are assigned within 4 school hours of the first message. Secondary: the share of direct conversations started by parents (adoption).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent | Start (or reopen) a direct conversation with a teacher of a linked child. Start a conversation with *Personal de la escuela* of a linked child's school. Reply in both. | `COMMUNICATION_DIRECT` (existing) | Linked, active children (across organizations) |
| Teacher | Receive and reply to parent-started conversations, exactly like the ones they start (COM-003 FR .13). | `COMMUNICATION_DIRECT` (existing) | Their own conversations |
| School office staff (*inbox handler*) | See every conversation in the inbox of the schools they handle, take one, answer it, resolve or reopen it, and reassign it to another handler. | **New:** `COMMUNICATION_INBOX` | Inbox of the schools they handle (see Q2) |
| School admin | Everything a handler can do, for every school of the organization, and assign conversations to any handler. | `COMMUNICATION_INBOX` (admins hold every permission) | Organization |
| Student | Nothing. Students never see direct messages or the inbox (BR-COM-003.7). | — | — |

> **New persona required.** The seed has no non-teacher staff role today (`SYSADMIN`, `ORG_ADMIN`, `TEACHER`, `STUDENT`, `PARENT`). An inbox handler would therefore have to be an `ORG_ADMIN`. Q1 proposes a seeded `STAFF` role (*Personal administrativo*) with `COMMUNICATION_INBOX` + `COMMUNICATION_DIRECT`. `personas.md` must be updated in the slice that adds it.

## 3. Functional requirements

### A. Parent → teacher
- **FR-COM-004.1**: A parent can open **Nuevo mensaje** in *Mensajes directos*, choose one of their linked children, and see that child's **teachers**: each teacher with an account who teaches a course the child is on (active roster), labelled with the course name(s), plus the child's homeroom teacher, labelled *"Consejero/a de {grupo}"* (BR .1).
- **FR-COM-004.2**: The parent picks a teacher and writes a first message. That starts the direct conversation **about that child**, or reopens the existing one with the same teacher, parent and child, including one the teacher started (same key as FR-COM-003.12). The first message is required (BR .3).
- **FR-COM-004.3**: The teacher sees the conversation in *Mensajes directos* with its unread badge, and on the teacher home as waiting for an answer (FR-COM-003.14 – .16). No new UI for teachers.

### B. Parent → *Personal de la escuela* (school inbox)
- **FR-COM-004.4**: In **Nuevo mensaje**, after choosing a child, the parent also sees **Personal de la escuela · {nombre de la escuela}** as a recipient, for the child's school. Writing to it creates a **new inbox conversation** about that child, with a required **subject** and first message (BR .4, .5).
- **FR-COM-004.5**: The parent sees inbox conversations in the same *Mensajes directos* list, shown as *"Personal de la escuela"*. Inside the conversation, each staff message shows the name of the person who wrote it (Q3). The parent sees the status: *Recibido* (unassigned), *En atención* (assigned) or *Resuelto*.
- **FR-COM-004.6**: Handlers get a **Bandeja de la escuela** page listing the inbox conversations they can see (BR .6), newest activity first, with filters **Sin asignar**, **Asignadas a mí**, **Todas** and **Resueltas**, a school filter when they handle more than one school, and a search by parent or student name or subject.
- **FR-COM-004.7**: A handler can **Tomar** an unassigned conversation, which assigns it to them. A handler can **Reasignar** an assigned conversation to another handler of that school, and an admin can assign any conversation to any handler (BR .7). Every assignment change is recorded with who did it and when, and shown in the conversation's history (*"Asignada a {nombre} por {nombre}"*).
- **FR-COM-004.8**: Any handler who can see the conversation can **reply** in it, whether or not it's assigned to them (BR .8). Messages show the handler's name to everyone.
- **FR-COM-004.9**: The assignee or an admin can **Marcar como resuelta**. A resolved conversation stays readable. If the parent writes again, it **reopens** with its assignee unchanged (BR .9). A handler can also reopen it by hand.
- **FR-COM-004.10**: Handlers see unread and *por responder* counts for the inbox: on the sidebar item **Bandeja de la escuela** (unassigned + assigned to me awaiting an answer) and per conversation (BR .10).
- **FR-COM-004.11**: Either side can **report** an inbox conversation, as in FR-COM-003.20. The report flow, read-only admin review and access log apply unchanged.

## 4. Business rules
- **BR-COM-004.1**: **Teachers a parent can reach.** For a linked child whose enrolment is `ACTIVE`, a parent can reach (a) the teacher of every course where the child is on the active roster (`CourseEnrollment` not excluded; ACA-001 BR .15), and (b) the homeroom teacher of the child's class group (`ClassGroup.teacherId`). The teacher must have a user account. This is **narrower** than the teacher's own reach (BR-COM-003.8, which includes "related groups"): parents only reach teachers who actually teach or counsel their child. Any other teacher gets `403` *"Solo puedes escribir a los docentes de tu acudido"*, and a child the parent isn't linked to gets `404`.
- **BR-COM-004.2**: **BR-COM-003.1 amended.** Parents may start a direct conversation only with a teacher as in BR .1, and only with a chosen child. They may not start one with an admin or another parent, or without a child (`403` / `400`). Students still never start or see anything (BR-COM-003.7).
- **BR-COM-004.3**: A parent-started conversation must carry a non-empty first message (`400` *"El mensaje no puede estar vacío"*). Reopening an existing conversation appends the message and doesn't create a second one.
- **BR-COM-004.4**: **One inbox per school** (Q2). The inbox conversation belongs to the child's school and organization. A parent may write to the inbox of every school where they have an active linked child. Any other school gets `403`.
- **BR-COM-004.5**: The subject is required, 3–120 characters (`400`). Unlike teacher conversations, the inbox does **not** reuse conversations: every *Nuevo mensaje* to the school starts a new one, so each question can be assigned and resolved on its own.
- **BR-COM-004.6**: **Who sees an inbox conversation.** The parent who started it, and every user of the conversation's organization who holds `COMMUNICATION_INBOX` and handles its school (admins handle every school). Anyone else gets `404`, so the conversation's existence isn't revealed (as BR-COM-003.9). A teacher without `COMMUNICATION_INBOX` never sees the inbox.
- **BR-COM-004.7**: **Assignment.** An assignee must be a handler of the conversation's school (`400` *"La persona no atiende la bandeja de esta escuela"*). *Tomar* is only offered on unassigned conversations (`409` if someone took it first, so the UI refreshes). Only the current assignee or an admin may reassign (`403`). Assigning doesn't send a message to the parent. The parent only sees the status change.
- **BR-COM-004.8**: Any handler of the school may reply, assigned or not. Replying to an **unassigned** conversation assigns it to the replier (an implicit *Tomar*), so it never stays *Sin asignar* after a staff answer.
- **BR-COM-004.9**: **Status** is derived and stored as `OPEN` (unassigned or assigned) or `RESOLVED`. A parent message on a `RESOLVED` conversation sets it back to `OPEN` and keeps the assignee. Only the assignee or an admin resolves (`403`). Resolving twice is a no-op.
- **BR-COM-004.10**: **Por responder** for the inbox: an `OPEN` conversation whose latest message is from the parent. *Unread* for a handler is per user: the messages since that handler last opened it. Opening an inbox conversation never marks it read for **other** handlers. The parent's *Leído* indicator (FR-COM-003.13) turns on when **any** handler has read the message.
- **BR-COM-004.11**: If the child stops being active or is unlinked, or the teacher stops teaching the child, existing conversations stay readable to both sides, but the parent can no longer **start** new ones that BR .1 / .4 no longer allow. Replying in an existing conversation remains allowed (Q6).

## 5. Data
*(Proposed; confirm in S01/S02.)*
- `DirectConversation` (existing) gains:
  - `kind` enum `TEACHER` | `SCHOOL_INBOX` (default `TEACHER`; existing rows stay `TEACHER`);
  - `startedById` (who opened it: staff or parent), used for the metric;
  - for `SCHOOL_INBOX` only: `schoolId`, `subject`, `assigneeUserId?`, `status` (`OPEN` | `RESOLVED`), `resolvedAt?`, `resolvedById?`. `staffUserId` becomes nullable, because an inbox conversation has no single staff participant.
- `DirectInboxRead` (`conversationId`, `userId`, `lastReadAt`): per-handler read state (BR .10).
- `DirectInboxEvent` (`conversationId`, `actorId`, `type`: `ASSIGNED` | `RESOLVED` | `REOPENED`, `assigneeUserId?`, `createdAt`): assignment and status history (FR .7).
- *(If Q2 = per school with explicit handlers)* `SchoolInboxHandler` (`schoolId`, `userId`), managed by admins.
- Permission `COMMUNICATION_INBOX`: added to `Perm` in `prisma/scripts/seed-roles-permissions.ts` and `libs/auth/src/lib/permissions/permissions.constants.ts`, granted to `ORG_ADMIN` (implicitly) and to the new `STAFF` role (Q1).
- Tenancy: every inbox read and write is filtered by `organizationId` **and** the handler's schools. Parents are scoped to their linked children's organizations and schools.
- Audit: assignment and status events in `DirectInboxEvent`. Report reviews reuse `DirectConversationAccess`. No message bodies in application logs (COM-003 §8).

## 6. API surface
All under `/api/v1/communication`.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET direct/teachers?studentId=` | Teachers a parent may write to for a child | `COMMUNICATION_DIRECT` | .1, BR .1 |
| `POST direct` | Extended: a parent sends `{ teacherUserId, studentId, body }` (staff keep `{ parentUserId, … }`) | `COMMUNICATION_DIRECT` | .2, BR .2 .3 |
| `GET direct/schools` | Schools whose inbox the parent may write to (per child) | `COMMUNICATION_DIRECT` | .4, BR .4 |
| `POST direct/inbox` | Parent starts an inbox conversation `{ studentId, subject, body }` | `COMMUNICATION_DIRECT` | .4, BR .4 .5 |
| `GET direct` / `GET direct/:id` / `POST direct/:id/messages` | Extended to include the parent's inbox conversations, status and sender names | `COMMUNICATION_DIRECT` | .5 |
| `GET inbox?filter=&schoolId=&q=` | Handler's inbox list | `COMMUNICATION_INBOX` | .6 |
| `GET inbox/:id` | Conversation, history, assignee (marks read for this handler) | `COMMUNICATION_INBOX` | .6 .7 |
| `POST inbox/:id/messages` | Handler replies (implicit take) | `COMMUNICATION_INBOX` | .8, BR .8 |
| `POST inbox/:id/assign` | `{ assigneeUserId }` or take (self) | `COMMUNICATION_INBOX` | .7, BR .7 |
| `POST inbox/:id/resolve` · `POST inbox/:id/reopen` | Status | `COMMUNICATION_INBOX` | .9, BR .9 |
| `GET inbox/handlers?schoolId=` | Who can be assigned | `COMMUNICATION_INBOX` | .7 |
| `GET unread` | Extended: `{ channels, direct, inbox }` | `COMMUNICATION_VIEW` | .10 |

Events / side effects: none in v1 (the UI polls, as in COM-003). Email notification to the teacher or assignee is Q5.

## 7. UX
- **Parent, *Mensajes directos*:** the **Nuevo mensaje** button now shows for parents too. Step 1, *¿Sobre quién?*: the child (skipped with one child). Step 2, *¿A quién?*: a list of the child's teachers (name + course chips, homeroom badge) and, separated at the top, **Personal de la escuela** with the hint *"Para preguntas generales: pagos, documentos, horarios, transporte…"*. Step 3: the message (and *Asunto* for the school). The list shows inbox threads with a school icon and a status chip.
- **Handler, *Bandeja de la escuela*** (`/communication/inbox`, sidebar item for `COMMUNICATION_INBOX`, with badge): a list with filter tabs, an assignee avatar or *Sin asignar*, a status chip and the child and parent. The detail page has the thread, a composer, a *Tomar* / *Reasignar* menu, *Marcar como resuelta* / *Reabrir*, and the history inline (*"Ana Pérez tomó la conversación · 9:12"*).
- **Teacher:** unchanged; parent-started conversations look like any other.
- States: empty (*"No hay mensajes en la bandeja"*), loading, error, no permission (route guard → 403 page), resolved (banner *"Resuelta por {nombre}"*, composer still available to reopen).
- Design-system components: `libs/ui` list, tabs, chip/badge, avatar, menu, textarea, empty-state. No raw palette colours.

## 8. Non-functional
- Message bodies are personal data about minors. Keep them out of logs (COM-003 §8).
- The inbox list paginates (≤ 50 per page). Per-handler unread counts use one grouped query.
- Spanish UI. Status names are fixed: *Recibido*, *En atención*, *Resuelto* (parent) and *Sin asignar*, *Asignada*, *Resuelta* (staff).
- Mobile first for parents: the 3-step *Nuevo mensaje* must work at 360 px.

## 9. Out of scope
- Attachments, canned replies or templates, SLAs with escalation, categories or routing rules (Q4).
- Parents writing to admins personally, to other parents, or to staff outside the inbox.
- Forwarding an inbox conversation to a teacher (the handler can tell the parent to write to the teacher). Possible follow-up.
- Teacher "office hours" or opting out of parent-started messages (Q7).
- Real-time updates, push and email (Q5).

## 10. Open questions
- [ ] **Q1: Who handles the inbox?** There is no non-teacher staff role today. *Suggestion:* seed a `STAFF` role (*Personal administrativo*) with `COMMUNICATION_VIEW`, `COMMUNICATION_DIRECT` and `COMMUNICATION_INBOX`, and let admins also grant `COMMUNICATION_INBOX` to individual teachers' roles if they want (e.g. a coordinator). Blocks S02.
- [ ] **Q2: One inbox per school or per organization, and how are handlers scoped?** Staff users belong to an organization, not a school. *Suggestion:* one inbox **per school** (parents think in schools; multi-school organizations route to the right office), with an explicit handler list per school managed by admins (`SchoolInboxHandler`). With one school, everyone holding `COMMUNICATION_INBOX` handles it. Blocks S02.
- [ ] **Q3: Do parents see the handler's name or just "Personal de la escuela"?** *Suggestion:* the list says *Personal de la escuela*, and each message shows the real name (accountability, and parents know who answered). Blocks S02.
- [ ] **Q4: Categories (Pagos, Admisiones, Transporte…) to route questions?** *Suggestion:* defer. Subject + manual assignment first; add categories when schools ask.
- [ ] **Q5: Notifications.** Should the teacher or the assignee get an email when a parent writes, and the parent when staff answer? COM-003 has no email for direct messages. *Suggestion:* defer to a later slice (S05): a digest email for unanswered conversations older than 24 h, reusing the COM-003-S05 job pattern.
- [ ] **Q6: When the child leaves the course or group**, may the parent keep writing in an existing conversation with that teacher? *Suggestion:* yes (BR .11); only starting a new one is blocked.
- [ ] **Q7: Can a teacher limit parent-started messages** (office hours, opt-out)? *Suggestion:* not in v1. Show the hint *"Los docentes responden en horario escolar"* in the composer.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [COM-004-S01](../slices/COM-004-S01-parent-writes-teacher.md) | Parent writes to a child's teacher | .1–.3, BR .1–.3 .11 | Proposed |
| COM-004-S02 | School inbox: parent writes to *Personal de la escuela*; handlers see and answer it (shared, no assignment yet); `COMMUNICATION_INBOX` + `STAFF` role seeded | .4–.6 .8 .11, BR .4–.6 .10 | Proposed (blocked by Q1–Q3) |
| COM-004-S03 | Take, assign and reassign, with history | .7, BR .7 .8 | Proposed |
| COM-004-S04 | Resolve / reopen and parent-facing status | .9, BR .9 | Proposed |
| COM-004-S05 | Inbox badges, *por responder*, home widget for handlers | .10, BR .10 | Proposed |
| COM-004-S06 | Email digest for unanswered conversations (if Q5 = yes) | — | Proposed |
