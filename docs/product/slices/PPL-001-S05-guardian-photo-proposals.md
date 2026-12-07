# PPL-001-S05 — Guardian photo proposals and admin review

| | |
|---|---|
| **FRD** | [PPL-001](../frd/PPL-001-profile-access-and-photos.md) |
| **Implements** | FR-PPL-001.11 · BR-PPL-001.5, .8, .9 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-001-S05-guardian-photo-proposals` (stacked on S04, #189) |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As a guardian, I can send the school a photo of my child and find out whether they used it. As an admin, I review proposed photos in one place."

## Rules
| Action | Who |
|---|---|
| Propose a photo for a child | A guardian linked to the student |
| See a proposal's preview | The guardian who sent it, and reviewers |
| List, approve or reject proposals | `MANAGE_PROFILE_PHOTOS` in the student's organization (admins included) |

- **Files:** same rule as S03 (JPG, PNG or WebP, at most 5 MB, square crop). Proposals are stored under `profile-photos/proposals/{studentId}/{parentId}/`.
- **One pending proposal per guardian and child** (BR .9). A new one replaces the pending one.
- **Approving:** the proposal becomes the student's official photo, stored under the student's own prefix. The previous photo is removed, and the approver and date are recorded.
- **Rejecting:** the reviewer may add a reason, and the proposal file is removed.
- **Already reviewed:** reviewing a proposal a second time gets `409 Esta propuesta ya fue revisada.`
- **Consent:** approving doesn't change consent. Without *Autorizado*, the photo stays hidden as in S04.
- **Notification:** the guardian is notified of the result. A notification failure never blocks the review.

## Acceptance criteria
```gherkin
Scenario: guardian proposes a photo
  Given guardian G is linked to student S
  When G crops and sends a photo from S's profile
  Then G sees "Foto propuesta · en revisión"
  And reviewers see it in the proposals queue next to S's current photo

Scenario: admin approves
  When an admin approves G's proposal for S
  Then it becomes S's official photo and the old one is removed
  And G is notified "Aprobamos la foto de S."

Scenario: admin rejects with a reason
  When an admin rejects it with "La foto está borrosa"
  Then G sees "Rechazada: La foto está borrosa" and is notified

Scenario: someone else tries to propose
  When a teacher or an unlinked guardian sends a proposal for S
  Then the API responds 403
```

## Layers touched
- [ ] Prisma migration: `StudentPhotoProposal`, `PhotoProposalStatus`
- [ ] Nest (`profile-photos`): propose, list, approve, reject; notification
- [ ] Angular UI: guardian proposal on the child's profile; review queue
- [ ] Tests: each route × role / organization; one pending proposal; reviewing twice; notification

## Out of scope for this slice
- Guardian requests to change consent or other data (PPL-002 change requests).
- Channel avatars for non-staff (S06).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
