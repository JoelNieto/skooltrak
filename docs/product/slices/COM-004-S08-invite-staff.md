# COM-004-S08 — Admins invite office staff to a school's inbox

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.17; BR-COM-004.15 |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 1 day |
| **Decided** | 2026-11-30: school admins invite office staff themselves (Q9) |

## User-visible outcome
"As a school admin I can invite our office staff to answer the school inbox. They get an email, set their password, and land on *Bandeja de la escuela*."

## Acceptance criteria
```gherkin
Scenario: the admin invites someone without an account @FR-COM-004.17
  When the admin opens the school page, tab "Bandeja"
  And fills "Invitar personal administrativo" with Marta Recepción, recepcion.e2e@skooltrak.test
  And presses "Enviar invitación"
  Then Marta is listed as handling the inbox, with her invitation status and "Reenviar"
  And the login page knows her email as a pending office-staff invitation

Scenario: no account is taken over @BR-COM-004.15
  When the admin invites a teacher's email, they get 409
  # Unit tests: another organization's account (409), an account without organization (409),
  # an existing STAFF account of the organization (added, no email)

Scenario: a failed email doesn't lose the invitation @BR-COM-004.15
  Given the email provider fails
  Then the account and the handler are kept and the row shows "No se pudo enviar la invitación"
```

## Layers touched
- [x] No migration (reuses `users`, `accounts`, `invitation_status`, `school_inbox_handlers`).
- [x] `libs/auth`: invited roles are now `teacher`, `student` and `staff` (welcome email says *personal administrativo*); `check-pending-invitation`, `create-invitation-access-link` and `resend-invitation` accept `STAFF` accounts.
- [x] Nest: `InboxService.inviteStaff`; `POST /v1/communication/inbox/schools/:schoolId/invitations`; handlers list returns each one's `invitation` status.
- [x] OpenAPI regenerated.
- [x] Angular: the *Bandeja* tab's invite form, invitation badges and *Reenviar*.
- [x] Tests: Nest unit (5 cases in `inbox.service.spec.ts`); Playwright `school-inbox.after.spec.ts` ("invites office staff who have no account yet").

## Out of scope for this slice
- Offering *Personal administrativo* in join requests.
- Inviting from another place than a school's inbox (an office-staff directory).

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-role / other-organization access refused (unit)
- [x] FRD slice table + `capabilities.md` updated
