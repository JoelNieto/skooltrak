# COM-004 — Parents write to teachers and to the school office

| | |
|---|---|
| **Status** | In build (every slice S01–S08 in review) |
| **Context** | COM — Communication (see [capabilities](../capabilities.md#com-communication)) |
| **Owner** | — |
| **Last updated** | 2026-11-30 |
| **Related** | Extends [COM-003](COM-003-channels-and-direct.md) direct messages and **amends BR-COM-003.1** (parents may now start some conversations) · `apps/dashboard-backend/src/app/communication/direct.service.ts`, `communication-access.ts` · `apps/web-dashboard/src/app/communication/direct.ts` |

## 1. Problem & outcome
Today only staff can start a direct conversation (BR-COM-003.1). A parent with a question has to wait for a teacher to write, reply in a channel (if the channel allows it), or go outside the platform (WhatsApp, a phone call, a paper note). General questions about payments, documents, transport or enrolment have no channel at all. Nobody at the school can see them, assign them or follow them up, and the answers stay in whoever's personal phone received them.

When this ships, a parent can:

1. **write directly to a teacher of their child** (a teacher of one of the child's courses, or the child's homeroom teacher), unless the teacher has turned parent messages off. The conversation is the same one-to-one direct conversation as in COM-003, and the teacher sees it in *Mensajes directos*.
2. **write to *Personal de la escuela***, a **shared inbox per school** rather than any one person. The parent picks a **category** (Pagos, Documentos…). Every handler of that school sees the conversation. One of them takes it, or an admin assigns it (or the category does), they answer as *Personal de la escuela*, and they mark it resolved.

**Success metric:** the median time to a first staff answer in the school inbox is under 1 school day, and ≥ 90 % of inbox conversations are assigned within 4 school hours of the first message. Secondary: the share of direct conversations started by parents (adoption).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent | Start (or reopen) a direct conversation with a teacher of a linked child. Start a conversation with *Personal de la escuela* of a linked child's school. Reply in both while BR .11 allows. | `COMMUNICATION_DIRECT` (existing) | Linked, active children (across organizations) |
| Teacher | Receive and reply to parent-started conversations like the ones they start (COM-003 FR .13). Turn parent-started messages on/off and publish their *horario de atención*. | `COMMUNICATION_DIRECT` (existing) | Their own conversations and settings |
| **School office staff** (*inbox handler*), **new role `STAFF`** (*Personal administrativo*) | See every conversation in the inbox of the schools they handle, take one, answer it as *Personal de la escuela*, reassign it, and resolve or reopen it. | **New:** `COMMUNICATION_INBOX` (+ `COMMUNICATION_VIEW`, `COMMUNICATION_DIRECT`) | Schools they are a handler of (BR .6) |
| School admin | Everything a handler can do, for every school. Choose each school's handlers and categories, and assign any conversation. | All (admins hold every permission) | Organization |
| Student | Nothing. Students never see direct messages or the inbox (BR-COM-003.7). | — | — |

> **New persona.** `STAFF` is a new seeded role. Add it to `personas.md` and the permission matrix in the slice that seeds it (S02). Admins may also grant `COMMUNICATION_INBOX` to another role (e.g. a coordinator's). Holding the permission isn't enough: the user must also be listed as a handler of the school (BR .6).

## 3. Functional requirements

### A. Parent → teacher
- **FR-COM-004.1**: A parent can open **Nuevo mensaje** in *Mensajes directos*, choose one of their linked children, and see that child's **teachers**: each teacher with an account who teaches a course the child is on (active roster), labelled with the course name(s), plus the child's homeroom teacher, labelled *"Consejero/a de {grupo}"* (BR .1). Teachers who turned parent messages off aren't listed (BR .12).
- **FR-COM-004.2**: The parent picks a teacher and writes a first message. That starts the direct conversation **about that child**, or reopens the existing one with the same teacher, parent and child, including one the teacher started (same key as FR-COM-003.12). The first message is required (BR .3).
- **FR-COM-004.3**: The teacher sees the conversation in *Mensajes directos* with its unread badge, and on the teacher home as waiting for an answer (FR-COM-003.14 – .16).
- **FR-COM-004.4**: When the teacher no longer teaches or counsels the child, or the child is no longer active, the conversation becomes **read-only** for both sides, with the banner *"Esta conversación está cerrada: {docente} ya no es docente de {estudiante}."* (BR .11).

### B. Teacher availability *(decided 2026-11-30, Q7)*
- **FR-COM-004.5**: In *Mensajes directos → Preferencias*, a teacher can switch **"Recibir mensajes de acudientes"** on or off (on by default). When it's off, parents can't start new conversations with them. Existing conversations still work, and the teacher can still start conversations.
- **FR-COM-004.6**: A teacher can set a ***Horario de atención***: a free-text line (≤ 120 characters, e.g. *"Lunes a viernes, 7:00–15:00"*). Parents see it on the teacher's row in *Nuevo mensaje* and above the composer of the conversation. It's informational only and blocks nothing.

### C. Parent → *Personal de la escuela* (school inbox)
- **FR-COM-004.7**: In **Nuevo mensaje**, after choosing a child, the parent also sees **Personal de la escuela · {nombre de la escuela}** for the child's school. Writing to it asks for a **category** (required, from the school's active categories), a **subject** and a first message, and creates a **new inbox conversation** about that child (BR .4, .5, .13).
- **FR-COM-004.8**: The parent sees inbox conversations in the same *Mensajes directos* list, shown as *"Personal de la escuela"* with the category. Every staff message is shown as written by ***Personal de la escuela***. The parent never sees the handler's name (BR .14). The parent sees the status: *Recibido* (unassigned), *En atención* (assigned) or *Resuelto*.
- **FR-COM-004.9**: Handlers get a **Bandeja de la escuela** page listing the inbox conversations they can see (BR .6), newest activity first, with filters **Sin asignar**, **Asignadas a mí**, **Todas** and **Resueltas**, a category filter, a school filter when they handle more than one school, and a search by parent or student name or subject. Staff see the real name of the handler behind each message.
- **FR-COM-004.10**: A handler can **Tomar** an unassigned conversation, which assigns it to them. The current assignee can **Reasignar** it to another handler of that school, and an admin can assign any conversation to any handler (BR .7). Every assignment change is recorded with who did it and when, and shown to staff in the conversation's history (*"Asignada a {nombre} por {nombre}"*).
- **FR-COM-004.11**: Any handler of the school can **reply**, whether or not the conversation is assigned to them (BR .8).
- **FR-COM-004.12**: The assignee or an admin can **Marcar como resuelta**. A resolved conversation stays readable. If the parent writes again, it **reopens** with its assignee unchanged (BR .9). A handler can also reopen it by hand. A handler can **change the category** of an open conversation (it's recorded in the history).
- **FR-COM-004.13**: Handlers see unread and *por responder* counts for the inbox: on the sidebar item **Bandeja de la escuela** (unassigned + assigned to me awaiting an answer) and per conversation (BR .10).
- **FR-COM-004.14**: Either side can **report** an inbox conversation, as in FR-COM-003.20. The report flow, read-only admin review and access log apply unchanged. Admins see the handlers' real names in the review.

### D. Inbox setup (admins) *(decided 2026-11-30, Q1, Q2, Q4)*
- **FR-COM-004.15**: On the school page, under **Bandeja de la escuela**, an admin can add and remove the school's **handlers**, choosing from users of the organization who hold `COMMUNICATION_INBOX`. Until a school has at least one handler, parents don't see *Personal de la escuela* for it (BR .4).
- **FR-COM-004.16**: In the same place, an admin manages the school's **categories**: name (≤ 40 characters), order, active/inactive and an optional **default assignee** (one of the school's handlers). New schools, and existing schools when S06 ships, start with *Pagos y estado de cuenta*, *Matrícula y documentos*, *Horarios y calendario*, *Transporte* and *Otros*, none with a default assignee.

- **FR-COM-004.17**: *(decided 2026-11-30, Q9)* On the same tab, an admin can **invite office staff** who have no account yet: *Nombre*, *Apellido* and *Correo*. That creates their account with the *Personal administrativo* role (`STAFF`) in the organization, makes them a handler of that school, and emails them a link to set their password, as for invited teachers. Until they do, their row shows *Invitación enviada*, *Invitación pendiente* or *No se pudo enviar la invitación*, with **Reenviar** (BR .15).

## 4. Business rules
- **BR-COM-004.1**: **Teachers a parent can reach.** For a linked child whose enrolment is `ACTIVE`, a parent can reach (a) the teacher of every course where the child is on the active roster (`CourseEnrollment` not excluded; ACA-001 BR .15), and (b) the homeroom teacher of the child's class group (`ClassGroup.teacherId`). The teacher must have a user account. This is **narrower** than the teacher's own reach (BR-COM-003.8, which includes "related groups"): parents only reach teachers who actually teach or counsel their child. Any other teacher gets `403` *"Solo puedes escribir a los docentes de tu acudido"*, and a child the parent isn't linked to gets `404`.
- **BR-COM-004.2**: **BR-COM-003.1 amended.** Parents may start a direct conversation only with a teacher as in BR .1, and only with a chosen child. They may not start one with an admin, a `STAFF` user or another parent (`403`), or without a child (`400`). Students still never start or see anything (BR-COM-003.7).
- **BR-COM-004.3**: A parent-started conversation must carry a non-empty first message (`400` *"El mensaje no puede estar vacío"*). Reopening an existing conversation appends the message and doesn't create a second one.
- **BR-COM-004.4**: **One inbox per school.** The inbox conversation belongs to the child's school and organization. A parent may write to the inbox of every school where they have an active linked child **and** that has at least one handler (`403` otherwise).
- **BR-COM-004.5**: The subject is required, 3–120 characters (`400`). The inbox does **not** reuse conversations: every *Nuevo mensaje* to the school starts a new one, so each question can be assigned and resolved on its own.
- **BR-COM-004.6**: **Who sees an inbox conversation.** The parent who started it, and every user who holds `COMMUNICATION_INBOX` **and** is a handler of its school (`SchoolInboxHandler`). Admins of the organization see every school. Anyone else gets `404`, so the conversation's existence isn't revealed (as BR-COM-003.9). Removing a handler from a school removes their access immediately, and their open assignments in that school become *Sin asignar*.
- **BR-COM-004.7**: **Assignment.** An assignee must be a current handler of the conversation's school (`400` *"La persona no atiende la bandeja de esta escuela"*). *Tomar* is only accepted on unassigned conversations (`409` if someone took it first, so the UI refreshes). Only the current assignee or an admin may reassign (`403`). Assigning doesn't send the parent a message. The parent only sees the status change.
- **BR-COM-004.8**: Any handler of the school may reply, assigned or not. Replying to an **unassigned** conversation assigns it to the replier (an implicit *Tomar*), so it never stays *Sin asignar* after a staff answer.
- **BR-COM-004.9**: **Status** is stored as `OPEN` (unassigned or assigned) or `RESOLVED`. A parent message on a `RESOLVED` conversation sets it back to `OPEN` and keeps the assignee. Only the assignee or an admin resolves (`403`). Resolving twice is a no-op. *(S04)* *Todas*, *Sin asignar* and *Asignadas a mí* list open conversations only; *Resueltas* lists the resolved ones. A staff answer on a resolved conversation doesn't reopen it (a handler can add a closing note); reopening is explicit (*Reabrir*) or by the parent writing. Removing a handler leaves their resolved conversations as they were.
- **BR-COM-004.10**: **Por responder** for the inbox: an `OPEN` conversation whose latest message is from the parent. *Unread* for a handler is per user: the messages since that handler last opened it. Opening an inbox conversation never marks it read for **other** handlers. The parent's *Leído* indicator (FR-COM-003.13) turns on when **any** handler has read the message.
- **BR-COM-004.11**: **Closed when the relationship ends** *(decided 2026-11-30, Q6)*. A teacher–parent conversation about a child accepts new messages only while the child's enrolment is `ACTIVE`, the parent is still linked to the child, and the teacher still reaches the child: per BR .1 for a conversation the parent started, and per BR-COM-003.8 for one the teacher started. Otherwise both sides get `403` *"Esta conversación está cerrada"* and see the banner (FR .4). It reopens by itself if the relationship comes back. Messages stay readable. An inbox conversation follows the same rule for the parent: they can't write once they have no active linked child in that school. Handlers can still write, to close the matter.
- **BR-COM-004.12**: **Teacher opt-out** *(decided 2026-11-30, Q7)*. With *"Recibir mensajes de acudientes"* off, the teacher isn't listed (FR .1), and a parent's attempt to start a **new** conversation with them gets `403` *"Este docente no recibe mensajes nuevos de acudientes"*. Reopening a conversation that already has messages is allowed (it's not new), and so are BR .11 and the teacher's own starts. The opt-out isn't shown to parents as a reason. The teacher simply doesn't appear.
- **BR-COM-004.13**: **Categories.** The category must be an active category of the conversation's school (`400`). If the category has a default assignee who is still a handler of the school, the new conversation is assigned to them (history: *"Asignada automáticamente por categoría"*). Otherwise it stays *Sin asignar*. Deactivating a category hides it from parents and keeps it on existing conversations. A category in use can't be deleted (`409`), only deactivated. A school always keeps at least one active category (`400`).
- **BR-COM-004.14**: **Anonymous staff to parents** *(decided 2026-11-30, Q3)*. Every response a **parent** receives (`GET direct`, `GET direct/:id`) shows staff messages, status changes and the assignee as *Personal de la escuela*, with no user id or name. Staff endpoints and the admin review of a report (FR .14) include the real names. The sender is always stored.

- **BR-COM-004.15**: **Inviting office staff.** Only the organization's admins invite (`403`), to a school of their organization (`404`). The email is trimmed and lower-cased. An existing `STAFF` account of the same organization is simply added as a handler, with no new email. Any other existing account is never taken over: one of another organization gets `409` *"Ese correo ya pertenece a una cuenta de otra organización"*, and any other role or an account without an organization gets `409` *"Ese correo ya tiene una cuenta con otro rol"*. If the email can't be sent, the account and the handler stay and the failure is recorded, so the admin can resend. Invited accounts skip onboarding. The invitation link works like a teacher's: 24 hours, and resending invalidates the previous link.

## 5. Data
*(Proposed; confirm in S01/S02.)*
- `DirectConversation` (existing) gains:
  - `kind` enum `TEACHER` | `SCHOOL_INBOX` (default `TEACHER`; existing rows stay `TEACHER`);
  - `startedById` (who opened it: staff or parent), for the metric and BR .11;
  - for `SCHOOL_INBOX` only: `schoolId`, `categoryId`, `subject`, `assigneeUserId?`, `status` (`OPEN` | `RESOLVED`), `resolvedAt?`, `resolvedById?`. `staffUserId` becomes nullable, because an inbox conversation has no single staff participant.
- `Teacher` gains `acceptsParentMessages Boolean @default(true)` and `officeHours String?` *(S07)*.
- `SchoolInboxHandler` (`schoolId`, `userId`, unique pair).
- `SchoolInboxCategory` (`schoolId`, `name`, `position`, `active`, `defaultAssigneeUserId?`).
- `DirectInboxRead` (`conversationId`, `userId`, `lastReadAt`): per-handler read state (BR .10).
- `DirectInboxEvent` (`conversationId`, `actorId?` (null = automatic), `type`: `ASSIGNED` | `UNASSIGNED` | `RESOLVED` | `REOPENED` | `CATEGORY_CHANGED`, `assigneeUserId?`, `categoryId?`, `createdAt`).
- Permission `COMMUNICATION_INBOX` and role `STAFF`, both in `prisma/scripts/seed-roles-permissions.ts` and `libs/auth/src/lib/permissions/permissions.constants.ts`. `STAFF` gets `COMMUNICATION_VIEW`, `COMMUNICATION_DIRECT` and `COMMUNICATION_INBOX`. `STAFF` counts as staff for COM-003 (`isStaffRole`), but parents can't start conversations with `STAFF` users (BR .2).
- Tenancy: every inbox read and write is filtered by `organizationId` **and** the handler's schools. Parents are scoped to their linked children's organizations and schools.
- Audit: assignment, status and category events in `DirectInboxEvent`. Report reviews reuse `DirectConversationAccess`. No message bodies in application logs (COM-003 §8).

## 6. API surface
All under `/api/v1/communication` unless noted.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET direct/teachers?studentId=` | Teachers a parent may write to for a child, with their *horario de atención* | `COMMUNICATION_DIRECT` | .1 .6, BR .1 .12 |
| `POST direct/teachers` | A parent starts or reopens the conversation `{ teacherUserId, studentId, body }` (staff keep `POST direct`, which still refuses parents) | `COMMUNICATION_DIRECT` | .2, BR .2 .3 .12 |
| `GET direct/:id` · `POST direct/:id/messages` | Extended: `open` flag; sending is refused when closed (BR .11) | `COMMUNICATION_DIRECT` | .4 |
| `GET direct/preferences` · `PUT direct/preferences` | Teacher's opt-out and office hours (stored on `Teacher.acceptsParentMessages`, `Teacher.officeHours`) | `COMMUNICATION_DIRECT` (teachers only, `403` otherwise) | .5 .6 |
| `GET direct/schools?studentId=` | The school inbox the parent may write to, with its active categories | `COMMUNICATION_DIRECT` | .7, BR .4 |
| `POST direct/inbox` | Parent starts an inbox conversation `{ studentId, categoryId, subject, body }` | `COMMUNICATION_DIRECT` | .7, BR .4 .5 .13 |
| `GET direct` / `GET direct/:id` | Extended: the parent's inbox conversations, anonymised (BR .14) | `COMMUNICATION_DIRECT` | .8 |
| `GET inbox?filter=&schoolId=&categoryId=&q=&page=` | Handler's inbox list | `COMMUNICATION_INBOX` | .9 |
| `GET inbox/:id` | Conversation, history, assignee (marks read for this handler) | `COMMUNICATION_INBOX` | .9 .10 |
| `POST inbox/:id/messages` | Handler replies (implicit take) | `COMMUNICATION_INBOX` | .11, BR .8 |
| `POST inbox/:id/assign` | `{ assigneeUserId }`, or take (self) | `COMMUNICATION_INBOX` | .10, BR .7 |
| `POST inbox/:id/resolve` · `POST inbox/:id/reopen` · `PATCH inbox/:id` (category) | Status, category | `COMMUNICATION_INBOX` | .12, BR .9 |
| `GET inbox/schools` | Schools the caller handles, for the school filter | `COMMUNICATION_INBOX` | .9 |
| `GET inbox/handlers?schoolId=` | Who can be assigned | `COMMUNICATION_INBOX` | .10 |
| `GET/POST inbox/schools/:schoolId/handlers` · `DELETE inbox/schools/:schoolId/handlers/:userId` | Manage handlers (GET also returns the users who could be added, and each one's invitation status) | Admin (`403` otherwise) | .15 |
| `POST inbox/schools/:schoolId/invitations` | Invite office staff `{ firstName, lastName, email }` | Admin (`403` otherwise) | .17, BR .15 |
| `POST /api/v1/auth/resend-invitation` (existing) | Resend the invitation; now also for `STAFF` accounts | authenticated | .17 |
| `GET/POST inbox/schools/:schoolId/categories` · `PATCH/DELETE inbox/schools/:schoolId/categories/:id` | Manage categories (`PATCH` renames, (de)activates, moves `UP`/`DOWN`, sets or clears the default assignee) | Admin (`403` otherwise) | .16, BR .13 |
| `GET inbox/categories?schoolId=` · `PATCH inbox/:id { categoryId }` | Categories to filter by; move a conversation | `COMMUNICATION_INBOX` | .9 .12 |
| `GET unread` | Extended: `{ channels, direct, inbox }` | `COMMUNICATION_VIEW` | .13 |

Events / side effects: none in v1 (the UI polls, as in COM-003). No email (Q5, deferred).

## 7. UX
- **Parent, *Mensajes directos*:** the **Nuevo mensaje** button now shows for parents too. Step 1, *¿Sobre quién?*: the child (skipped with one child). Step 2, *¿A quién?*: **Personal de la escuela** first, with the hint *"Para preguntas generales: pagos, documentos, horarios, transporte…"*, then the child's teachers (name, course chips, homeroom badge, *horario de atención*). Step 3: the message; for the school, *Categoría* (select) and *Asunto* too. The list shows inbox threads with a school icon, the category and a status chip. Closed conversations show the banner and no composer.
- **Teacher, *Mensajes directos → Preferencias*:** the switch *"Recibir mensajes de acudientes"* and the *Horario de atención* field.
- **Handler, *Bandeja de la escuela*** (`/communication/inbox`, sidebar item for `COMMUNICATION_INBOX` handlers, with badge): a list with filter tabs, category and school filters, an assignee avatar or *Sin asignar*, a status chip and the child and parent. The detail page has the thread (with real names and the note *"Los acudientes ven estos mensajes como «Personal de la escuela»"*), a composer, *Tomar* / *Reasignar*, *Cambiar categoría*, *Marcar como resuelta* / *Reabrir*, and the history inline.
- **Admin, school page → *Bandeja de la escuela***: the handler list (add/remove) and categories (add, rename, reorder, activate, default assignee).
- States: empty (*"No hay mensajes en la bandeja"*), loading, error, no permission (route guard → 403 page), resolved (banner *"Resuelta"*), closed conversation (banner, FR .4), school without handlers (the option is hidden for parents).
- Design-system components: `libs/ui` list, tabs, chip/badge, avatar, menu, select, switch, textarea, empty-state. No raw palette colours.

## 8. Non-functional
- Message bodies are personal data about minors. Keep them out of logs (COM-003 §8).
- Staff anonymity (BR .14) is enforced in the API response, not only hidden in the UI. Tests assert that no staff user id or name is in parent payloads.
- The inbox list paginates (≤ 50 per page). Per-handler unread counts use one grouped query.
- Spanish UI. Status names are fixed: *Recibido*, *En atención*, *Resuelto* (parent) and *Sin asignar*, *Asignada*, *Resuelta* (staff).
- Mobile first for parents: the 3-step *Nuevo mensaje* must work at 360 px.

## 9. Out of scope
- Attachments, canned replies, SLAs with escalation, or routing rules beyond a category's default assignee.
- Parents writing to admins or `STAFF` personally, to other parents, or outside the inbox.
- Forwarding an inbox conversation to a teacher (the handler can tell the parent to write to the teacher). Possible follow-up.
- Office hours that block or delay messages (they're informational, FR .6). An admin policy forcing teachers to accept messages.
- Real-time updates, push and email (Q5, deferred).

## 10. Open questions
- [x] **Q1: Who handles the inbox?** **Decided (2026-11-30):** a new seeded `STAFF` role (*Personal administrativo*) with `COMMUNICATION_INBOX`. Admins may grant the permission to other roles too.
- [x] **Q2: Inbox scope.** **Decided (2026-11-30):** one inbox per school, with an explicit handler list per school managed by admins (FR .15, BR .6).
- [x] **Q3: What parents see as the sender.** **Decided (2026-11-30):** only *Personal de la escuela*; names are visible to staff only (BR .14).
- [x] **Q4: Categories.** **Decided (2026-11-30):** in v1. Each school has its own categories, managed by admins, seeded with five defaults, each with an optional default assignee (FR .16, BR .13).
- [x] **Q5: Email notifications.** **Deferred (2026-11-30).** No email in v1. A later digest for unanswered conversations can follow the COM-003-S05 job pattern.
- [x] **Q6: When the child leaves the course or group.** **Decided (2026-11-30):** the conversation becomes read-only for both sides until the relationship comes back (FR .4, BR .11).
- [x] **Q7: Teacher opt-out / office hours.** **Decided (2026-11-30):** in v1. An on/off switch for new parent-started conversations, plus an informational *horario de atención* (FR .5, .6, BR .12).
- [x] **Q9: How does a school admin give someone the `STAFF` role?** *(found in S02)* **Decided (2026-11-30):** the school admin invites office staff from the school's *Bandeja* tab (FR .17, BR .15, slice S08). Join requests still don't offer the role.
- [x] **Q10: May office staff start direct conversations with parents?** *(found in S08)* `STAFF` holds `COMMUNICATION_DIRECT`, and COM-003 gives non-teacher staff roles organization-wide reach, so office staff can write to any parent of the organization, as admins can. **Decided (2026-11-30):** yes, keep it.
- [ ] **Q8: Defaults to confirm.** The five default categories, office hours as free text (not a weekly schedule), opt-out hiding the teacher silently, and handlers still able to write after the family leaves the school (BR .11). Proposed as written; change them before S06 / S07 if needed.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [COM-004-S01](../slices/COM-004-S01-parent-writes-teacher.md) | Parent writes to a child's teacher; closed when the relationship ends | .1–.4, BR .1–.3 .11 | In review |
| [COM-004-S02](../slices/COM-004-S02-school-inbox.md) | `STAFF` role + `COMMUNICATION_INBOX`; admins choose each school's handlers; parent writes to *Personal de la escuela*; handlers see and answer, anonymised for parents (no assignment yet; no category until S06) | .7–.9 .11 .15, BR .4–.6 .14 | In review |
| [COM-004-S03](../slices/COM-004-S03-assignment.md) | Take, assign and reassign, with history | .9 (filters) .10, BR .6 (unassign on removal) .7 .8 | In review |
| [COM-004-S04](../slices/COM-004-S04-resolve-reopen.md) | Resolve / reopen and parent-facing status | .8 (status) .9 (*Resueltas*) .12, BR .9 .10 | In review |
| [COM-004-S05](../slices/COM-004-S05-inbox-badges.md) | Inbox badges, *por responder*, home widget for handlers | .13, BR .10 | In review |
| [COM-004-S06](../slices/COM-004-S06-categories.md) | Categories: admin management, defaults, parent picks one, filter, auto-assign | .7 (category) .9 (filter) .12 (change) .16, BR .13 | In review |
| [COM-004-S07](../slices/COM-004-S07-teacher-preferences.md) | Teacher preferences: opt-out and *horario de atención* | .5 .6, BR .12 | In review |
| [COM-004-S08](../slices/COM-004-S08-invite-staff.md) | Admins invite office staff to a school's inbox (Q9) | .17, BR .15 | In review |
