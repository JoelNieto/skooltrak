# MOB-003-S02 — Mensajes: one list, read channels, confirm reading

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.4, .5 (reading and confirming; replies are S03), .7 · FR-MOB-003.6 reading part (replying is S03) · BR-MOB-003.1, .2, .5, .6 |
| **Status** | In review |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a guardian I open Mensajes and see every channel and conversation from all my schools in one list, newest first, each with its school and unread count. I open a channel, it's marked read, and I confirm the posts that ask me to."

## Acceptance criteria
```gherkin
@FR-MOB-003.4
Given a teacher opened "Avisos móvil E2E" for 7°A families with a post that asks for confirmation
When Paula signs in
Then the Mensajes tab shows an unread total
And Mensajes lists the channel ("Colegio E2E · Canal", a preview, "1 sin leer") and her conversation with Tomás Docente ("Sobre Ana E2E", "Colegio E2E · Directo")
And "Directos" shows only conversations, "Canales" only channels, and with several schools a school filter appears

@FR-MOB-003.5 @FR-MOB-003.7
When she opens the channel
Then its posts are marked read on the server and the tab count refreshes
When she presses "Confirmar lectura"
Then the post shows "Lectura confirmada" and the server has it read and confirmed
And back in Mensajes the channel has no unread count

@BR-MOB-003.5
Given confirming fails
Then she sees "No se pudo confirmar. Intenta de nuevo." and can retry; nothing is queued

@FR-MOB-003.6
When she opens the conversation
Then she reads its messages, with "Leído" on hers once the teacher read them

@BR-MOB-003.1
Given another family's guardian
When they ask for the channel
Then it is refused and it isn't in their list
```

## Layers touched
- [x] Prisma: none.
- [x] Nest: `ChannelSummary` and `DirectConversationSummary` (libs/shared, built in `channels.service.ts` / `direct.service.ts`) gain `organizationId`, so each item of a cross-organization list names its own (BR-MOB-003.2). Additive; the web ignores it. No new endpoint: the app uses `GET channels`, `GET direct`, `GET channels/:id`, `POST channels/:id/read`, `POST channels/:id/posts/:postId/confirm`, `GET direct/:id` and `GET unread`, which already scope to the caller.
- [x] apps/mobile:
  - `core/unread.ts`: the tab's total (channels + direct), refreshed on opening the app, Mensajes or a thread, and cleared on sign-out.
  - `messages/message-rows.ts`: rows and their school. The item's own school; else the child's (direct about a child); else the organization's only school; else the organization.
  - `messages/messages.ts` (list, filters Todos/Canales/Directos and by school when there are several), `messages/channel-view.ts` (posts, mark read on open, confirm with failure and retry), `messages/direct-view.ts` (read-only thread with *Leído*, reusing `libs/ui` message bubbles).
  - The family shell gets the **Mensajes** tab with its unread badge, and the router binds route params to inputs.
  - Inicio's teacher messages (and any alert pointing to a channel or conversation) now open in the app instead of the web.
  - This is also the screen a direct-message push will open (MOB-002-S01 app side).
- [x] Tests:
  - Vitest: `message-rows.spec.ts` (school resolution order, mapping, sort, inbox labels), `channel-view.spec.ts` (read on open + count refresh, posts still shown if the read mark fails, confirm, failed confirm + retry).
  - Playwright `mobile/messages.after.spec.ts` (`mobile-after`, since it adds a channel): list with school and unread, tab badge, filters, open → read + confirm saved on the server, conversation opens, another family refused.
  - Web: `communication/` and `home/parent*` e2e still pass (16); the two web unit specs with channel fixtures were updated for the new field.

## Out of scope for this slice
- Replying in channels and conversations (S03).
- Pull to refresh, live updates (MOB-002-S05), offline (S06).

## Done checklist
- [x] Acceptance criteria pass (unit + e2e). The school filter is unit-tested through the rows; no seeded guardian has messages in two schools.
- [x] Cross-family access refused (test)
- [x] FRD slice table + `capabilities.md` updated
