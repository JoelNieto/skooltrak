# COM-005-S03 — `lib-composer` for replies and direct messages

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.8 .9; BR-COM-005.3 |
| **Status** | Ready for review (#217, merged into the S02 branch; reaches main with #218) |
| **Branch** | `claude/COM-005-S03-reply-composer` |
| **Estimate** | 2 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a parent, I reply in a box that tells me who will see my answer, and I can make a word bold if I need to."

## Acceptance criteria
```gherkin
Scenario: reply size @FR-COM-005.8
  Given a parent opens the replies of a post in a PRIVATE channel
  Then the reply box is one rounded line with "Aa" and a send button
  When they press "Aa"
  Then the format toolbar appears above the box

Scenario: Enter on desktop and touch @FR-COM-005.8
  Given a desktop browser
  When they type and press Enter
  Then the reply is sent
  Given a touch device
  When they press Enter
  Then a new line is added and only the send button sends

Scenario: who sees it @FR-COM-005.9
  Then a member in a PRIVATE channel reads "Tu respuesta solo la ven los docentes del canal"
  And a member in a PUBLIC channel reads "Todos los miembros del canal ven tu respuesta"
  And a manager in Sofía R.'s mother's conversation reads "Conversación privada con Mamá de Sofía R. · solo la ven ella y los docentes del canal"

Scenario: everywhere @FR-COM-005.8
  Then channel replies, direct messages and the school inbox use the same box
```

## Layers touched
- [ ] `libs/ui`: `lib-composer` size `reply` (grows to 6 lines). Remove `lib-thread-composer` and its exports.
- [ ] Angular: `channel-replies.ts`, `direct.ts`, `inbox.ts` switch to `lib-composer`; `channel-replies.ts` adds the who-sees-this line.
- [ ] Tests: Playwright `communication/reply-composer.after.spec.ts`; update specs that target the old composer.

## Out of scope for this slice
- `mob-composer` in the mobile app (Q2).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
