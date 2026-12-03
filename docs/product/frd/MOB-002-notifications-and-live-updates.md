# MOB-002 — Mobile notifications and live updates

| | |
|---|---|
| **Status** | In build |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-02 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) · [MOB-001](MOB-001-mobile-app-foundation.md) · [MOB-003](MOB-003-family-mobile-experience.md) · [MOB-004](MOB-004-deep-links.md) · [COM-003](COM-003-channels-and-direct.md) (amended by this FRD, see BR .8) · [COM-004](COM-004-parent-initiated-messages.md) · `apps/dashboard-backend/src/app/notifications/` · `apps/dashboard-backend/src/app/push/` |

## 1. Problem & outcome
Today the web app only tells a family about something when the page is open: it polls, and COM-003 deliberately left push and real-time out. A guardian can miss a school emergency for hours, and also has no way to say "this can wait for the evening".

When this ships, the phone tells guardians about what matters, when it matters. Every notification has an **urgency**. Emergencies and important items arrive immediately. Routine items are collected into **one digest every day at 6 pm Panama time**. While the app is open, new messages and counts appear by themselves.

**Success metric (proposal):** the median time from a staff post marked *Importante* or *Emergencia* to the first read by a guardian drops from the web baseline to under 15 minutes, and fewer than 5 % of guardians turn off notifications at the system level in the first 8 weeks.

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent / guardian | Receive notifications by urgency, mute per school and type (not emergencies), see live updates | session; role `PARENT` | Linked children across organizations |
| School admin | Send posts with any urgency, including *Emergencia* | `COMMUNICATION_CHANNELS` | Own organization |
| Teacher | Send posts as *Importante* or *Rutina* | `COMMUNICATION_CHANNELS` | Own courses and groups |

No new `Perm.*` key. Teachers and students don't receive push in this release (MOB-001 BR .4).

## 3. Functional requirements

### Push
- **FR-MOB-002.1**: After the first sign-in, the app explains why it wants to send notifications and asks for the system permission. If the guardian refuses, everything else in the app still works, and Settings says how to turn notifications on later.
- **FR-MOB-002.2**: While signed in, the phone is registered to receive push notifications. Signing out removes the registration, and a refreshed push token replaces the old one.
- **FR-MOB-002.3**: Every notification has an urgency: **Emergencia**, **Importante** or **Rutina**.
- **FR-MOB-002.4**: *Emergencia* and *Importante* notifications are sent as soon as the event happens. *Emergencia* uses the highest priority the phone offers (time-sensitive on iOS).
- **FR-MOB-002.5**: *Rutina* notifications are not sent one by one. They are collected and sent as **one digest at 18:00 (America/Panama) every day**, covering all the guardian's schools. A day with nothing new sends nothing, and items the guardian has already read are left out.
- **FR-MOB-002.6**: Tapping a notification opens the app on the item it is about (a post, a conversation, a grade, a receipt), in the right school, using the rules of [MOB-004](MOB-004-deep-links.md). Tapping the digest opens the Mensajes tab showing the routine items.
- **FR-MOB-002.7**: A staff member publishing a channel post chooses its urgency: *Rutina*, *Importante* (default) or *Emergencia*. Only school admins can choose *Emergencia* (BR .2). Direct messages from staff are always *Importante*.
- **FR-MOB-002.8**: A guardian can mute notifications **per school and per type** (channel posts, direct messages, grades, finances) in Settings → Notificaciones. *Emergencia* can't be muted.

### Live updates
- **FR-MOB-002.9**: While the app is open and signed in, new channel posts, new messages and changes in unread counts appear without refreshing.
- **FR-MOB-002.10**: When the live connection is not available, the app keeps itself up to date by refreshing on a timer, and returns to live updates once the connection is back. The user sees no error for this.
- **FR-MOB-002.11**: The live connection closes when the app goes to the background and when the user signs out. When the app comes back to the foreground it catches up on everything it missed.

