# DSG-001-S01 — A palette of our own, numbers that line up

| | |
|---|---|
| **FRD** | [DSG-001](../frd/DSG-001-premium-visual-pass.md) |
| **Implements** | FR-DSG-001.1, .2, .3, .4 · BR-DSG-001.1, .2, .4 |
| **Status** | Done |
| **Branch** | `feat/DSG-001-S01-tuned-palette` |
| **Estimate** | 2–3 days |
| **Source** | Design review, 2026-12-05 (*decided: brand colours may move within their hue families; course colours retuned in place*) |

## User-visible outcome
"Skooltrak looks like itself: the blue, the orange, the status colours and the course colours are its own, numbers line up in columns, and labels read as sentences, on the web and on the phone, in light and dark."

## What changes (all in tokens and shared components; no screen layout changes)
- **Brand primitives** in `libs/ui/src/styles/theme.css`, redefined in OKLCH within their hue families and moved off the Tailwind values:
  - Track Blue, light and dark (`--ui-p-track-blue`, `--ui-p-track-blue-dark`);
  - Runner Orange and its text shades (`--ui-p-runner-orange`, `--ui-p-runner-text`, `--ui-p-runner-text-dark`).
- **Status colours** (info, success, warning, error) in both DaisyUI themes, as one family:
  - in the light theme, the same lightness and similar chroma;
  - in the dark theme, lower chroma than the light theme (FR .2);
  - warning stays yellow, so it never reads as Runner Orange.
- **Course colours** (`--color-course-*`, eight keys): one lightness and chroma band in OKLCH, the hues spread evenly; SLATE stays a low-chroma neutral at the same lightness. The keys and their `-content` pairs stay (BR .2).
- **Dark-theme status icons** (FR .2): the icon tiles in the attention list (mobile) and the alert components (`libs/ui` `alert`, `badge`) use a tint of the status colour with the icon in the calmer shade, instead of the full colour.
- **Tabular figures** (FR .3):
  - a `type-num` utility (`font-variant-numeric: tabular-nums`) in `theme.css`;
  - applied in `stat-card` (value), `meter`, `badge` counts, table number cells (`table`, `table-panel`), `month-calendar` dates;
  - in the mobile app: KPI tiles, grades, money and times in the Tareas agenda, attention rows, Notas and Horario;
  - the existing ad-hoc `tabular-nums` uses switch to `type-num`.
- **Sentence-case labels** (FR .4): `uppercase` with tracking is removed at these sites:
  - `libs/ui`: `stat-card`, `month-calendar`;
  - `web-dashboard`: `core/sidebar`, `admin/admin`, `admin/components/admin-settings-rail`, `assignments/assignment`, `parent/parent-pay`;
  - `web-admin`: `core/sidebar`, `organizations/organizations-form`.
  
  Calendar weekday headers become short sentence-case names ("lun", "mar"…).
- **Brand-system page**: the owner updates the Skooltrak brand artifact with the new values (not code; tracked in the Done checklist).

## Acceptance criteria
```gherkin
Scenario: Tuned values pass the contrast floors in both themes @FR-DSG-001.1 @BR-DSG-001.1
  Given the tokens in libs/ui theme.css
  When the token spec computes contrast for every ink, status and course colour on every surface, light and dark
  Then every text and status colour is at least 4.5:1, every control border and icon at least 3:1
  And white text on each course colour is at least 4.5:1

Scenario: The palette is our own @FR-DSG-001.1
  Given the token spec
  Then Track Blue, Runner Orange, the four status colours and the eight course colours differ from Tailwind's default palette values
  And the eight course colours lie within 0.03 of each other in OKLCH lightness, and the seven hued ones (all but SLATE) within 0.03 in chroma

Scenario: Dark statuses are calmer @FR-DSG-001.2
  Given the dark theme
  Then each status colour has lower OKLCH chroma than its light-theme counterpart
  And an alert's icon on Inicio sits on a tinted tile rather than drawn in the full status colour

Scenario: Numbers line up @FR-DSG-001.3
  Given Paula opens a course in the family app, and a teacher opens the web home
  Then the course's average, the money in an alert, the due times in Tareas and the web stat card values use tabular figures

Scenario: Labels read as sentences @FR-DSG-001.4
  Given the main screens of both apps (web home, sidebar, an assignment, admin settings; Inicio, a course, Más)
  Then no label, legend or calendar header is set in uppercase

Scenario: Courses keep their colour names @BR-DSG-001.2
  Given a course stored with colour TEAL
  Then it shows the tuned teal shade in both apps, with no data migration
```

## Layers touched
- [ ] Prisma migration: none (BR .2).
- [ ] Nest: none.
- [ ] OpenAPI: none.
- [ ] `libs/ui`:
  - `styles/theme.css`: primitives, both DaisyUI themes, course colours, the `type-num` utility;
  - `stat-card`, `meter`, `badge`, `alert`, `table`, `table-panel`, `month-calendar`, `chip`.
- [ ] `apps/web-dashboard`, `apps/web-admin`: the uppercase sites above, and existing `tabular-nums` uses switch to `type-num`.
- [ ] `apps/mobile`: attention icon tiles (`home/attention-list.ts`), `type-num` on numbers (Inicio, course detail, Tareas, Notas, Horario).
- [ ] Tests:
  - `libs/ui` token spec, extending the existing course-colour contrast spec: floors in both themes (BR .1), off-Tailwind values and the course-colour band (FR .1), dark chroma lower than light (FR .2);
  - Playwright, tagged `@FR-DSG-001.3` / `@FR-DSG-001.4`: computed `font-variant-numeric` on number elements, and no `text-transform: uppercase` on the listed screens, for the web and mobile projects.

## Out of scope for this slice
- School colour ramps and course headers (S02, S05).
- Any layout or copy change other than sentence case.
- Neutrals (Night, Mist, Paper), already tuned.

## Done checklist
- [x] Acceptance criteria pass
- [x] Contrast spec green in both themes; screenshots of Inicio, a course, the web home and a table in light and dark checked by the owner
- [ ] Brand-system page updated with the new values (owner, outside the repo)
- [x] FRD slice table + `capabilities.md` updated
