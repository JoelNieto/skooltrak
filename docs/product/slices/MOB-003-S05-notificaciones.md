# MOB-003-S05 — Notificaciones: the notification center, and what notifies a guardian

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.10 · BR-MOB-003.5, .6, .10 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S05-notificaciones` |
| **Estimate** | 2–3 days |
| **Design** | None for the list in [Skooltrak Mobile — Parent App](https://claude.ai/artifact/KkYEPjQKBSjG2tAmTef6kP); the kinds follow its *Más* screen (direct messages, announcements to confirm, attendance), plus published grades (decided 2026-12-03). |

## User-visible outcome
"As a guardian I see a count on the bell when a teacher writes to me, a post asks me to confirm, my child is marked absent or late, or a grade is published. Opening Notificaciones shows them from every school, with the child and the school, and each takes me to the right screen."

## Acceptance criteria
```gherkin
@FR-MOB-003.10 @BR-MOB-003.10
Given Tomás Docente answers Paula's conversation about Ana
And posts in a 7°A families channel asking to confirm reading
And marks Ana absent in his course on 3 February
And publishes a column where Ana has 4.5
Then Paula's bell shows 4
And Notificaciones lists "Mensaje de Tomás Docente", "Confirma la lectura en «…»",
  "Ausencia registrada: Ana … ausente en … el 3 de febrero." and "Nueva calificación: Ana … obtuvo 4.5 en «…» de …"
And each shows Ana and her school (BR .6) and when, unread

When she opens the grade
Then the course detail opens on Notas, it is read and the bell shows 3
When she opens the absence, the message and the post
Then the course detail opens on Asistencia, the conversation, and the channel
And the bell shows nothing

Given Tomás writes twice before Paula reads
Then one notification shows his latest message
Given Paula writes, or a teacher saves the same attendance again, or a draft grade is saved
Then nobody gets a new notification
When she presses "Marcar todas como leídas"
Then all are read; if it fails, "No se pudieron marcar como leídas. Intenta de nuevo." shows
```

## Layers touched
- [x] Prisma migration `notification_context`: `Notification.organizationId`, `studentId` and `link` (nullable, cascade with the organization or student), and an index on `relatedId` for the once-only checks.
- [x] Nest:
  - `notifications/parent-notifications.ts`: the four kinds, `DIRECT_MESSAGE`, `CHANNEL_CONFIRMATION`, `ATTENDANCE_RECORDED`, `GRADE_PUBLISHED`. They run in the background after the write (a failure is logged with ids only and never fails the save).
  - Hooks: `DirectService.send` (staff writing), `ChannelsService.createPost` (posts asking to confirm), `AttendanceService.create`, `updateRecord`, `updateManyRecords`, and every published-grade path through `alertInBackground` (grades, student grades, gradebook).
  - `GET /v1/notifications` items add `school` (the child's school, else the organization), `student` and `link`. They are untyped entity classes, so the OpenAPI clients don't change.
- [x] Shared: `AppNotification`, `AppNotificationList`, and `whenText` ("8:40 a. m.", "Ayer", "3 dic").
- [x] apps/mobile:
  - `notifications/notification-center.ts` (route `notifications`).
  - The bell with its count on the family app's top bar (`core/notification-count.ts`).
  - `resolveAppLink` opens `/parent/progress?student=&course=&tab=` on the course detail, and the course detail takes `?tab=`.
- [x] Tests:
  - Jest: `parent-notifications.spec.ts` (each kind, the once-only rules, nobody notified of their own action) and `notifications.service.spec.ts` (school, child and link).
  - Vitest: `notification-center.spec.ts` (5) and `app-links.spec.ts`.
  - Playwright `mobile/notifications.after.spec.ts` (2, `mobile-after`), tagged `@FR-MOB-003.10`.

## Out of scope for this slice
- Push for these events and per-type settings (MOB-002-S02, S04). Direct messages already push (MOB-002-S01).
- Live updates of the bell while the app is open (MOB-002-S05): it refreshes when the app opens and when Notificaciones loads.
- The web's notifications page following the links (it lists the new notifications as text).
- Deleting notifications.

## Done checklist
- [x] Acceptance criteria pass (Jest, Vitest and Playwright)
- [x] Only the caller's own notifications are listed or marked (existing rule and tests); a guardian is notified only for their own linked children
- [x] FRD slice table + `capabilities.md` updated
