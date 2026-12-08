# COM-005-S07 — *Avisos de la escuela* on family homes

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.19 .20; BR-COM-005.9 .10 |
| **Status** | Ready for review (#221) |
| **Branch** | `claude/COM-005-S07-family-home` |
| **Estimate** | 2 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a parent, my home shows the notices for the child I picked, and I confirm the one that needs me without leaving the page."

## Acceptance criteria
```gherkin
Scenario: needs confirmation first @FR-COM-005.19
  Given the parent chose Sofía (6.° A) and a 6.° A post from today asks for confirmation they haven't given
  Then "Avisos de la escuela" starts with it, marked "Necesita tu confirmación"
  When they press "Confirmar lectura"
  Then the highlight goes away and the post appears in the list as read

Scenario: child scope @BR-COM-005.9
  Given the parent also has Mateo in 9.° B
  When they switch to Mateo
  Then only posts from Mateo's channels show
  And GET channels/recent?studentId=<another family's child> returns 403

Scenario: student @FR-COM-005.19
  Given a student opens their home
  Then the same card shows their own channels without a child switcher

Scenario: teacher @FR-COM-005.20
  Then the teacher home has no channels card
```

## Layers touched
- [ ] Nest `recent()`: optional `studentId` (link check as `/v1/parents/me`, BR-HOM-001.9) narrowing to that child's channels; `plainText()`; tile data. Unit tests incl. unlinked child and cross-tenant.
- [ ] Shared: `RecentChannelPost` fields.
- [ ] Angular: `recent-channel-posts.ts` member variant; `parent-home.ts` passes the selected child; `student-home.ts`.
- [ ] Tests: Playwright `home/family-channel-posts.after.spec.ts`.

## Out of scope for this slice
- Admin card (S08).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
