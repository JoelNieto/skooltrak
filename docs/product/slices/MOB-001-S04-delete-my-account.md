# MOB-001-S04 — Delete my account

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.11, BR-MOB-001.7, BR-MOB-001.8, BR-MOB-001.9, BR-MOB-001.10 |
| **Status** | In progress |
| **Branch** | `feat/MOB-001-S04-delete-account` |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As a guardian I can ask, from the app's account screen, for my Skooltrak account to be deleted. I'm signed out at once, I get an email, and 30 days later the account is gone, unless I sign in before then and keep it."

## Decisions (2026-12-03)
- **Who handles it:** nobody by hand. The request waits **30 days**, then the server deletes the account by itself. Platform admins (`SYSADMIN`) get an in-app notification of each request.
- **What is deleted:** the login (credentials, sessions, push devices, notifications, memberships) and the account's personal data (name, email, photo). The account row stays, scrubbed, so the guardian's messages and replies remain in the school's history as *"Usuario eliminado"*. The school's guardian record (`Parent`: name, document, phone…) is the school's data: it stays, detached from the login.
- **Right away:** requesting signs the guardian out everywhere. Signing in again during the 30 days offers to keep the account, which cancels the request.

## Acceptance criteria
```gherkin
Scenario: Request deletion @FR-MOB-001.11
  Given Paula is signed in to the app as a guardian
  When she opens Cuenta, taps "Eliminar mi cuenta" and confirms
  Then a deletion request is recorded, due 30 days later
  And all her sessions end, on every device
  And the app shows "Recibimos tu solicitud" with the date the account will be deleted
  And she gets an email confirming the request and how to cancel it
  And every platform admin gets an in-app notification of the request

Scenario: Only guardians can delete their account from the app @BR-MOB-001.8
  Given a teacher, an admin or a student is signed in
  When they request deletion
  Then the API refuses with 403 "Solo las cuentas de acudiente pueden eliminarse desde la app."

Scenario: Sign in again and keep the account @BR-MOB-001.9
  Given Paula has a pending deletion request
  When she signs in to the app
  Then she sees "Tu cuenta se eliminará el <fecha>" with "Conservar mi cuenta" and "Cerrar sesión"
  When she taps "Conservar mi cuenta"
  Then the request is cancelled and she lands in the app as usual

Scenario: The account is deleted after 30 days @BR-MOB-001.10
  Given a deletion request is due
  When the hourly job runs
  Then the account's sessions, credentials, devices, notifications and memberships are deleted
  And its name becomes "Usuario eliminado", its email an unusable placeholder, and it is blocked
  And the school's guardian records are kept, detached from the account
  And her messages show "Usuario eliminado" as the author
  And she gets an email that the account was deleted
  And the request is DONE
```

## Layers touched
- [x] Prisma migration: `AccountDeletionRequest` (`id`, `userId`, `requestedAt`, `dueAt`, `status` `PENDING | CANCELLED | DONE | REJECTED`, `resolvedAt`, `resolvedById`), one pending request per user.
- [x] Nest (`apps/dashboard-backend/src/app/me`): `GET`, `POST` and `DELETE /v1/me/account-deletion-request` (session; guardians only for `POST`); the hourly job; the guard refuses banned (deleted) accounts on every path; the emails (`sendEmail` in `libs/auth`); notifications to `SYSADMIN` users.
- [x] OpenAPI → `bun run openapi` if the new endpoints change the generated clients.
- [x] Mobile: *Eliminar mi cuenta* in Cuenta with a confirmation; the "Recibimos tu solicitud" screen; the "keep my account" screen after sign-in.
- [x] e2e seed: a dedicated guardian, Diana (`data.leavingGuardian`), in her own organization, since asking signs her out everywhere.
- [x] Tests: Nest unit (request, role refusal, one pending at a time, cancel only one's own, the job's scrub), mobile unit, Playwright e2e tagged `@FR-MOB-001.11`.

## Out of scope for this slice
- A web page to request deletion, and the "keep my account" prompt on the web (a guardian who signs in on the web during the 30 days doesn't cancel the request).
- Platform admins rejecting a request (`REJECTED` is reserved for it).
- Deleting accounts of other roles.

## Done checklist
- [ ] Acceptance criteria pass
- [x] Wrong-role and other-user access refused (test)
- [x] FRD slice table + `capabilities.md` updated