## 4. Business rules
- **BR-MOB-002.1**: **Who gets a notification** follows the audience rules that already exist: the guardians of the children in a channel's audience (COM-003), the parent in a direct conversation, and the guardians linked to a student for grades and finances. No one gets a notification about something they couldn't open in the app.
- **BR-MOB-002.2**: Only an `ORG_ADMIN` (or higher) can publish a post as *Emergencia*. Teachers who try get a validation error and the post isn't published.
- **BR-MOB-002.3**: **Default urgency by event (proposal):**

  | Event | Urgency |
  |---|---|
  | Channel post | Chosen by the author (default *Importante*) |
  | Direct message from staff, answer from the school inbox (COM-004) | *Importante* |
  | Post that requires a read confirmation, still unconfirmed after 24 h | *Importante* (same trigger as the existing email reminder) |
  | Published grade (existing notification) | *Rutina* |
  | Receipt issued, new charge, payment voided (FIN-001) | *Rutina* |
  | Charge due soon or overdue (FIN-001 reminders, when built) | *Importante* |

- **BR-MOB-002.4**: A push never contains message text. It names the school and the kind of item (for example *"Colegio X: nuevo mensaje de {nombre}"*), and the text is read inside the app (proposal, see open questions).
  - *As built (S01):* title = the school (the inbox's school, else the child's school, else the organization), body = *"Nuevo mensaje de {nombre}"*, or *"Nuevo mensaje de la escuela"* for a school-inbox answer (COM-004 BR .14 keeps the person hidden). The data carries `type`, `entityId`, `organizationId` and `urgency`, and `deepLink` once MOB-004-S01 adds the shared link builder.
- **BR-MOB-002.5**: The digest is built once a day for each guardian from the routine items not yet read and not already digested. It lists counts per school and type, never message text.
- **BR-MOB-002.6**: Live events carry only ids and counts, never content. The server sends a user only the events about things that user may see, and the app then reads the details through the normal endpoints, so every permission check stays in one place.
- **BR-MOB-002.7**: Each environment has its own push project and its own keys, and only that environment's backend holds them. A staging build can't send through production.
- **BR-MOB-002.8**: This FRD **amends COM-003**: channel posts gain an urgency, and its "out of scope: push and real-time" note no longer holds for mobile. COM-003's rules about audience, replies and read confirmations are unchanged.
- **BR-MOB-002.9**: A device whose push token the provider reports as invalid (app uninstalled) is removed.

