# ACA-003-S05 — Find an assignment by key

| | |
|---|---|
| **FRD** | [ACA-003](../frd/ACA-003-assignment-keys-and-mentions.md) |
| **Implements** | FR-ACA-003.4, .5; BR-ACA-003.6, .7 |
| **Status** | Ready |
| **Branch** | `claude/inspiring-mendel-7zc8eb` (added to PR #200 with S01–S04) |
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
- [ ] **Prisma:** none.
- [ ] **Nest:** `GET /v1/assignments` `search` also matches `key` (prefix, case-insensitive); unit test.
- [ ] **OpenAPI:** `bun run openapi` if the contract changes (likely no diff).
- [ ] **Angular:**
  - `core/command-palette.ts`: new `assignments` kind (`TITLES`, `ORDER` after courses, `ICONS`), fetching from `mentionable` and mapping to options. It is gated on `VIEW_ASSIGNMENTS` and keeps the per-kind error state. Exact-key ranking is done client-side.
  - `assignments/assignments.ts`: key in `search`, the new placeholder, and the line outside the week.
- [ ] **Tests:**
  - Web unit: palette (kind gated by permission, mapping, exact key first, error isolated), list (key search, the line outside the week).
  - Nest unit: list search by key.
  - Playwright `@FR-ACA-003.4`, `@FR-ACA-003.5`: the teacher finds by key in the list; the teacher opens by key from ⌘K; staff get no Asignaciones group.

## Out of scope for this slice
- Students and parents in ⌘K (the palette is staff-only by design, DSG-001).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
