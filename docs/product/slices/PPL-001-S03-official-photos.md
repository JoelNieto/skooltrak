# PPL-001-S03 — Official student and teacher photos

| | |
|---|---|
| **FRD** | [PPL-001](../frd/PPL-001-profile-access-and-photos.md) |
| **Implements** | FR-PPL-001.7, .8, .9 · BR-PPL-001.5, .6, .7 |
| **Status** | Ready for review |
| **Branch** | `claude/PPL-001-S03-official-photos` (stacked on S02, #186) |
| **Estimate** | ≤ 3 days |

## User-visible outcome
"As an admin, I can set a student's photo even if they have no account. Only people who work with the student, or their family, ever see it. As a teacher, I set my own photo."

## The gap (from code)
- The only photo is `User.image`, which a user uploads for themselves. Students without an account can never have one.
- `AvatarService.assertCanRead` serves any user's avatar, a minor's included, to any member of the organization.

## Rules
| Action | Who |
|---|---|
| Upload, replace or remove a student's photo | `MANAGE_PROFILE_PHOTOS` (new; admins by default), in the student's organization |
| Upload, replace or remove a teacher's photo | The teacher, or `MANAGE_PROFILE_PHOTOS` in the organization |
| See a student's official photo | Callers who may open the student profile (S01 rows): admin, guardian, the student, staff, teacher of the student |
| See a teacher's photo | Callers who may open the teacher profile (S02 rows) |

- **Files:** JPG, PNG or WebP, at most 5 MB, square crop. Anything else gets `400 La foto debe ser JPG, PNG o WebP de hasta 5 MB.`
- **Storage:** student photos are stored under `profile-photos/students/{studentId}/` and teacher photos under `profile-photos/teachers/{teacherId}/`.
- **Avatar resolution (FR .9):**
  - Student: the official photo, if the viewer may see it; otherwise initials. A student's self-uploaded `User.image` is shown only to the student.
  - Teacher: the official photo, else their own `User.image`, else initials.
  - Other adults: their own `User.image`, as today.
- Until S04 adds image consent, a student's photo is shown to everyone who may open their profile.

## Acceptance criteria
```gherkin
Scenario: admin sets a photo for a student without an account
  Given student S has no user
  When an admin uploads a square JPG on S's form
  Then S's profile, course rosters and gradebook show the photo to S's teachers

Scenario: a classmate does not see the photo
  Given student S has an official photo
  When classmate C sees S in a channel or list
  Then C sees S's initials, not the photo

Scenario: wrong file
  When an admin uploads a 7 MB PNG
  Then the API responds 400 "La foto debe ser JPG, PNG o WebP de hasta 5 MB."

Scenario: a teacher cannot change a colleague's photo
  When teacher A sends PUT /api/v1/teachers/B/photo
  Then the API responds 403
```

## Layers touched
- [ ] Prisma migration: `photoKey`, `photoUpdatedAt` on `Student` and `Teacher`
- [ ] Auth: `MANAGE_PROFILE_PHOTOS`; avatar resolution
- [ ] Nest (`students`, `teachers`): photo endpoints
- [ ] Angular UI: photo block on the student form, teacher self-photo, profile headers, list avatars
- [ ] Tests: each endpoint × role / organization; avatar resolution

## Out of scope for this slice
- Image consent (S04), guardian proposals (S05), channel-specific rules beyond avatar resolution (S06).
- Retention after *Retirado* (open question in the FRD).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
