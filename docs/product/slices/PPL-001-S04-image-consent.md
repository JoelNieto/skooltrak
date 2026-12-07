# PPL-001-S04 — Image consent on the student form

| | |
|---|---|
| **FRD** | [PPL-001](../frd/PPL-001-profile-access-and-photos.md) |
| **Implements** | FR-PPL-001.10 · BR-PPL-001.7, .8 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-001-S04-image-consent` (stacked on S03, #187) |
| **Estimate** | ≤ 2 days |

## User-visible outcome
"As a guardian, I know my child's photo is shown at school only after I've said yes. As an admin, I record my answer on the student form."

## Rules
- **Recording consent:** `PUT /students/:id/photo-consent` records *Autorizado* (`GRANTED`), *No autorizado* (`DENIED`) or *Pendiente* (`PENDING`), with the guardian who answered and the date.
  - **Who:** callers with `MANAGE_STUDENTS` in the student's organization.
  - **Guardian:** *Autorizado* and *No autorizado* require a guardian linked to the student. Otherwise the API responds `400 Elige el acudiente que dio la respuesta.`
  - **Date:** it can't be in the future.
- **Default:** a student without a consent record counts as *Pendiente*, so existing students start hidden.
- **Visibility without *Autorizado*:** the photo is served only to:
  - admins of the organization;
  - holders of `MANAGE_PROFILE_PHOTOS`, who manage it;
  - the student's guardians.

  Everyone else sees initials, the student included. This applies to `GET /students/:id/photo`, the batch `POST /students/photo-urls` and avatars across the dashboard.
- **When it takes effect:** a consent change applies on the next read.
- **Profile `sections.photoConsent`:**
  - `edit`: the caller may record consent.
  - `view`: admins and guardians see the status.
  - `none`: everyone else; the status isn't sent.

## Acceptance criteria
```gherkin
Scenario: photo hidden until consent
  Given student S has an official photo and consent Pendiente
  When S's course teacher opens S's profile or the gradebook
  Then they see S's initials
  When an admin opens S's profile
  Then they see the photo with "Consentimiento pendiente"

Scenario: admin records consent
  Given guardian G is linked to S
  When an admin records Autorizado by G today
  Then S's teacher sees the photo on the next load

Scenario: consent withdrawn
  Given consent is Autorizado
  When an admin records No autorizado by G
  Then teachers and the student see initials on the next load
  And G still sees the photo

Scenario: consent from a guardian who isn't linked
  When an admin records Autorizado with guardian X not linked to S
  Then the API responds 400 "Elige el acudiente que dio la respuesta."
```

## Layers touched
- [ ] Prisma migration: `StudentPhotoConsent`, `PhotoConsentStatus`
- [ ] Nest: consent endpoint; consent applied in single, batch and avatar photo paths
- [ ] Angular UI: consent control on the student form; badge for admins
- [ ] Tests: consent status × viewer across the three photo paths

## Out of scope for this slice
- Guardian photo proposals (S05). Guardians requesting a consent change go through PPL-002 change requests.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