## 5. Data
- New: `DeviceRegistration` (`id`, `userId`, `platform` `IOS | ANDROID`, `token`, `appVersion`, `environment`, `locale`, `lastSeenAt`), unique on `token`. *Built in S01* (migration `20261208120000_mob002_device_registrations`).
- New: `NotificationPreference` (`userId`, `organizationId`, `type`, `muted`), unique on `userId + organizationId + type`.
- Changed: `ChannelPost` gains `urgency` (`ROUTINE | IMPORTANT | EMERGENCY`, default `IMPORTANT`).
- Changed (proposal): the existing in-app `Notification` gains `organizationId`, `urgency`, `targetType`, `targetId`, `pushedAt` and `digestedAt`, so the same record drives the in-app list, the push and the digest.
- Tenancy: devices belong to a user, not to an organization. Preferences are per organization. Events are filtered to the organizations and items the user can see.
- Audit: sends are logged by notification id and result, with no message text.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `POST /api/v1/me/devices` *(new, S01)* | Register or refresh this phone | session | .2 |
| `DELETE /api/v1/me/devices/:token` *(new, S01)* | Remove this phone (only the caller's own) | session | .2 |
| `GET /api/v1/me/notification-preferences` *(new)* | Read my mute settings | session | .8 |
| `PUT /api/v1/me/notification-preferences` *(new)* | Change them (rejects muting *Emergencia*) | session | .8 |
| `POST /api/v1/communication/channels/:id/posts` | Existing; accepts `urgency` | `COMMUNICATION_CHANNELS` | .7 |
| `GET /api/v1/me/events` *(new)* | Live stream (server-sent events) for the signed-in user, with a heartbeat and resume by event id | session | .9 .10 .11 |
| `GET …?since=<cursor>` on the feed, inbox, channels, direct and notification lists *(new parameter)* | Return only what changed after a point | existing | .10 .11 |

Events / side effects:
- A push is sent to each registered device of every recipient, through FCM on Android and iOS. *As built:* FCM HTTP v1 called directly (OAuth token signed with the service-account key through `jsonwebtoken`, already a dependency), so `firebase-admin` isn't needed. The key comes from `FCM_SERVICE_ACCOUNT_JSON`; without it pushes are only logged.
- A scheduled job runs at 18:00 America/Panama and builds the digests (the repo already has `@nestjs/schedule`).
- Live events: `message.created`, `thread.updated`, `notification.created`, `unread.changed` and `charge.updated`, each with ids and counts only.

## 7. UX
- Permission prompt after first sign-in, with a short explanation.
- Settings → Notificaciones: a list per school with a toggle per type, and a note that emergencies can't be muted. A banner if the system permission is off.
- Post composer (web, for staff): an urgency selector next to the confirmation toggle.
- Digest text, for example: *"Resumen del día · 3 novedades en 2 colegios"*.
- States: permission denied, offline, empty settings, connection lost (silent fallback).

## 8. Non-functional
- **Latency (proposal):** *Emergencia* and *Importante* pushes reach the provider within 10 seconds of the event. A live update shows within 5 seconds while connected. In fallback mode, the app is current within 60 seconds.
- **Privacy:** minors' data never travels in a push or in the live stream, and logs carry ids only.
- **Battery and data:** the live connection is open only in the foreground.
- **Reliability:** a failure to send a push never blocks the action that caused it (publishing a post, sending a message).
- **Hosting:** one backend container today, so the live stream uses an in-memory event bus. Past one instance it needs a shared bus (Postgres `LISTEN/NOTIFY` or Redis).

## 9. Out of scope
- Push for teachers, students and office staff.
- Quiet hours, a user-chosen digest time, per-device settings, email or SMS digests, WhatsApp.
- Badge counts on the app icon, rich notifications with images or action buttons.
- Real-time for the web app (it can adopt the same stream later).
- Typing indicators and presence.

## 10. Open questions
- [x] Real-time transport: server-sent events from NestJS. **Decided (2026-12-01).**
- [x] Digest at a fixed 6 pm, Panama time, not configurable. **Decided (2026-12-01).**
- [ ] Is adding `urgency` to channel posts approved? The old tiered-messaging idea (emergency, important, routine) isn't in COM-003 today.
- [ ] Who may send *Emergencia*: only `ORG_ADMIN` as proposed, or also homeroom teachers?
- [ ] Should a push show a preview of the message? The proposal is no, because it's visible on a locked screen and the recipients' children are minors.
- [ ] Does the digest go out on weekends and school holidays?
- [ ] Event → urgency mapping in BR .3: confirm the table.
- [ ] Badge count on the app icon: wanted?
- [ ] Where does the old `Notification` model's join-request traffic fit (staff-only types)? Does it stay web-only?
- [x] *Found in S01, decided by building it (2026-12-02): `@capacitor-firebase/messaging`.* The plan lists `@capacitor/push-notifications`, but on iOS that plugin returns an APNs token, not an FCM token. One FCM sending path for both platforms needs `@capacitor-firebase/messaging` (Firebase SDK in the app, `google-services.json` / `GoogleService-Info.plist` per environment). Proposed: use `@capacitor-firebase/messaging`.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-002-S01](../slices/MOB-002-S01-push-direct-message.md) | A guardian gets a push for a new direct message and opens it (device registration, FCM, permission prompt) | .1 .2 .4 .6 | In progress (server done; app logic done; native plugin paused until Firebase is set up) |
| MOB-002-S02 | Urgency on channel posts, with immediate pushes for *Importante* and *Emergencia* (amends COM-003) | .3 .4 .7 | Proposed |
| MOB-002-S03 | Daily digest at 6 pm | .5 | Proposed |
| MOB-002-S04 | Notification settings per school and type | .8 | Proposed |
| MOB-002-S05 | Live updates while the app is open (`since` cursor, stream, fallback) | .9 .10 .11 | Proposed |
