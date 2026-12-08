# COM-005-S10 — Channel members page

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.22; BR-COM-005.4 |
| **Status** | Ready for review (#222) |
| **Branch** | `claude/COM-005-S10-channel-members` |
| **Estimate** | 1.5 days |
| **Design** | No artboard; follows the channel page header (artboard 2) and the list rows (artboard 1) of [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a teacher, *Miembros* shows me exactly which students and parents a channel reaches, so I know who gets my posts."

## Acceptance criteria
```gherkin
Background:
  Given the teacher manages "6.° A" with 31 students and 54 parents with accounts

Scenario: who the channel reaches @FR-COM-005.22 @BR-COM-005.4
  When the teacher presses "Miembros" on "6.° A"
  Then the page lists 31 students and 54 parents, matching "Llega a 31 estudiantes y 54 acudientes"
  And the tabs read "Todos 85", "Estudiantes 31" and "Acudientes 54"
  And each parent row names their children in the channel's audience

Scenario: search @FR-COM-005.22
  When they search "castillo"
  Then only members whose name, or whose child's name, matches show

Scenario: one side off @FR-COM-005.22
  Given a channel that addresses only students
  Then there is no "Acudientes" tab and no parent rows

Scenario: members and other organizations can't see it @FR-COM-005.22
  Given a parent who is a member of "6.° A"
  Then GET channels/:id/members answers 403 and the page has no "Miembros" button
  And a manager of another organization gets 404
```

## Layers touched
- [ ] Nest: `GET channels/:id/members` (`COMMUNICATION_CHANNELS`, managers of the channel only; others 403, another organization 404). Same audience rule as the reach counts (`channelStudentWhere`, accounts only), so the lists and the counts always agree. Unit tests: manager lists, side switched off, member 403, cross-tenant 404, counts match `reach`.
- [ ] Shared: `ChannelMember`, `ChannelMembers`.
- [ ] Angular: route `/communication/channels/:id/members`; *Miembros* on the channel page goes there; tabs with counts, search, rows (avatar initials, name, *Estudiante* with their group / *Acudiente de* their children), loading, error with *Reintentar*, empty and no-match states.
- [ ] Tests: Playwright `communication/channel-members.after.spec.ts`.

## Out of scope for this slice
- Editing the audience (it stays in *Configurar*).
- Students and parents without an account (they aren't reached; a count of them is a possible follow-up).
- Read history per member (the receipts list per post already shows it).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
