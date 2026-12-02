# MOB-002-S01 — Push for a new direct message

| | |
|---|---|
| **FRD** | [MOB-002](../frd/MOB-002-notifications-and-live-updates.md) |
| **Implements** | FR-MOB-002.2, .4 (direct messages) · BR-MOB-002.3 (direct row), .4, .7, .9 · *pending:* FR .1 (permission prompt), FR .2 on the phone, FR .6 (tap opens the conversation) |
| **Status** | In progress: server side done and tested; the conversation screen exists (`/messages/direct/:id`, MOB-003-S02); the push now carries `deepLink` (MOB-004-S01); the app side (permission prompt, registration, tap) is next |
| **Branch** | `claude/serene-meitner-pp4x4d` |
| **Estimate** | 3 days (about 1.5 done) |

## User-visible outcome
"As a guardian, when a teacher or the school writes to me, my phone shows *Colegio E2E · Nuevo mensaje de Tomás Docente*, and tapping it opens that conversation in the app."

## Acceptance criteria
```gherkin
@FR-MOB-002.2
Given I am signed in on my phone
When the app registers it (POST /api/v1/me/devices)
Then the phone is stored for my account; registering the same token from another account moves it
And without a session the request is 401, and nobody else can remove my phone

@FR-MOB-002.4 @BR-MOB-002.4
Given my phone is registered
When a teacher writes to me in a direct conversation, or the school answers in its inbox
Then my phone gets one Importante push (high priority) titled with the school
And its body is "Nuevo mensaje de {nombre}" ("de la escuela" for the inbox), never the message text
And when I write, nobody gets a push

@BR-MOB-002.9
Given Firebase reports my token as unregistered
Then the registration is deleted

@FR-MOB-002.2
When I sign out
Then the phone is removed and no more pushes reach it

# Pending (app side)
@FR-MOB-002.1
Given I signed in for the first time
Then the app explains why it wants notifications before asking for the system permission

@FR-MOB-002.6
When I tap the push
Then the app opens the conversation, in its school
```

## Layers touched
- [x] Prisma migration `20261208120000_mob002_device_registrations`: `DeviceRegistration` and `DevicePlatform`.
- [x] Nest `apps/dashboard-backend/src/app/push/` (global `PushModule`):
  - `devices.controller.ts`: `POST /v1/me/devices` and `DELETE /v1/me/devices/:token`, session only, the caller's own devices.
  - `push.service.ts`: register/unregister, `directMessageSent()` (fire and forget), `sendToUser()` (PARENT only, dead tokens removed, logs ids only).
  - `fcm-push.sender.ts`: FCM HTTP v1 with the service-account key (`FCM_SERVICE_ACCOUNT_JSON`); urgency → Android priority, APNs priority and interruption level.
  - `other-push.senders.ts`: a log-only sender (no key) and a file sender (e2e).
  - Hooked into `DirectService.send` and `InboxService.send`.
- [x] Deploy: `FCM_SERVICE_ACCOUNT_JSON` documented in `deploy/.env.example` and `.env.example`. Capacitor origins added to `CORS_ORIGINS` / `TRUSTED_ORIGINS` in `deploy/compose.yml` (MOB-001 prerequisite).
- [x] OpenAPI regenerated (`bun run openapi`): `RegisterDeviceInput` and the `devices` operations in the dashboard client.
- [ ] apps/mobile: `@capacitor-firebase/messaging` (see the open question in MOB-002 §10), the explanation screen and permission request, register on sign-in and token refresh, unregister in `Session.#forgetLocally`, tap → MOB-004 route.
- [x] Tests:
  - Jest: `push.service.spec.ts` (register/move, own-only removal, 401, Importante push without text, inbox anonymity, no push when the parent writes or for non-parents, dead tokens removed, never throws). `fcm-push.sender.spec.ts` (OAuth token cached, one request per device, invalid vs failed, priorities per urgency, key parsing).
  - Playwright `mobile/push-direct.after.spec.ts` (project `mobile-after`, runs after the specs that count Paula's messages): 401 without a session, registration, another user can't remove it, teacher's message → one Importante push without the text, parent's reply → none, removal on sign-out.

## Out of scope for this slice
- Channel-post urgency and pushes (S02), digest (S03), mute settings (S04), live updates (S05).

## Done checklist
- [ ] Acceptance criteria pass (server: yes; app: pending)
- [x] Wrong-user access refused (test): 401 without a session; another user's DELETE removes nothing
- [x] FRD slice table + `capabilities.md` updated
