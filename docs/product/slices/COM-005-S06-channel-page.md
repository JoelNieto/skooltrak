# COM-005-S06 — Channel page redesign

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.14 .15 .16 .17; BR-COM-005.7 .8 |
| **Status** | Ready for review (#220) |
| **Branch** | `claude/COM-005-S06-channel-page` |
| **Estimate** | 3 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a teacher, every post tells me how many read and confirmed it, who is missing and how many replies wait for me; as a parent, I confirm from the post itself."

## Acceptance criteria
```gherkin
Scenario: rail @FR-COM-005.14
  Given a teacher on a 1280 px screen opens "6.° A"
  Then the rail lists their channels with "6.° A" selected and "Todos los canales" on top
  Given a 390 px screen
  Then the rail is hidden

Scenario: header @FR-COM-005.15
  Then the header shows "Grupo · Primaria", "31 estudiantes · 54 acudientes" and "Responden acudientes, en privado"
  And "Miembros" and "Configurar"

Scenario: manager's post footer @FR-COM-005.16 @BR-COM-005.8
  Given a post that asks for confirmation, read by 24 and confirmed by 18 of 31, with 4 member conversations of which 3 wait
  Then its footer shows "Leído 24 de 31", "Confirmado 18 de 31", "Ver quién falta (13)" and "4 conversaciones · 3 por responder"
  When they press "Ver quién falta (13)"
  Then the receipts list shows only the 13 who haven't confirmed

Scenario: member's post footer @FR-COM-005.17
  Given a parent and a post by Ana Castillo that asks for confirmation
  Then the footer reads "Ana Castillo pide que confirmes que lo leíste." with "Confirmar lectura"
  When they confirm
  Then it reads "Confirmaste el …" in success colour
```

## Layers touched
- [ ] Nest `get()`: per-post `toAnswer` (BR .8) with the channel's existing reply query; reach counts (from S02).
- [ ] Shared: `ChannelPost.toAnswer`.
- [ ] Angular `communication/channel.ts`: rail (reuses `GET channels`), header, post footers with `ui-meter`; `channel-replies.ts` receipts gain a "missing" filter. Embedded mode (ACA-001 BR .20) keeps its compact header and no rail.
- [ ] Tests: Playwright `communication/channel-page.after.spec.ts` (manager + parent).

## Out of scope for this slice
- Author role labels (Q3).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
