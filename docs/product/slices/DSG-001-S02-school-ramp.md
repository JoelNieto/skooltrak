# DSG-001-S02 — School colours as a ramp

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.5 · BR-DSG-001.1, .2, .3 |
| **Status** | In progress |
| **Branch** | `feat/DSG-001-S02-school-ramp` |
| **Estimate** | 2 days |
| **Source** | Design review, 2026-12-05 |

## User-visible outcome
"Whatever colour my school picked, buttons, links and the school's tile look like the school, are readable in light and dark, and never look garish."

## Today (code)
- Light theme: `--color-primary` **is** the school's raw hex (`apps/*/styles.css`, `--app-school-primary`). A pale colour, such as a light yellow, gives buttons and links that fail contrast on white.
- Content colour: `getContentColor()` picks `#1a1a1a` or `#fafafa` from a luminance threshold of 0.4, not from a contrast check, and not from the brand's inks.
- Dark theme: `darkVariant()` mixes the colour toward white in sRGB until it reaches 4.5:1. That washes the hue out.
- Large fills: the web sidebar's monogram crest (`core/sidebar.ts` `SchoolCrest`) is painted with the raw colour. The sidebar band and hover tint mix the raw colour into the surface. Both are set in `apps/web-dashboard/src/styles.css`.
- Secondary and tertiary colours go raw into `--color-secondary` and `--color-accent`, with the same threshold content colour.

## What changes
- **One helper in `libs/shared/src/lib/school-colors.ts`, `schoolRamp(hex)`.** It builds the school's ramp in OKLCH: the same hue, with chroma held inside sRGB. It returns the roles below. Keep `isValidHex` and `schoolInitials`.
- **`action`: the light-theme action colour.** This is the raw colour when it already gives at least 4.5:1 as text on white and on Paper, and white text on it is at least 4.5:1, so most schools see exactly their colour. Otherwise it is the nearest step on the ramp, by lightness, that passes both.
- **`actionContent`.** White or Night, whichever passes 4.5:1 on `action`. White wins when both pass.
- **`actionDark`: the dark-theme action colour.** The nearest step that gives at least 4.5:1 on Night-raised, with Night text on it. It keeps the hue and chroma instead of mixing toward white. It replaces `darkVariant`.
- **`deep`: large fills.** A dark step around L 38–42% with at least 4.5:1 for white text (BR .3). The web monogram crest uses it, and so does any other surface the search below finds where the school's colour fills a large area.
- **The sidebar band and hover tint** mix from `action` (light) or `actionDark` (dark), not from the raw colour.
- **Secondary and tertiary colours** keep their values, but their `-content` colour comes from the same contrast check (white or Night).
- **Both apps.** `web-dashboard` `school-theme.service.ts` and mobile `core/school-branding.ts` set the roles as CSS variables (`--app-school-*`). `styles.css` in each app reads them. `getContentColor` and `darkVariant` are replaced; their callers move to the new helper.
- **Before building, find the other large fills.** Search both apps for where `--app-school`, `--color-primary` or a school's `primaryColor` fills a large area: crests, avatar tiles, headers, the mobile school picker. Each one moves to `deep`, or is listed under *Out of scope* with a reason.

## Acceptance criteria
```gherkin
Scenario: A pale school colour still gives readable actions @FR-DSG-001.5 @BR-DSG-001.1
  Given a school whose colour is #fde047 (light yellow)
  When its ramp is built
  Then the light action colour gives at least 4.5:1 on white and on Paper, and its content colour at least 4.5:1 on it
  And the dark action colour gives at least 4.5:1 on Night-raised, with Night text on it
  And both keep the school's hue within 10 degrees

Scenario: A colour that already reads is used as is @FR-DSG-001.5
  Given a school whose colour is #0a7d4f
  Then the light action colour is #0a7d4f

Scenario: The school's colour is never a raw large fill @BR-DSG-001.3
  Given the web sidebar shows a school without a logo
  Then its monogram tile is painted with the school's deep step, not the raw colour, and white text on it is at least 4.5:1

Scenario: Colours stay as the school stored them @BR-DSG-001.2
  Given any school
  Then its stored primary, secondary and tertiary colours are unchanged; only the shades drawn from them differ

Scenario: The family app follows the same ramp @FR-DSG-001.5
  Given Paula opens the app for "Colegio Norte E2E" (#0a7d4f)
  Then buttons and links use the school's action colour in light and its dark action colour in dark
  And both meet 4.5:1 on the page
```

## Layers touched
- [ ] `libs/shared`: `schoolRamp`, with a contrast-based content colour. `getContentColor` and `darkVariant` are replaced and their callers updated.
- [ ] `apps/web-dashboard`: `core/school-theme.service.ts`, `styles.css` (the action variables, `.app-school-band`, `.app-school-hover`), and `core/sidebar.ts` `SchoolCrest`.
- [ ] `apps/mobile`: `core/school-branding.ts`, `styles.css`, and any large fills the search finds.
- [ ] `apps/web-admin`: only if it uses the replaced helpers.
- [ ] Tests:
  - `libs/shared` unit tests for 8 sample colours: pale yellow, a mid blue, navy, grey, pure red, a green that already passes, white and black. They check the floors, that the hue is kept, that a passing colour is kept exactly, and that the content colour passes.
  - Unit tests for both branding services.
  - Playwright, tagged `@FR-DSG-001.5` and `@BR-DSG-001.3`:
    - mobile: with Colegio Norte E2E chosen, the computed action colour meets 4.5:1 on the page in light and dark;
    - web: the sidebar monogram tile's background is not the raw school colour, and white text on it is at least 4.5:1.

## Out of scope for this slice
- Letting schools pick a colour from a curated set (a school-settings change).
- Course colours (S01 tuned them).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Screenshots, light and dark, of a school with a pale colour and one with a strong colour, checked by the owner
- [ ] FRD slice table + `capabilities.md` updated
