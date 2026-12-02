# MOB-003 — Family mobile experience

| | |
|---|---|
| **Status** | In build |
| **Context** | MOB — Mobile app (see [capabilities](../capabilities.md#mob-mobile-app)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-02 |
| **Related** | Technical plan: [`.kilo/plans/mobile-architecture.md`](../../../.kilo/plans/mobile-architecture.md) · [MOB-001](MOB-001-mobile-app-foundation.md) · [MOB-002](MOB-002-notifications-and-live-updates.md) · [HOM-001](HOM-001-persona-home-dashboards.md) (parent home) · [COM-003](COM-003-channels-and-direct.md) · [COM-004](COM-004-parent-initiated-messages.md) · [FIN-001](FIN-001-financing-module.md) · `apps/web-dashboard/src/app/parent/` |

## 1. Problem & outcome
The parent pages already exist on the web: the home with a child switcher and "Requiere tu atención", channels and direct messages, the weekly schedule, the progress page and the family account. They are built for a desktop browser, and they need a connection and a sign-in every time.

When this ships, a guardian has the same information in the phone's hands: a home that starts from all their children (across schools), one inbox for every channel and conversation, each child's schedule and published grades, and the recent notifications. What they last saw stays readable without a connection.

**Success metric (proposal):** 70 % of guardians who open the app in a week read or reply to at least one message, and the share of channel posts requiring confirmation that are confirmed within 48 hours rises against the web-only baseline (the COM-003 metric).

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Parent / guardian | See home, messages, schedule, grades and notifications for their children; confirm reading; reply to channels and direct messages | `VIEW_GRADES`, `COMMUNICATION_VIEW`, `COMMUNICATION_DIRECT`; finances need `VIEW_FINANCIALS` | Linked children, across organizations |

The mobile app never shows more than the web shows to the same person. Other roles see only the web-only screen (MOB-001 FR .8).

## 3. Functional requirements

### Home
- **FR-MOB-003.1**: The guardian's Inicio opens on **Todos los hijos**: the *"Requiere tu atención"* alerts of HOM-001 (FR-HOM-001.19) for every linked child, each labeled with the child and the school, in one list.
- **FR-MOB-003.2**: A switcher with one button per linked child (name, group, school, alert count) lets the guardian focus on one child. For that child, Inicio shows what the web parent home shows: KPIs, upcoming work, recent published grades, the account summary and the latest teacher messages (FR-HOM-001.20 to .23).
- **FR-MOB-003.3**: The app remembers whether the guardian was looking at **Todos los hijos** or at one child.

### Messages
- **FR-MOB-003.4**: Mensajes lists every channel and every direct conversation the guardian belongs to, from all schools, in one list ordered by latest activity. Each row shows the school (name and logo), the title, a preview line and its unread count, with filters for school, channels and direct. The tab shows the total unread count.
- **FR-MOB-003.5**: Opening a channel shows its posts. The guardian can **confirm reading** on posts that ask for it, and reply where the channel allows replies (COM-003 FR .6 to .10).
- **FR-MOB-003.6**: Opening a direct conversation shows its messages. The guardian can reply, and sees when the other side has read them (*Leído*) (COM-003 FR .13).
- **FR-MOB-003.7**: Opening a channel or conversation marks it read.

### Schedule and grades
- **FR-MOB-003.8**: Horario shows each child's weekly class schedule (read-only), with a switcher between children.
- **FR-MOB-003.9**: Calificaciones shows each child's **published** grades by course, with the period average judged against the child's study plan (HOM-001 FR .2), the same data as the web progress page.

### Notifications
- **FR-MOB-003.10**: Notificaciones lists the guardian's in-app notifications from all schools, newest first. Each can be marked as read, and tapping one opens what it is about.

### Offline
- **FR-MOB-003.11**: What the guardian loaded last (Inicio, the Mensajes list and open conversations, Horario, Calificaciones) stays readable without a connection. A banner says *"Sin conexión · actualizado hace…"*. Actions that need the network (reply, confirm, mark read) are disabled and explain why.

### Finances
- **FR-MOB-003.12**: The family account pages of FIN-001 (Estado de cuenta, paying with the mock card, receipts) are reachable from the app's *Más* tab. This arrives with the finances phase and is tracked in FIN-001.

## 4. Business rules
- **BR-MOB-003.1**: Every list and screen applies the same visibility rules as the web: only linked children, only published grades, only channels whose audience includes the guardian, and finances only with `VIEW_FINANCIALS`.
- **BR-MOB-003.2**: Combined lists aggregate only organizations where the signed-in user has a linked child, and each item carries its organization, so nothing from another tenant can appear. The existing `GET channels` and `GET direct` already return the guardian's items across organizations (COM-003 §5).
  - *As built (S02):* channel and conversation summaries now include `organizationId`.
- **BR-MOB-003.3**: Students never see direct messages, and the app has no student experience in this release.
- **BR-MOB-003.4**: Offline is read-only. The cache is keyed by user and organization, cleared on sign-out, and never stores payment receipt images in the phone's gallery.
- **BR-MOB-003.5**: Replies, confirmations and read marks are saved only on the server. An action that fails is shown as failed and can be retried, and nothing is queued behind the user's back.
- **BR-MOB-003.6**: Rows from different schools can look alike, so each item's school and child are always visible without opening it.

## 5. Data
- No new tables. Reads: `Parent`, `Student`, `Channel*`, `DirectConversation` and `DirectMessage`, `Notification`, grade and schedule models, and the finance models for FR .12.
- Tenancy: scoped per signed-in user through the `Parent` profiles that link them to children; each organization's data is filtered by its own `organizationId`.
- The offline cache lives only on the phone.

## 6. API surface
Reused as is: the endpoints behind the web parent pages (`home`, `parent`, `communication/channels`, `communication/direct`, `communication/unread`, `notifications`, schedule and progress endpoints) and the existing `POST` calls for replies, confirmations and read marks.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/home/parent/attention?child=all` *(new, only if needed)* | Alerts for all linked children in one call, if the per-child calls prove too chatty on a phone | `VIEW_GRADES` | .1 |
| `GET …?since=<cursor>` *(new parameter, from [MOB-002](MOB-002-notifications-and-live-updates.md))* | Catch up after a gap | existing | .11 |

Responses are untyped in the generated OpenAPI client (see `docs/api-clients.md`), so mobile keeps using hand-written data-access services, as the web does. Any slice that touches a controller adds the response types.

## 7. UX
- Bottom tabs: **Inicio · Mensajes · Horario · Notificaciones · Más** (account, school picker, settings, and finances later).
- Each section loads on its own with a skeleton and an inline *"Reintentar"* on error, as in FR-HOM-001.3.
- Pull to refresh on lists. Large touch targets, text that follows the system font size, and screen-reader labels.
- States: empty, loading, error, offline, no permission.
- Design-system components: the existing `libs/ui` primitives and tokens, with no raw palette colors.

## 8. Non-functional
- **Accessibility:** works with large system text and screen readers.
- **Privacy:** minors' data. The app doesn't keep screenshots in the cache, and nothing personal goes to logs or crash reports.
- **Performance (proposal):** Inicio shows its first section within 2 seconds on a warm start with a normal connection.
- **i18n:** Spanish.

## 9. Out of scope
- Teacher, student and staff experiences (later phases).
- Starting new conversations (to a teacher or the school inbox) from the app in this release.
- Automatic translation of messages (not present on the web either).
- Attachments in messages, scheduling, attendance details beyond the home KPI, quizzes and assignments' submission.
- Tablet layouts, widgets.

## 10. Open questions
- [x] Home and inbox open on all schools together, with a filter. **Decided (2026-12-01).**
- [x] HOM-001 BR .9 opens the parent home on a default child. Do we keep *Todos los hijos* as the mobile default? **Built as decided in the plan (2026-12-01): Inicio opens on Todos**, then on the remembered choice (FR .3). The web keeps BR-HOM-001.9.
- [ ] Can a guardian start a conversation with a teacher or the school inbox (COM-004) from the app in the first release, or only reply?
- [ ] Does the child's attendance get its own screen, or only the Inicio KPI?
- [ ] Is a single `attention?child=all` endpoint needed, or are the existing per-child calls fast enough? *S01 uses one call per child; measure on a real phone before deciding.*
- [ ] What counts as "recent" for the offline cache (how many messages and how old)?

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [MOB-003-S01](../slices/MOB-003-S01-inicio.md) | Inicio for guardians: Todos los hijos plus one child | .1 .2 .3 | In review |
| [MOB-003-S02](../slices/MOB-003-S02-mensajes.md) | Mensajes: one list across schools, read channels, confirm reading | .4 .5 .7 | In review |
| MOB-003-S03 | Reply in channels and direct messages | .5 .6 | Proposed |
| MOB-003-S04 | Horario and Calificaciones per child | .8 .9 | Proposed |
| MOB-003-S05 | Notification center | .10 | Proposed |
| MOB-003-S06 | Offline reading | .11 | Proposed |
| FIN-001 (new slice) | Parent finance pages inside the app | .12 | Proposed |
