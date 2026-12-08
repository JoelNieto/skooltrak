# ACA-003-S05 — Find an assignment by key

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.4, .5; BR-ACA-003.6, .7 |
| **Status** | In progress: built, awaiting review (missed #200, which merged at S04; to ship in a follow-up PR) |
| **Branch** | `claude/inspiring-mendel-7zc8eb`  |
| **Estimate** | 1 day |
| **Depends on** | [ACA-003-S01](ACA-003-S01-assignment-keys.md) (by-key lookup) · [ACA-003-S03](ACA-003-S03-mention-suggestions.md) (`GET /assignments/mentionable`) · [DSG-001-S09](DSG-001-S09-command-palette.md) (⌘K) |

## User-visible outcome
"As a teacher, someone says *MAT7-12* and I press ⌘K, type it, and land on the assignment. In *Asignaciones* I can also type a key in the search box."

## Acceptance criteria
```gherkin
Scenario: the Asignaciones search matches keys @FR-ACA-003.4
  Given the week shown in Asignaciones holds "MAT7-12 · Guía 4: fracciones"
  When teacher T types "mat7-1" in "Buscar por título, clave, curso o profesor"
  Then the rows whose key starts with "MAT7-1" are listed

Scenario: a key outside the week @FR-ACA-003.4
  Given "MAT7-3" is dated in another week
  When T types "MAT7-3" in the search box
  Then the table is empty and a line reads "MAT7-3 no está en esta semana" with the link "Abrir MAT7-3"
  And the link opens /assignments/MAT7-3

Scenario: ⌘K finds an assignment by key @FR-ACA-003.5
  When T opens the palette and types "mat7-12"
  Then the group "Asignaciones" lists "Guía 4: fracciones" with the context "MAT7-12 · Matemáticas 7°" first
  And Enter opens /assignments/MAT7-12

Scenario: ⌘K finds an assignment by title @FR-ACA-003.5
  When T types "fracciones"
  Then "Guía 4: fracciones" is listed under "Asignaciones"

Scenario: only what the caller may see @FR-ACA-003.5
  Given an assignment of another organization has the key "MAT7-12"
  Then it is never listed
  And office staff (no VIEW_ASSIGNMENTS) get no "Asignaciones" group in the palette
```

## Decisions
- **⌘K uses `GET /v1/assignments/mentionable`** (S03), without context, with `search` = the query. It already gives the right visibility, key-prefix and title matching (case- and accent-insensitive), and a cap. The palette shows at most 5 results, like its other kinds. When the query is a full key (`KEY_PATTERN`), the matching row comes first. No new endpoint.
- **Who gets the kind:** the palette is offered to admins, teachers and staff (`PALETTE_ROLES`). The `assignments` kind is added only for callers with `VIEW_ASSIGNMENTS`, so staff don't get it.
- **Row:** label = title; context = `KEY · course`; icon as the sidebar's *Asignaciones*; link `/assignments/{KEY}`.
- **Asignaciones list:** the search is client-side over the loaded week, so the key is added to the searched fields and the placeholder becomes *"Buscar por título, clave, curso o profesor"*. A full key that matches no row of the week shows the *"no está en esta semana"* line, with a link that S01's route resolves. If the key doesn't exist, that page shows *"Asignación no encontrada"*.
- **Org-wide `GET /v1/assignments?search=`:** also matches the key (prefix, case-insensitive) for consistency.

## Layers touched
- [x] **Prisma:** none.
- [x] **Nest:** `GET /v1/assignments` `search` also matches `key` (prefix, case-insensitive); unit test.
- [x] **OpenAPI:** `bun run openapi` if the contract changes (likely no diff).
- [x] **Angular:**
  - `core/command-palette.ts`: new `assignments` kind (`TITLES`, `ORDER` after courses, `ICONS`), fetching from `mentionable` and mapping to options. It is gated on `VIEW_ASSIGNMENTS` and keeps the per-kind error state. Exact-key ranking is done client-side.
  - `assignments/assignments.ts`: key in `search`, the new placeholder, and the line outside the week.
- [x] **Tests:**
  - Web unit: palette (kind gated by permission, mapping, exact key first, error isolated), list (key search, the line outside the week).
  - Nest unit: list search by key.
  - Playwright `@FR-ACA-003.4`, `@FR-ACA-003.5`: the teacher finds by key in the list; the teacher opens by key from ⌘K; staff get no Asignaciones group.

## Build notes
- **`GET /v1/assignments` had no `search`** (the FRD table said "also matches key", but the endpoint took no query). It now takes an optional `search`: the key starts with it or the title contains it, case-insensitively, leading `#` ignored, always inside the caller's organization. Nothing in the web app calls it yet (the *Asignaciones* page uses `dates/by-school`); it is there for consistency and tested in `assignments.service.spec.ts`. `bun run openapi` regenerated the dashboard client (one new optional param; no caller of `assignmentsControllerFindAll`).
- **Palette:** `assignments` is a fourth `SearchKind` (order: pages, students, courses, assignments, groups; icon `bookmark`, the sidebar's). `#search` now takes a `request(term) => Observable<T[]>` and maps and caps (5) itself, so the paginated kinds go through `#page(path)` (`res.data`) and `assignments` reads the plain array of `GET /api/v1/assignments/mentionable?search=` (no context params, no `pageSize`: the endpoint caps at 8 and the palette trims to 5). `exactKeyFirst` moves the assignment whose key equals the query (when it matches `KEY_PATTERN`, any case) to the front before the cut. Gate: `Auth.hasPermission('VIEW_ASSIGNMENTS')` (admins pass, as in the sidebar), so office staff get no group and no request. A failure shows "No se pudo buscar en Asignaciones" without touching the other groups.
- **List:** `KEY_PATTERN` now lives in `assignments/assignment-key.ts` (was private to `assignment.ts`). The key is a searched field of `clientRows` (which matches by substring, as for every field: `mat7-1` also finds a title that contains it, and `at7-3` finds `MAT7-3`; the slice's "starts with" holds for every key typed from its start). The line "{KEY} no está en esta semana" with "Abrir {KEY}" (`uiAlert`, `data-testid="key-outside-week"`) shows once the week has loaded when the trimmed search is a full key and **no row of the week has exactly that key** (so it also shows next to other rows whose key merely contains it, such as `MAT7-30` for `MAT7-3`). The link uses the upper-case key; `/assignments/{KEY}` resolves it (S01) or shows "Asignación no encontrada".
- **Tests:** web `command-palette.spec.ts` (kind gating including staff without a request, mapping, exact key first, cap 5, failure isolation both ways) and `assignments.spec.ts` (placeholder, key search in any case, the line, not shown for partial keys, free text or while loading); Nest `assignments.service.spec.ts` (search by key prefix or title, scoped to the organization) and `assignment-access.spec.ts` (the controller passes `search`); Playwright `courses/assignment-find.spec.ts` (`@FR-ACA-003.4`, `@FR-ACA-003.5`, in the `chromium` project: it is read-only). The list spec reads the keys the current week shows, because the seeded due dates are relative to today, and goes to the next week to get a key that is not in the one shown. Another organization's `MAT7-12` is never listed: `mentionable` applies the reader rule (S03's Nest tests cover other organizations; the e2e database has one).

## Out of scope for this slice
- Students and parents in ⌘K (the palette is staff-only by design, DSG-001).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
