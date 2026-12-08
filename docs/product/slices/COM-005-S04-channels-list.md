# COM-005-S04 — Channels list grouped by level

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.10 .11 .12; BR-COM-005.5 .6 .7 .10 |
| **Status** | Ready for review (#218) |
| **Branch** | `claude/COM-005-S04-channels-list` |
| **Estimate** | 3 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a teacher, my channels are grouped by group, course and assignment, and each row tells me who it reaches and how my last post was read."

## Acceptance criteria
```gherkin
Background:
  Given the teacher manages "6.° A" (group), "Matemáticas 7" (course), "MAT7-12" (assignment, closes 15 dic) and an archived "6.° A 2025"

Scenario: groups and order @FR-COM-005.10 @BR-COM-005.5
  When the teacher opens Canales
  Then they see "Grupos", "Cursos" and "Preguntas de asignaciones", in that order
  And "6.° A 2025" is not listed

Scenario: filters and search @FR-COM-005.11 @BR-COM-005.6
  Then the filter reads "Todos 3", "Por responder", "Falta confirmar" and "Archivados 1"
  When they choose "Archivados"
  Then only "6.° A 2025" shows
  When they search "mat"
  Then only "Matemáticas 7" and "MAT7-12" show

Scenario: a manager's row @FR-COM-005.12
  Given the last post in "6.° A" asks for confirmation, read by 24 and confirmed by 18 of 31
  Then its row shows "Grupo · Estudiantes y acudientes · Responden acudientes, en privado"
  And "Leído 24 de 31 · Confirmado 18" with a meter
  And the "MAT7-12" row shows its key in mono and "Cierra el 15 dic"

Scenario: tiles @BR-COM-005.7
  Then "Matemáticas 7" and "MAT7-12" use the course's colour and icon
  And "6.° A" uses the teal tile with "6A"

Scenario: members @FR-COM-005.11
  Given a parent opens Canales
  Then they see "Todos" and "Archivados" only, and "{n} sin leer" on rows with unread posts
```

## Layers touched
- [ ] Nest `channels.service.ts` `list()`: `audienceStudents`, `audienceParents`, `lastPost { author, requiresConfirmation, stats }`, `unconfirmedPosts` (managers), `courseColor` / `courseIcon`; `lastPostPreview` through `plainText()`. One grouped query per figure for the page (COM-003 §8). Unit tests: managers vs members, closed channels, cross-tenant.
- [ ] Shared: `ChannelSummary` fields.
- [ ] `libs/ui`: `ui-channel-tile`; pill variant of `ui-tabs` with counts; reuse `ui-meter`.
- [ ] Angular `communication/channels.ts`: rebuilt per artboard 1; states of FRD §7.
- [ ] Tests: Playwright `communication/channels-list.after.spec.ts`.

## Out of scope for this slice
- The side panel (S05).
- Admin-only levels look the same; no admin-specific layout.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
