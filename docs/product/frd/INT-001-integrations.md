# INT-001 — Integrations (SSO, roster sync, WhatsApp, calendar, API & webhooks)

| | |
|---|---|
| **Status** | Draft |
| **Context** | INT — Integrations (new context, see [capabilities](../capabilities.md)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-25 |
| **Related** | Better Auth in `libs/auth` (SSO providers) · `push` module (`fcm-push.sender.ts`, `other-push.senders.ts`: today's channel senders) · `notifications` module · `imports` module (rosters come in through imports today) · [COM-003](COM-003-channels-and-direct.md) / [COM-005](COM-005-channels-redesign.md) (posts, read confirmation) · [MOB-002](MOB-002-notifications-and-live-updates.md) (urgency tiers, digest, push) · [FIN-001](FIN-001-financing-module.md) (reminders FR .21; payment providers BR .12) · ENR-001 Admissions & enrollment (OTP channels, consents, `SignatureProvider`; not in the repo yet) · ANA-001 Analytics (delivery metrics; not in the repo yet) |

## 1. Problem & outcome
Larger private schools in Panama already run Google Workspace or Microsoft 365, and some an LMS (Google Classroom, Brightspace, Moodle). To them Skooltrak is one more login and one more roster to keep by hand, which is the main objection in sales. Meanwhile families live in WhatsApp: important posts and payment reminders that only arrive as push or email are missed by the families who don't install the app.

When this ships:
- Staff and students sign in with their **school Google or Microsoft account**; guardians can too.
- Skooltrak is the **source of truth for rosters** and pushes class groups and courses to **Google Classroom** and exports **OneRoster** files for Microsoft School Data Sync and other LMSs.
- Urgent and important posts, digests, payment reminders and OTPs reach families over **WhatsApp** when they've opted in, with Skooltrak keeping the record and the reply thread.
- Families and teachers subscribe to a **calendar feed**.
- Schools with their own systems (accounting, ERP, BI) use a **REST API with keys** and **webhooks**.
- An **Integraciones** page shows every connection, its health and its log.

**Success metric (proposal):** within one term of turning on WhatsApp, ≥ 90 % of families in pilot schools are reached (read in app, push opened or WhatsApp delivered) for *Importante* posts within 24 h; and 100 % of pilot schools on Google/Microsoft use SSO for staff.

## 2. Personas & access

| Persona | Can | Permission | Scope |
|---|---|---|---|
| Org admin | Connect/disconnect integrations, map domains, run syncs, manage API keys and webhooks, see logs | **new** `Perm.MANAGE_INTEGRATIONS` | Organization |
| School admin | See integration status for their school; run a roster sync for the school | `Perm.MANAGE_INTEGRATIONS` (granted on a school-admin role) | School |
| Teacher | Sign in with SSO; see their Classroom link per course; subscribe to calendar | — | Self |
| Student | Sign in with SSO (domain accounts); calendar | — | Self |
| Guardian | Sign in with Google/Microsoft (personal); opt in/out of WhatsApp; subscribe to calendar | — | Self |
| External system | Call the API / receive webhooks | API key scopes | Organization |

New permission: **`Perm.MANAGE_INTEGRATIONS`** — "Manage integrations, API keys and webhooks". Seeded for `ORG_ADMIN` (via `ALL_PERMISSIONS`) and `SYSADMIN`. Adding it to `prisma/scripts/seed-roles-permissions.ts` is part of INT-001-S01.

## 3. Functional requirements

### Single sign-on
- **FR-INT-001.1** — An org admin connects **Google Workspace** and/or **Microsoft Entra ID** (OIDC) and declares the organization's **domains** (e.g. `@colegio.edu.pa`) for staff and for students.
- **FR-INT-001.2** — Users whose email matches a declared domain see *Continuar con Google / Microsoft* and are linked to their existing Skooltrak user by verified email. Unknown domain users are **not** auto-created (BR .1).
- **FR-INT-001.3** — An org admin can **require SSO** for staff and/or students; password login is then disabled for those users (except a break-glass org admin).
- **FR-INT-001.4** — Guardians can link a personal Google or Microsoft account to their Skooltrak login from *Mi cuenta* and use it on web and mobile (MOB-001).

### Roster sync
- **FR-INT-001.5** — An org admin connects **Google Classroom** (domain-wide delegation or admin consent) and maps each Skooltrak **course × class group** to a Classroom course: *create new* (default name `{curso} — {grupo} {año}`) or *link existing*.
- **FR-INT-001.6** — A sync **pushes** teachers and active students of each mapped course to Classroom (add/remove), daily and on demand. Guardians are invited as Classroom guardians only if the school turns it on.
- **FR-INT-001.7** — Each mapped course shows a *Abrir en Classroom* link for teachers and students in Skooltrak.
- **FR-INT-001.8** — An org admin downloads a **OneRoster 1.2 CSV** package (orgs, academicSessions, courses, classes, users, enrollments; demographics off by default) for Microsoft School Data Sync, Brightspace, Moodle or others; optionally on a scheduled SFTP/HTTPS drop (later).
- **FR-INT-001.9** — Every sync run records counts (created, updated, removed, skipped), errors per row with a readable reason, and can be retried.

### WhatsApp & SMS delivery
- **FR-INT-001.10** — An org admin connects a **WhatsApp Business** number (Meta Cloud API, through a BSP or direct), and registers the **message templates** Skooltrak needs (Spanish, with variables): *Aviso urgente*, *Aviso importante*, *Resumen diario*, *Recordatorio de pago*, *Código de verificación*, *Estado de solicitud*, *Nuevo mensaje de la escuela*. The page shows each template's approval status.
- **FR-INT-001.11** — A guardian **opts in** to WhatsApp per school (on enrollment consent, or from *Mi cuenta → Notificaciones*), with a verified phone number. They can opt out from the app or by replying *STOP/BAJA*.
- **FR-INT-001.12** — **Routing:** for each notification the delivery service chooses channels by urgency (MOB-002) and preferences: *Emergencia* → push + WhatsApp + SMS fallback; *Importante* → push, then WhatsApp if not read in the app after N minutes (default 60); *Rutina* → digest only (push/email; WhatsApp digest if opted in); payment reminders → email + WhatsApp. Schools can tune N and disable channels.
- **FR-INT-001.13** — WhatsApp messages carry a short summary and a **deep link** (MOB-004) to the full post/conversation; attachments and photos of minors are never sent (BR .6).
- **FR-INT-001.14** — A guardian's **reply** on WhatsApp within the conversation window is posted into the matching Skooltrak direct conversation (COM-004) when one exists for that thread; otherwise they get an automatic answer with a link to write in the app.
- **FR-INT-001.15** — Delivery statuses (sent, delivered, read, failed) are stored per recipient and feed read receipts and analytics reach metrics.
- **FR-INT-001.16** — An **SMS provider** is configurable for emergency fallback and OTP when WhatsApp isn't available.

### Calendar
- **FR-INT-001.17** — Each guardian, teacher and student has a private **ICS feed URL** (per school) with school events, class schedule (optional), assignment due dates and fee due dates (guardians). They can regenerate the URL to revoke it.

### Public API & webhooks
- **FR-INT-001.18** — An org admin creates **API keys** with scopes (`students:read`, `guardians:read`, `rosters:read`, `finance:read`, `finance:write-payments`, `admissions:read`), an optional school restriction and expiry. The secret is shown once.
- **FR-INT-001.19** — A versioned REST API (`/api/public/v1`) exposes read endpoints for schools, study plans, class groups, courses, students, guardians, enrollments, charges, payments, applications; and **register offline payment** (FIN FR .14) for reconciliation from bank or accounting systems.
- **FR-INT-001.20** — An org admin registers **webhook endpoints** and chooses events: `student.enrolled`, `student.withdrawn`, `guardian.linked`, `charge.created`, `payment.completed`, `payment.voided`, `application.submitted`, `application.decided`, `envelope.completed`. Deliveries are signed (HMAC), retried with backoff for 24 h, and visible in a log with *Reenviar*.

### Admin page
- **FR-INT-001.21** — *Configuración → Integraciones* lists each integration as a card: status (*Conectado / Requiere atención / Desconectado*), last sync, errors, *Configurar*, *Desconectar*. Disconnecting stops syncs and revokes stored tokens.
- **FR-INT-001.22** — An **integration log** lists sync runs, webhook deliveries, WhatsApp sends and API calls (aggregated) with filters, kept 90 days.

### Provider framework
- **FR-INT-001.23** — Integrations implement shared interfaces so providers can be added without touching modules: `IdentityProvider`, `RosterTarget`, `MessageChannel` (push, email, WhatsApp, SMS; today's `push` senders become `MessageChannel` implementations), `PaymentProvider` (FIN), `SignatureProvider` (ENR). Credentials live in an encrypted `IntegrationConnection`.

## 4. Business rules
- **BR-INT-001.1** — **No auto-provisioning.** SSO links to existing users only; rosters are created in Skooltrak (imports, enrollment). An unknown SSO user is refused with `403` and the page shows *"Tu cuenta no está registrada en esta escuela"*.
- **BR-INT-001.2** — **Skooltrak is the source of truth.** Roster sync is **one-way** (Skooltrak → Classroom/OneRoster). Changes made in Classroom to rosters are overwritten on the next sync; Classroom content (coursework, grades) is never read in v1.
- **BR-INT-001.3** — **Removal safety.** A sync never deletes Classroom courses; it archives them only when the Skooltrak course/year closes, and only if the admin enabled it. A run that would remove more than 20 % of a course's members stops for that course with *"Requiere confirmación"* until an admin confirms.
- **BR-INT-001.4** — **WhatsApp consent.** WhatsApp is used only for guardians with an active opt-in per school; a send without one is skipped and logged as `NO_CONSENT`. Business-initiated messages use approved templates only; free text only inside the 24-hour service window. Opt-out is honored at once and logged.
- **BR-INT-001.5** — **Cross-border data.** Turning on WhatsApp, Google or Microsoft shows the admin the data shared and where it is processed; the school's privacy notice must include it (consent type *Transferencia a terceros*, Ley 81 de 2019). Connecting without confirming is refused with `400`.
- **BR-INT-001.6** — **Minimal content off-platform.** WhatsApp/SMS/email never carry grades, health data, attachments, photos, or finance amounts beyond the total due; they carry a summary and a deep link. Emergency text is written by the school and sent as is.
- **BR-INT-001.7** — **Cost control.** Paid channels (WhatsApp conversations, SMS) count against a per-school monthly cap set by the org admin; at 80 % the admin is warned; at 100 % only *Emergencia* continues and other sends are skipped and logged as `CAP_REACHED`.
- **BR-INT-001.8** — **API tenancy.** Keys are scoped to one organization; every request is filtered by it; a key used for another organization's data gets `404`. `finance:write-payments` keys can only register payments (same validations as FIN BR .14). Rate limit 600 requests/min per key → `429`.
- **BR-INT-001.9** — **Secrets.** OAuth tokens, API secrets, webhook secrets and WhatsApp tokens are encrypted at rest (KMS), never returned by the API after creation, and rotated on disconnect.
- **BR-INT-001.10** — **Idempotency.** Webhook deliveries include an event id; inbound WhatsApp messages are deduplicated by provider message id.

## 5. Data
- `IntegrationConnection { id, organizationId, schoolId?, kind (GOOGLE_SSO|MICROSOFT_SSO|GOOGLE_CLASSROOM|ONEROSTER|WHATSAPP|SMS|PAYMENT|SIGNATURE), status, config Json, secretRef, connectedById, connectedAt, lastSyncAt, lastError }`.
- `OrgDomain { organizationId, domain, audience (STAFF|STUDENT), verified }`.
- `UserIdentity { userId, provider, subject, email }` (Better Auth accounts table).
- `RosterMapping { connectionId, courseId, classGroupId, year, externalId, externalUrl }`, `SyncRun { connectionId, startedAt, finishedAt, status, counts Json }`, `SyncError { runId, entity, entityId, message }`.
- `ChannelPreference { userId, schoolId, channel, optedIn, phoneVerifiedAt, updatedAt }`, `MessageTemplate { connectionId, key, language, providerName, status }`.
- `Delivery { id, notificationId, recipientUserId, channel, providerMessageId, status, statusAt, costUnits }`.
- `CalendarFeedToken { userId, schoolId, token, createdAt, revokedAt }`.
- `ApiKey { id, organizationId, schoolId?, name, prefix, hash, scopes[], expiresAt, lastUsedAt, revokedAt }`.
- `WebhookEndpoint { organizationId, url, secretRef, events[], active }`, `WebhookDelivery { endpointId, eventId, eventType, attempt, status, responseCode, nextAttemptAt }`.
- `OutboxEvent { id, organizationId, type, payload, createdAt }` — domain events written in the same transaction as the change; a worker fans out to webhooks and channels.
- Tenancy: every read/write is filtered by `organizationId` (and `schoolId` where the connection is school-scoped).
- Audit: connect/disconnect, domain changes, key creation/revocation and webhook changes are logged with actor and time.

## 6. API surface

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/integrations` · `POST /integrations/:kind/connect` · `DELETE /integrations/:id` | List / connect (OAuth start) / disconnect | `Perm.MANAGE_INTEGRATIONS` | .1 .5 .10 .21 |
| `GET/POST /api/v1/integrations/domains` | Org domains | `Perm.MANAGE_INTEGRATIONS` | .1 .3 |
| `GET/PUT /api/v1/integrations/:id/classroom-mappings` · `POST /integrations/:id/sync` · `GET /integrations/:id/runs` | Classroom mapping and sync | `Perm.MANAGE_INTEGRATIONS` | .5 .6 .9 |
| `GET /api/v1/integrations/oneroster/export.zip?schoolId&year` | OneRoster CSV | `Perm.MANAGE_INTEGRATIONS` | .8 |
| `GET /api/v1/integrations/whatsapp/templates` · `POST /templates/sync` | Template status | `Perm.MANAGE_INTEGRATIONS` | .10 |
| `POST /api/v1/webhooks/whatsapp` | Inbound messages + statuses (verified signature) | provider | .14 .15 |
| `GET/PATCH /api/v1/me/channels` · `POST /me/channels/whatsapp/verify` | Guardian preferences and phone verification | self | .11 |
| `GET /api/v1/me/calendar-feeds` · `POST /me/calendar-feeds/rotate` · `GET /ics/:token.ics` | Calendar | self / token | .17 |
| `GET/POST/DELETE /api/v1/integrations/api-keys` · `GET/POST/PATCH /integrations/webhooks` · `POST /webhooks/:id/deliveries/:deliveryId/resend` | API keys and webhooks | `Perm.MANAGE_INTEGRATIONS` | .18 .20 |
| `/api/public/v1/*` | Public API | API key scopes | .19 |

Events / side effects: outbox worker fans out domain events to webhooks and message channels; daily roster sync cron; WhatsApp status callbacks update `Delivery`; cost-cap warnings notify the org admin.

## 7. UX
- Entry points: *Configuración → Integraciones* (admin); *Mi cuenta → Notificaciones* (guardian channel preferences); sign-in screen (SSO buttons); course page (*Abrir en Classroom*).
- *Integraciones* page: cards grouped *Acceso (SSO)*, *Aulas (Classroom / OneRoster)*, *Mensajería (WhatsApp / SMS)*, *Calendario*, *Desarrolladores (API / Webhooks)*. Each card has a setup wizard with plain-language steps and a *Probar conexión* button.
- Classroom mapping table: course · group · teacher · Classroom course (select/create) · last sync · status chip.
- Guardian *Notificaciones*: per school, toggles per channel with a short explanation of costs/consent; WhatsApp phone verification by code.
- Sign-in screen shows SSO buttons only when the email domain matches (email-first flow), plus guardian social buttons.
- States: empty (no integrations connected) · loading · error with an actionable message (*"3 estudiantes sin correo institucional — no se agregaron a Classroom"*, with a link to fix) · no permission (nav hidden, 403 page) · success.
- Design-system components: `libs/ui` cards, tables, badges, switches, dialogs only.

## 8. Non-functional
- Outbox pattern for every outbound event; workers are idempotent and horizontally scalable.
- WhatsApp emergency fan-out: 2 000 recipients in < 2 min within provider rate limits.
- Sync of 3 000 students to Classroom completes in < 15 min; partial failures don't block the rest.
- Public API documented with OpenAPI, versioned; breaking changes only in a new version.
- All third-party calls have timeouts, retries with jitter and circuit breakers; health shown on the admin page.
- UI in Spanish; privacy of minors' data per BR .6 and Ley 81.

## 9. Out of scope
- Reading grades/coursework from Classroom, Brightspace, Moodle (two-way LMS sync); LTI launch.
- SAML SSO, SCIM provisioning, Clever/ClassLink.
- Accounting connectors (QuickBooks, local ERPs) beyond API/webhooks and CSV; DGI electronic invoicing.
- Real payment processors (tracked in FIN as future providers; framework only here).
- MEDUCA/SIACE data exchange.
- Two-way calendar sync (feed is read-only).

## 10. Open questions
- [ ] **Q1** — WhatsApp: go through a BSP (Twilio, 360dialog, Gupshup) or Meta Cloud API directly? Who pays conversation costs: included in the plan with a cap, or passed through?
- [ ] **Q2** — One Skooltrak WhatsApp number for all schools (sender = Skooltrak, school named in the template) or one number per school (more setup, school branding)?
- [ ] **Q3** — SMS provider and whether SMS is in v1 at all.
- [ ] **Q4** — Which LMS do pilot schools actually use? Prioritize Classroom vs. OneRoster export vs. Brightspace.
- [ ] **Q5** — Student accounts: do schools give students institutional emails, and from which grade? Affects SSO and Classroom roster for younger grades.
- [ ] **Q6** — Is the public API a paid tier feature?
- [ ] **Q7** — Confirm the success metric.

## 11. Slices

| Slice | Title | FRs | Status |
|---|---|---|---|
| INT-001-S01 | Provider framework + outbox + *Integraciones* page shell + log; `Perm.MANAGE_INTEGRATIONS` seeded | .21 .22 .23, BR .9 .10 | Proposed |
| INT-001-S02 | Google + Microsoft SSO for staff/students (domains, require SSO) | .1 .2 .3, BR .1 | Proposed |
| INT-001-S03 | Guardian social login linking (web + mobile) | .4 | Proposed |
| INT-001-S04 | WhatsApp connection, templates, guardian opt-in + phone verification | .10 .11, BR .4 .5 | Proposed |
| INT-001-S05 | Delivery routing by urgency + WhatsApp sends + statuses + cost cap | .12 .13 .15, BR .6 .7 | Proposed |
| INT-001-S06 | WhatsApp inbound replies into conversations | .14 | Proposed |
| INT-001-S07 | ICS calendar feeds | .17 | Proposed |
| INT-001-S08 | Google Classroom mapping + roster push | .5 .6 .7 .9, BR .2 .3 | Proposed |
| INT-001-S09 | OneRoster 1.2 CSV export | .8 | Proposed |
| INT-001-S10 | API keys + public read API + register payment | .18 .19, BR .8 | Proposed |
| INT-001-S11 | Webhooks with signing, retries, resend | .20 | Proposed |
| INT-001-S12 | SMS fallback + SMS OTP (if Q3 = yes) | .16 | Proposed |
