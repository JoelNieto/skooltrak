# COM-005-S02 — `lib-composer` for posts

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.3 .4 .5 .6 .7; BR-COM-005.3 .4 |
| **Status** | Ready for review (#216) |
| **Branch** | `claude/COM-005-S02-post-composer` |
| **Estimate** | 3 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a teacher, I write a post with bold and lists, see how many families it will reach and ask for confirmation right next to Publicar."

## Acceptance criteria
```gherkin
Background:
  Given the teacher manages the channel "6.° A" with 31 students and 54 parents with accounts

Scenario: at rest and expanded @FR-COM-005.3
  When the teacher opens "6.° A"
  Then the composer reads "Escribe un aviso para 6.° A…"
  When they focus it
  Then the toolbar and the footer appear

Scenario: formats and shortcuts @FR-COM-005.4 @BR-COM-005.3
  When they type "Gira" and press Ctrl+B on it, then add a bulleted list with two items
  Then "Negrita" is pressed while the cursor is in "Gira"
  And the stored body is "**Gira**\n- uno\n- dos"
  When they paste HTML with a heading, a table and red text
  Then only its text, bold, italic, lists and links remain

Scenario: assignment button @FR-COM-005.4
  When they press "Asignación"
  Then "#" is typed and the assignment suggestions open

Scenario: preview @FR-COM-005.5
  When they press "Vista previa"
  Then the draft shows as members will see it

Scenario: reach and confirmation @FR-COM-005.6 @BR-COM-005.4
  Then the footer reads "Llega a 31 estudiantes y 54 acudientes"
  When they switch on "Pedir confirmación de lectura" and press Ctrl+Enter
  Then the post is published with requiresConfirmation true and the composer is empty

Scenario: failure keeps the draft @FR-COM-005.7
  Given publishing fails
  Then the draft and the switch are unchanged and the error shows above the footer
```

## Layers touched
- [ ] Prisma: none.
- [ ] Nest: `GET channels/:id` returns `reach: { students, parents }` for managers (counts, BR .4; a side the channel does not address is `null`); `reach: null` for members. Unit test both and cross-tenant.
- [ ] Shared: `ChannelDetail` fields.
- [ ] `libs/ui`: `lib-composer` (size `post`), `lib-format-toolbar` (`role="toolbar"`, arrow keys, `aria-pressed`), Tiptap with BR .3's extensions and a markdown-subset serializer (round-trip tests), `#` suggestion via the existing `MentionSource`, a `switch` look for `uiCheckbox`. Stories for every state.
- [ ] Angular `communication/channel.ts`: replace the `textarea` form with `lib-composer`.
- [ ] Tests: serializer unit tests; Playwright `communication/post-composer.after.spec.ts`.

## Out of scope for this slice
- Urgency (MOB-002-S02 adds it to this footer).
- Replies and direct messages (S03).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
