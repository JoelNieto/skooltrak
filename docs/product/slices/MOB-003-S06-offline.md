# MOB-003-S06 — Offline reading

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.11 · BR-MOB-003.4, .5 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S06-offline` |
| **Estimate** | 2 days |
| **Design** | None in [Skooltrak Mobile — Parent App](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP); the banner sits under the top bar, in the app's own tokens. |

## User-visible outcome
"As a guardian with no signal, I can still open the app and read what I last loaded: Inicio, Cursos and a course, Horario, Mensajes and my recent conversations, and Notificaciones. A banner tells me I'm offline and how old what I see is, and anything that needs the network says why it is off."

## Decisions (2026-12-03)
- **What is kept:** the last answer of each screen's reads, i.e. Inicio, Cursos and a course's detail, Horario, the Mensajes lists, a conversation or channel, and Notificaciones. The schools list is also kept, so the app can open.
- **How much:** the newest 50 messages or posts of each conversation or channel.
- **How long:** whatever was loaded in the last 30 days; older entries are dropped when the app starts.
- **Sign-out:** everything goes.
- Nothing else is kept. Payment data never is (BR .4).

## Acceptance criteria
```gherkin
@FR-MOB-003.11
Given Paula opened Mensajes, her conversation with Tomás about Ana, and Ana's Horario
When the connection drops
Then a banner says "Sin conexión · actualizado hace …"
And Mensajes, the conversation and Horario show what she loaded
And the message box is read-only, "Enviar" is off and "Sin conexión: podrás hacerlo cuando vuelvas a tener señal." shows
When the connection is back
Then the banner goes and the screens load fresh answers

@FR-MOB-003.11 @BR-MOB-003.5
Given Paula is offline
Then "Confirmar lectura", "Marcar todas como leídas" and sending a new message are off, and say why
And opening a notification shows what was kept and leaves it unread
And nothing is queued to send later

@FR-MOB-003.11
Given Paula's session is stored and she opens the app with no connection
Then it opens signed in as her, with what she loaded
Given the phone's stored session is not the one she last signed in with
Then the app says it can't reach the server, as before

@BR-MOB-003.4
Given another guardian signs in on the same phone
Then they see nothing Paula's app kept
When Paula signs out, even offline
Then everything the app kept for reading offline is gone
```

## Layers touched
- [x] apps/mobile:
  - `core/offline-cache.ts` (`OfflineCache`): the phone's copy in the web view's storage, one entry per request (path and sorted query). Entries are kept per user and per open school's organization (the schools list per user only), dropped after 30 days, and cleared on sign-out. It makes room by dropping the oldest entries when storage is full. It also keeps the last signed-in user, tied to the stored session token by a short fingerprint (never the token).
  - `core/offline.interceptor.ts`: saves the allowed `GET`s (Inicio, Cursos and a course, Horario, the Mensajes lists, unread counts, a conversation or channel trimmed to the newest 50, Notificaciones, the schools list). When a request gets no answer at all (status 0), it serves the kept copy if there is one. Writes are never kept or queued.
  - `core/connectivity.ts` (`Connectivity`): offline from the web view's `online`/`offline` events and from failed requests; online again on any answer. It needs no native plugin, so it ships as a live update (MOB-001-S03).
  - `Session`: without a connection on start, opens with the user last signed in with the stored token. A 401 or 403 still signs out.
  - `MySchools`: a school chosen offline applies on the phone and is sent to the server once back online.
  - The banner on the family app's top bar: *"Sin conexión · actualizado hace 5 min"*, with the age of the oldest copy shown.
  - Offline, these are off and explain why: the message box (conversations and channel replies), *Enviar* in *Nuevo mensaje*, *Confirmar lectura*, and *Marcar todas como leídas*. Opening a notification doesn't mark it read.
- [x] Shared: `agoText` ("hace un momento", "hace 5 min", "hace 3 h", "hace 2 días").
- [x] libs/ui: the `wifi-off` icon.
- [x] Tests:
  - Vitest: `offline-cache.spec.ts` (5), `offline.interceptor.spec.ts` (5), `session.spec.ts` (offline start, another session's user, cleared on sign-out), `direct-view.spec.ts` (the read-only box), and `agoText` in shared.
  - Playwright `mobile/offline.spec.ts`, tagged `@FR-MOB-003.11`: online, then `context.setOffline(true)`. Opening the app without a connection is covered by the unit tests, because a browser can't load the app's own files offline (the phone can, since they are bundled).

## Out of scope for this slice
- Loading screens never opened before (they show their usual error and *Reintentar*).
- Catching up with `?since=` (MOB-002): screens reload whole when back online.
- Keeping attachments, images or receipts.
- Encrypting the copy at rest. It sits in the app's private web storage, which other apps can't read, and is cleared on sign-out.

## Done checklist
- [x] Acceptance criteria pass (Vitest and Playwright)
- [x] Kept per user and organization, cleared on sign-out, no payment data (BR .4)
- [x] No new native plugin: ships as a live update
- [x] FRD slice table + `capabilities.md` updated
