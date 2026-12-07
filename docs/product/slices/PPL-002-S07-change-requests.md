# PPL-002-S07 — Guardian change requests and review queue

| | |
|---|---|
| **FRD** | [PPL-002](../frd/PPL-002-student-profile-and-form.md) |
| **Implements** | FR-PPL-002.13 · BR-PPL-002.6 |
| **Status** | In progress |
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
  - One open request per student and section: a new one replaces the open one, which becomes *Reemplazada*.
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
- [ ] Prisma migration: `StudentChangeRequest`, section and status enums
- [ ] Nest (`change-requests`): create, list (guardian's own, review queue), apply, reject; notifications
- [ ] Angular UI: guardian request forms on the profile; review queue with diff and confirm
- [ ] Tests: rows × create/review per section, organization, replace, stale apply, notifications

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
