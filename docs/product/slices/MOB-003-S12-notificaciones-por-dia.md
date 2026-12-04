# MOB-003-S12 — Notificaciones: a way back, grouped by day

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.19 · BR-MOB-003.13 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S12-notificaciones-dia` |
| **Estimate** | 1 day |
| **Source** | UI audit of the family app, 2026-12-04 (items 10) |

## User-visible outcome
As Paula, I can go back from Notificaciones, I see today's and yesterday's notifications apart, the icon tells me what kind each one is, and each names its school the same way.

## Acceptance criteria
```gherkin
Scenario: a way back
  Given Paula opened Notificaciones from the bell
  Then the screen has a back button that returns to where she was
  And on Android the system back does the same (MOB-001 FR .14)

Scenario: grouped by day
  Given notifications from today, yesterday and last week
  Then they appear under "Hoy", "Ayer" and the date ("lunes 30 de noviembre"), newest first

Scenario: icons by kind
  Then a grade, an absence or lateness, a message and a post to confirm each show their icon in their own tone
  And the colours come from the theme's tokens, not raw palette values

Scenario: the school is named the same way
  Given a notification that isn't about one child (a message, a post to confirm)
  And its organization has only one school
  Then it names that school as notifications about a child do ("Colegio E2E")
  And not the organization's name ("Organización E2E")
  But when the organization runs several schools, it keeps the organization's name (decided 2026-12-04)
```

## Layers touched
- [ ] Nest (`notifications/notifications.service.ts`): without a child, name the organization's only school (BR .13); with several schools keep `organization.name`.
- [ ] Angular UI (`notifications/notification-center.ts`): back button, day groups, a tone per type.
- [ ] Tests: backend unit for the school name (one school, several schools); mobile unit for day grouping; e2e `@FR-MOB-003.19`.

## Out of scope for this slice
- Deleting or muting notifications.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Wrong-child / wrong-role access still refused (existing tests stay green)
- [ ] Tap targets: `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 (and checked on a phone) before merge
- [ ] FRD slice table + `capabilities.md` updated
