# MOB-003-S03 — Reply and write: channels, conversations, a teacher or the school

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.5 (replies), .6 (replies), .14 · BR-MOB-003.1, .5, .6, .9 · COM-003 FR .10, .13 and COM-004 FR .1, .2, .6, .7 as the guardian sees them |
| **Status** | Merged (one combined e2e rerun pending) |
| **Branch** | `feat/MOB-003-S03-responder` |
| **Estimate** | 2–3 days |
| **Design** | [Skooltrak Mobile — Parent App](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP): *Conversation* (composer bar) and *Messages* (*Escribir*) |

> **Superseded by [COM-006-S06](COM-006-S06-phone-sheet-message.md):** the full-screen composer (`/messages/new`, `new-message.ts`) described below is retired; the first message is written in the sheet and the old address redirects to Mensajes. What follows is the history of this slice.

## User-visible outcome
"As a guardian I answer my child's teacher from the conversation, reply under a channel post when the channel allows it, and from Mensajes I press *Escribir*, pick my child and write to one of their teachers or to the school's office, as I can on the web."

## Acceptance criteria
```gherkin
@FR-MOB-003.6
Given Paula has a conversation with Tomás Docente about Ana
When she opens it, writes "Gracias, lo revisamos hoy." and presses "Enviar"
Then the message appears as hers and Tomás sees it in his conversation

@FR-MOB-003.5
Given a teacher opened a 7°A families channel that lets parents reply, with a post
When Paula opens the channel, presses "Responder" under the post, writes and sends
Then her reply shows under the post, and the teacher sees it in Paula's thread
Given a channel where parents can't reply
Then no "Responder" is offered

@FR-MOB-003.14
When Paula presses "Escribir" in Mensajes
Then she chooses Ana or Beto, and sees Ana's teachers with the courses they teach her
When she picks Tomás Docente, writes and sends
Then the conversation with Tomás about Ana opens with her message last
When instead she picks "Personal de la escuela", a category, the subject "Constancia de estudios" and a message
Then a new conversation opens, titled "Constancia de estudios", marked "Recibido"

@BR-MOB-003.9
Given sending fails
Then "No se pudo enviar. Intenta de nuevo." shows and the text stays in the box
Given the conversation is closed
Then there is no box, and "Esta conversación está cerrada" says why
```

## Layers touched
- [x] Prisma: none.
- [x] Nest: none. The app uses the endpoints the web uses: `POST communication/direct/:id/messages`, `GET|POST communication/channels/:id/posts/:postId/replies`, `GET|POST communication/direct/teachers`, `GET communication/direct/schools`, `POST communication/direct/inbox`. Their rules (linked child, teachers who accept parent messages, a school with a handler, open conversations, channels where parents may reply) stay on the server.
- [x] apps/mobile:
  - `messages/composer.ts`: the bottom message box (grows to four lines, *Enviar* busy while sending, keeps the text until the send succeeds).
  - `messages/direct-view.ts`: the composer for open conversations, the teacher's *horario de atención*, the closed notice; failure and retry.
  - `messages/channel-view.ts`: *Responder* / *N respuestas* under a post opens its replies (the guardian's own thread in a private channel) with the composer.
  - `messages/new-message.ts` (route `messages/new`): child, then a teacher or *Personal de la escuela*, then the message (category and subject for the school). *Escribir* on Mensajes opens it.
- [ ] Tests (Vitest done, 21 in `messages/`; Playwright written, its 4 tests pass, the full mobile-after run is pending): Vitest for the composer flows (send, failure keeps the text, closed conversation, replies, new message to a teacher and to the school); Playwright `mobile/compose.after.spec.ts` (`mobile-after`, it writes) tagged `@FR-MOB-003.5`, `@FR-MOB-003.6`, `@FR-MOB-003.14`.

## Out of scope for this slice
- Attachments and translation (in the design; not on the web either, MOB-003 §9).
- Reporting a conversation (COM-003 FR .20) from the app.
- Live updates while a thread is open (MOB-002-S05): the thread refreshes on opening and after sending.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Another family's conversation and channel stay refused (S02 test still passes)
- [x] FRD slice table + `capabilities.md` updated
