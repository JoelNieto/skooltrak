# COM-005-S01 — Formatted text in messages and plain previews

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.1 .2; BR-COM-005.1 .2 |
| **Status** | Ready for review (#213) |
| **Branch** | `claude/confident-hypatia-3e4gfo` |
| **Estimate** | 2 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a parent, the bold dates and lists my child's teacher writes show as bold and as lists, on the web and in the app, and previews never show stray asterisks."

## Acceptance criteria
```gherkin
Scenario: formats render in a post @FR-COM-005.1 @BR-COM-005.1
  Given a post whose body is "**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00"
  When a member opens the channel
  Then "Gira al Biomuseo" is bold
  And "Permiso firmado" and "B/. 8.00" are items of a bulleted list

Scenario: only paired markers count @BR-COM-005.1
  Given posts "2 * 3 * 4", "\*no\* es cursiva" and "*hola*"
  Then the first two show exactly as typed (the backslashes hidden)
  And "hola" is italic

Scenario: links are safe @BR-COM-005.1
  Given a post with "[Biomuseo](https://biomuseo.org)", "javascript:alert(1)" and "https://example.com/x"
  Then "Biomuseo" is a link opening in a new tab with rel "noopener noreferrer"
  And "javascript:alert(1)" is plain text
  And the bare link reads "example.com/x"

Scenario: chips inside formatted text @FR-COM-005.1
  Given a post "**Repasen** MAT7-12" where MAT7-12 resolves for the reader
  Then "Repasen" is bold and MAT7-12 is an assignment chip

Scenario: previews are plain @FR-COM-005.2 @BR-COM-005.2
  Given the post of the first scenario
  Then the channels list preview and the home card read "Gira al Biomuseo, viernes 12. Traer: Permiso firmado B/. 8.00" without markers
```

## Layers touched
- [ ] Prisma migration: none.
- [ ] `libs/shared`: `parseMessage(body)` → tokens (`text`, `bold`, `italic`, `link`, `list`, `item`, `break`), combined with `splitAtKeys` for chips; `plainText(body)`. Pure, unit-tested (BR .1 table, the §8 security cases, 10,000-character bodies).
- [ ] Nest (`communication/channels.service.ts`, `direct.service.ts`, inbox): `preview()` takes `plainText()` first. MOB-002 push/digest builders use it too if merged.
- [ ] `libs/ui` `MessageText`: renders tokens as Angular nodes (no `innerHTML`); `<p>` per paragraph, `<ul>`/`<ol>` for lists. Stories: every format, chips inside bold, a long unbroken link.
- [ ] `apps/mobile`: channel feed and direct view pick up the new `MessageText` (same release).
- [ ] Tests: shared unit tests; Playwright `communication/formatted-text.after.spec.ts` (`@FR-COM-005.1 @FR-COM-005.2`) posting through the API and reading as a member.

## Out of scope for this slice
- Writing formats (S02, S03); until then staff can type the markers by hand.
- Q1's production count of existing posts with paired markers is done once, before release, and reported in the PR.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
