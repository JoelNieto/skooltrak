# COM-005-S05 — *Esperan tu respuesta* and *Falta confirmar*

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.13; BR-COM-005.6 |
| **Status** | Ready for review (#219) |
| **Branch** | `claude/COM-005-S05-attention-panel` |
| **Estimate** | 1.5 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a teacher, the channels page shows me the oldest questions waiting for me and the posts families haven't confirmed yet."

## Acceptance criteria
```gherkin
Scenario: waiting replies @FR-COM-005.13
  Given 5 replies wait for a manager in 3 of the teacher's channels, the oldest 30 hours old
  When the teacher opens Canales
  Then "Esperan tu respuesta" lists the 3 oldest with channel, author, preview and age
  And the 30-hour-old one shows its age in accent text
  When they press "Ver las 5"
  Then the "Por responder" filter is applied

Scenario: unconfirmed posts @FR-COM-005.13 @BR-COM-005.6
  Given a post from 3 days ago confirmed by 18 of 31 and one from 40 days ago confirmed by 10 of 31
  Then "Falta confirmar" lists only the first, with "18 de 31"

Scenario: hidden when empty and for members @FR-COM-005.13
  Given nothing waits and everything is confirmed
  Then neither panel shows
  And a parent never sees them (GET channels/attention returns empty lists)
```

## Layers touched
- [ ] Nest: `GET channels/attention?take=3` (`COMMUNICATION_CHANNELS`), reusing `countToAnswer()` inputs (`to-answer.ts`) to return the oldest waiting replies; unconfirmed posts from the read counts. Unit tests incl. cross-tenant and a teacher who manages none.
- [ ] Shared: `ChannelAttention`.
- [ ] Angular `communication/channels.ts`: side panel; a click opens the channel at that post's replies (and member conversation).
- [ ] Tests: Playwright `communication/attention-panel.after.spec.ts`.

## Out of scope for this slice
- Notifications for waiting replies.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
