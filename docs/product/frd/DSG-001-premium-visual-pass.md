# DSG-001 — A more premium look

| | |
|---|---|
| **Status** | In build |
| **Context** | DSG — Design system (see [capabilities](../capabilities.md#dsg-design-system)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-05 |
| **Related** | Design review of web-dashboard and the family app, 2026-12-05 · Tokens: `libs/ui/src/styles/theme.css` · School colours: `libs/shared/src/lib/school-colors.ts`, `apps/web-dashboard/src/app/core/school-theme.service.ts`, `apps/mobile/src/app/core/school-branding.ts` · Brand system: [Skooltrak brand](https://claude.ai/artifact/RQXcMiWa88ZKmxoC8dSJaS) · Screens: [MOB-003](MOB-003-family-mobile-experience.md), [HOM-001](HOM-001-persona-home-dashboards.md), [ACA-001](ACA-001-course-experience.md) |

## 1. Problem & outcome
The token system is sound: there are semantic layers, contrast floors and a real dark theme, and no raw palette classes in templates. But the values are mostly stock Tailwind. Track Blue is blue-700, Runner Orange is orange-500, the four status colours are Tailwind's 700 shades and the eight course colours are Tailwind 700s. The screens also carry more words and boxes than they need. Every row repeats "Child · School", alerts end in a separate "Ver …" link, summary numbers sit in outlined boxes, and the course header lists every class time. A school's raw colour floods whole headers. The result reads as competent but templated.

When this ships, guardians, teachers and staff see the same product with a palette of its own, numbers that line up, quieter rows and native-feeling structure on the phone. No feature changes.

**Success metric:** in a side-by-side review of the main screens (Inicio, a course, Mensajes, the web home and a table), the owner and two pilot-school users prefer the new version. No contrast floor in `libs/ui` regresses.

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Every signed-in user (guardian, teacher, student, staff) | See the tuned look | none (visual only) | — |
| Staff using the web app | Open the command palette (S09) and reach only what they may already open | the permission of each result's page | own organization |

## 3. Functional requirements
- **FR-DSG-001.1** — Every user sees one tuned palette in both apps. Track Blue, Runner Orange, the status colours (info, success, warning, error) and the eight course colours are defined in OKLCH around the brand hues, not copied from Tailwind. The course colours share one lightness band and the hued ones one chroma band (SLATE stays neutral), so no course looks louder than another.
- **FR-DSG-001.2** — In the dark theme, status colours are calmer: lower chroma than in the light theme, and status icons sit on a tinted tile instead of being drawn in the full colour.
- **FR-DSG-001.3** — Numbers line up. Grades, averages, money, times, dates in lists and counts use tabular figures.
- **FR-DSG-001.4** — Labels are written in sentence case. Labels, legends, calendar weekday headers and section names are not set in tracked capitals.
- **FR-DSG-001.5** — A school's colour is used as a ramp of shades derived from it, not as one raw value. Large fills (course and school headers) use a deep shade, highlights use a light tint, and text and actions use the shade that reads on the surface.
- **FR-DSG-001.6** — On Inicio, a guardian's alert row is the link (no separate "Ver …" line). Each alert is at most three lines, and the child appears as a small avatar instead of a "Child · School" line. The school's name appears only when the guardian has children in more than one school.
- **FR-DSG-001.7** — A guardian switches children with a row of avatars: photo when there is one, initials otherwise. The chosen child has a ring, and a child with alerts has a dot. The row never cuts a child off mid-card.
- **FR-DSG-001.8** — A course page opens with a summary header: the course name, a schedule summary (days and times, e.g. "Lun a Vie · 7:30 a. m.", as on Cursos) and a link to Horario, on a deep shade of the course colour. The teacher card shows the teacher's photo when there is one.
- **FR-DSG-001.9** — A course's summary numbers (Promedio, Asistencia, Entregas) sit in one row without boxes. An empty value says why, e.g. "sin registros".
- **FR-DSG-001.10** — Lists in the family app are inset grouped sections (rounded, on the page background), as in iOS. In a row, the status is the chip and the kind of work is the icon or the small text, never a second chip.
- **FR-DSG-001.11** — In web tables, number columns are right-aligned, rows are dense (14 px) and a status shows as a dot plus text.
- **FR-DSG-001.12** — Web page headers have one title and at most one primary action. Other actions move to a menu or into the page.
- **FR-DSG-001.13** — Staff open a command palette with ⌘K / Ctrl K to jump to a student, a course, a group or a page.

## 4. Business rules
- **BR-DSG-001.1** — Contrast floors hold for every tuned value in both themes: body and status text ≥ 4.5:1 on every surface and on its own tint; control borders and icons ≥ 3:1; white text on a course colour ≥ 4.5:1 and the white cover icon ≥ 3:1. A value that misses a floor fails the `libs/ui` token spec, and the slice can't merge.
- **BR-DSG-001.2** — Stored values don't change. Course colours keep their keys (`CourseColor`: INDIGO … GREEN) and schools keep their hex colours. Only the shades drawn from them change, so no migration is needed.
- **BR-DSG-001.3** — A school's raw colour is never a large fill. When no step of its ramp meets BR .1 against white text, the header uses the nearest step that does.
- **BR-DSG-001.4** — Templates use tokens only (existing rule in `docs/product/README.md`). New values go in `theme.css` and are never hard-coded in a component.
- **BR-DSG-001.5** — The command palette lists only what the user may open. Each result is filtered by the user's organization and by the permission of the page it leads to. Results never reveal records of another organization.
- **BR-DSG-001.6** — Motion and reduce-motion behaviour are unchanged (MOB-001 S08–S11).

## 5. Data
- Entities touched: none for S01–S08 and S10–S12. S09 (command palette) reads `Student`, `Course`, `ClassGroup` through existing services.
- Tenancy: unchanged; S09 filters by `organizationId` and by permission (BR .5).
- Audit: none.

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| — | S01–S12 are client-only | — | .1–.12 |
| `GET /api/v1/search?q=` (S09, to be confirmed) | Command palette results | per result type, as in BR .5 | .13 |

## 7. UX
- Entry points: every screen; the tokens reach both apps through `libs/ui`.
- States: unchanged, but skeletons follow the new row shapes (S06, S10).
- Design-system components touched: tokens in `theme.css`, `stat-card`, `meter`, `badge`, `chip`, `course-cover`, `month-calendar`, `table`, `page-header`; mobile: `attention-list`, `child-switcher`, `course-detail`, `work-agenda`.
- References: Things 3 (calm list rows and day groups), Apple Health and Fitness (numbers without boxes), Monzo and Revolut (one-line alerts where the row is the action), Apple Family Sharing (avatar switcher), Stripe Dashboard and Linear (tables, page headers, ⌘K).

## 8. Non-functional
- Accessibility: BR .1. The avatar switcher keeps a text name for screen readers, and the alert dot has a text equivalent ("2 alertas").
- Performance: no new fonts; tabular figures come from the existing faces.
- i18n: Spanish copy unchanged except where a slice says so.
- Both themes, both apps; the school's branding keeps working (FR .5).

## 9. Out of scope
- New typefaces, illustrations or a logo change.
- Changes to the brand's neutrals (Night, Mist, Paper), which are already tuned.
- New features. Each slice changes how existing screens look and read.

## 10. Open questions
- [x] May the brand's own colours move? **Yes** (2026-12-05): tune Track Blue and Runner Orange off the Tailwind values, keep their hue families, and update the brand-system page.
- [x] May course colours be retuned in place? **Yes** (2026-12-05): the keys stay, and every course takes the tuned shade.
- [x] S09: one search endpoint or the existing list endpoints per type? *Decided 2026-12-06: reuse the existing list endpoints (their organization and role scoping), no new endpoint. Admins, teachers and office staff get the palette.*
- [x] Does the ramp reach the web too? **Yes**: the helper is shared, so S02 applies it in both apps. (Course headers already use the tuned course colours from S01.)

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [DSG-001-S01](../slices/DSG-001-S01-tuned-palette.md) | A palette of our own, numbers that line up | .1 .2 .3 .4 · BR .1 .2 .4 | Done |
| [DSG-001-S02](../slices/DSG-001-S02-school-ramp.md) | School colours as a ramp | .5 · BR .3 | Done |
| [DSG-001-S03](../slices/DSG-001-S03-quiet-alerts.md) | Inicio: quiet alerts with child avatars | .6 | Done |
| [DSG-001-S04](../slices/DSG-001-S04-avatar-switcher.md) | Choose a child by avatar | .7 | Done |
| [DSG-001-S05](../slices/DSG-001-S05-course-summary.md) | A course page that summarises (header, teacher photo, unboxed numbers) | .8 .9 | Done |
| [DSG-001-S06](../slices/DSG-001-S06-inset-lists.md) | Inset grouped lists, one chip per row (family app) | .10 | Done |
| [DSG-001-S07](../slices/DSG-001-S07-web-tables.md) | Web tables that read like Stripe's | .11 | Done |
| [DSG-001-S08](../slices/DSG-001-S08-page-headers.md) | One title, one action (web page headers) | .12 | Done |
| [DSG-001-S09](../slices/DSG-001-S09-command-palette.md) | ⌘K command palette | .13 · BR .5 | In progress |
