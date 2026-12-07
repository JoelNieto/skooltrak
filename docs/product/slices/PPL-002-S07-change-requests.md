# PPL-002-S07 — Guardian change requests and review queue

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.13 · BR-PPL-002.6 |
| **Status** | Ready for review (#204) |
| **Branch** | `claude/PPL-002-S07-change-requests` (stacked on S06, #203) |
| **Estimate** | ≤ 4 days |

## User-visible outcome
"As a guardian, I tell the school when my child's details change and see whether they applied it. As an admin, I review those requests in one queue and apply them without retyping."

## Rules
- **Sections a guardian can request:**

  | Section | Fields |
  |---|---|
  | Personal data | Names, preferred name, cédula, birth date, gender, student phone |
  | Household | Address and home phone (S06) |
  | Emergency contacts | The whole list (S03 rules, 1–5) |
  | Health | Blood type, medications and items (S04); not the plan file |

- **Who requests:** a guardian linked to the student, for their own children only. Teachers, staff and the student get `403`.
- **What's stored** (BR .6): each request stores the proposed values, a snapshot of the current values when it was sent, and an optional note (up to 500 characters).
  - Guardians never write the record directly.
  - One open request per student, section and guardian: a new one replaces that guardian's open one, which becomes *Reemplazada*. (The FRD says per student and section; see Built.)
- **Validation:** proposed values follow the same rules as a direct save. Invalid values get `400` when sent, not when applied.
- **Reviewers** may apply only what they could save directly:

  | Section | Reviewer |
  |---|---|
  | Personal data and household | Admins |
  | Emergency contacts | Admins and staff with `MANAGE_STUDENTS` |
  | Health | Holders of `VIEW_STUDENT_HEALTH` who can edit health (S04) |

  - The queue `GET /change-requests?status=open` lists only what the caller may review, in their organization.
- **Apply:**
  - The proposed values are written through the same code as a direct save, in one transaction, and the reviewer is recorded.
  - If a field changed since the request was sent, apply returns `409` with the current and proposed values. The reviewer confirms with `confirm: true` (BR .6).
  - A household change applies to every sibling, and the review screen says so.
- **Reject:** the reviewer gives a reason (required, up to 500 characters).
- **Already reviewed:** reviewing a request a second time gets `409 Esta solicitud ya fue revisada.`
- **Statuses:**

  | Status | Shown as |
  |---|---|
  | `OPEN` | *Enviada* |
  | `APPLIED` | *Aplicada* |
  | `REJECTED` | *Rechazada* with the reason |
  | `REPLACED` | Shown only in the guardian's history |

- **Notifications:**
  - Reviewers are notified when a request arrives.
  - The guardian is notified of the result.
  - A notification failure never blocks the request or the review, as in PPL-001-S05.
- **Guardian view:** the profile shows *Solicitar cambio* on each of the four sections. It opens a form prefilled with the current values and shows the open request's status.

## Acceptance criteria
```gherkin
Scenario: guardian requests a new address
  Given guardian G is linked to student S
  When G requests address "Calle 50, Casa 12" with note "Nos mudamos"
  Then the request is "Enviada" and admins see it in the queue

Scenario: apply
  When an admin applies it
  Then S's household address is "Calle 50, Casa 12" for S and S's siblings
  And G is notified "Aplicamos tu solicitud de cambio para S."

Scenario: stale request
  Given the address changed after G sent the request
  When an admin applies it without confirming
  Then the API responds 409 with both values

Scenario: health request reviewers
  When a staff member without VIEW_STUDENT_HEALTH opens the queue
  Then health requests aren't listed, and applying one gets 403

Scenario: someone else requests
  When a teacher or an unlinked guardian sends a request for S
  Then the API responds 403
```

## Layers touched
- [x] Prisma migration: `StudentChangeRequest`, section and status enums
- [x] Nest (`change-requests`): create, list (guardian's own, review queue), apply, reject; notifications
- [x] Angular UI: guardian request forms on the profile; review queue with diff and confirm
- [x] Tests: rows × create/review per section, organization, replace, stale apply, notifications

## Built (2026-12-07)
- **Migration `20261217120000_ppl002_change_requests`** (hand-written from `prisma migrate diff --from-schema`): `StudentChangeRequest` with the `StudentChangeSection` and `StudentChangeRequestStatus` enums. The one-OPEN rule is a **partial unique index** (`("studentId","parentId","section") WHERE "status" = 'OPEN'`) created in raw SQL; Prisma can't declare it. It is not drift: `migrate diff` of the replayed migrations against the schema is empty. The code also moves the open request to `REPLACED` in the same transaction as the insert, and maps a unique violation (two concurrent sends) to `409`. Verified on PGlite.
- **One open request per student, section *and guardian*.** The spec says per student and section; with two guardians that would let one silently replace the other's request, so replacement is per guardian. Reviewers may see two open requests for a section.
- **API**: `POST` and `GET /students/:id/change-requests` (guardian routes, `VIEW_STUDENTS` or `VIEW_GRADES`; the service lets only a linked guardian through), `GET /change-requests?status=open|applied|rejected`, `POST /change-requests/:id/apply` (`{ confirm }`) and `.../reject` (`{ reason }`). The FRD table said `decline`; it is `reject`, like photo proposals.
- **Validation at send time** reuses the direct paths: `normalizeEmergencyContacts`, `normalizeHealth`, `UpdateHouseholdInput` (class-validator) and `missingOnUpdate`. The student update has no DTO rules, so personal fields also get type, length (120/40), gender-enum and birth-date checks. Unknown fields are `400` (no `classGroupId`, no household name, no health plan). A request that changes nothing is `400 No hay cambios que solicitar.` A health request keeps the fields it omits.
- **Snapshot and stale check**: `snapshot` holds the current values of the requested fields; on apply, inside the transaction after claiming the request, any field that differs gives `409 { code: 'STALE_REQUEST', fields: { field: { current, proposed } } }` unless `confirm === true`. The `409 Esta solicitud ya fue revisada.` is a separate case.
- **Apply reuses the direct-save code**: `StudentsService.update`, `replaceEmergencyContacts`, `StudentHealthService.replace` and `HouseholdsService.save` (extracted from `update`) take an optional transaction client, so the claim, the write and the reviewer all share one transaction; a failed write leaves the request open. Health never carries the plan file.
- **Reviewers** (`reviewableSections`): admins all four; other non-fixed roles emergency contacts with `MANAGE_STUDENTS` and health with `VIEW_STUDENT_HEALTH`; the seeded teacher, student and guardian roles none. Apply and reject also run the direct-save access check (`resolveAccess` / the health write access), so a reviewer with `VIEW_STUDENT_HEALTH` but no `MANAGE_STUDENTS` and no relationship to the student sees health requests in the queue but gets `403` on apply, exactly as on `PUT :id/health`. `403` precedes `409` for a reviewer without the section; another organization's request is `403`.
- **Notifications**: reviewers get `CHANGE_REQUEST_RECEIVED` on arrival (admins, plus custom roles holding the section's permission; photo proposals notify no reviewers, so this is new, in `notifications/change-request-notifications.ts`). The guardian gets `CHANGE_REQUEST_REVIEWED` ("Aplicamos tu solicitud de cambio para {nombre}." / "Rechazamos tu solicitud de cambio para {nombre}: {motivo}") once per request. Failures are logged, never thrown.
- **Web**: `app-change-request` (*Solicitar cambio* and the *Enviada / Aplicada / Rechazada* badge with the reason) on Datos personales, the household card, Contactos de emergencia and Salud, for `viewer === 'guardian'`; one shared fetch in `ChangeRequestsStore`. The review queue is `/change-requests`, linked from the Alumnos header next to *Propuestas de foto*: current → proposed diff, household-wide warning naming the siblings, a confirm dialog on the stale `409`, and a required reason to reject. Forms use libs/ui primitives and stack below 640 px.
- Not built: the guardian's *REPLACED* history is returned by the API but not listed in the UI; no pending-count badge for reviewers.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
