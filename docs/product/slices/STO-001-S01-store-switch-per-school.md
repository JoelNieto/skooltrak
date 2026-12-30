# STO-001-S01 — Store switch per school

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.1, .2, .3 · BR-STO-001.1, .2, .3, .7 |
| **Status** | Done |
| **Branch** | `feat/STO-001-S01-store-switch-per-school` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a school admin I open *Tiendas*, see which of my schools has a store and in what state, and switch a school's store on or off. Families only see *Tienda* where it is on and open."

## Decisions taken in this slice
- New enum `StoreStatus { OFF DRAFT OPEN PAUSED }` and a `StoreSettings` table with only `schoolId @unique`, `status` and timestamps. The other settings fields arrive in S02. No row means `OFF`.
- Data migration (Q1, decided 2026-12-09): a school with a `slug` and at least one active product gets a row with `OPEN`; every other school gets nothing (`OFF`).
- `PAUSED` exists in the enum but can't be set until S02. In this slice, turning a store on goes to `DRAFT`, and a `DRAFT` store is opened by an admin with an *Abrir* button on its *Tiendas* row (the assistant replaces this in S02).
- The admin sidebar *Tienda* item goes to `/store/manage` (*Tiendas*). The per-school back office stays at `/store/:slug/admin` until S04/S05 move it to `/store/manage/:schoolId/…`.
- The buyer *Tienda* item shows only when the current school's store is `OPEN` (or `PAUSED`). The current-school payload gains `storeStatus`.
- Built as decided, plus these calls taken while building:
  - `storeStatus` rides on `GET /v1/schools` (the list the sidebar loads and the current school comes from), which now answers oldest school first so the first school of an organization stays the first.
  - The store's `public` endpoints (directory, by-link, catalog) are no longer anonymous: BR .3 needs the caller's organization, and only the signed-in dashboard uses them. A link that doesn't resolve answers `404 Tienda no disponible.` (it was `Escuela no encontrada.`).
  - A school of another organization answers `403` on the buyer endpoints too (before, the catalog answered an empty list), as `ensureSchoolInOrg` does.
  - The link `manage` is reserved (`RESERVED_SLUGS` in the schools service): a school asking for it gets `manage-1`.
  - The sidebar keeps one *Tienda* item: admins (`MANAGE_STORE`) go to `/store/manage`; the per-school back office is reached from the *Administrar* button on the row. The separate *Administrar tienda* item is gone. The cart count is only fetched where the store is visible to the family.
  - The store layout shows *"Esta tienda no está disponible."* when the link doesn't resolve, except under `orders`, which stay reachable whatever the store's status (BR .2).
  - The statuses `OFF` and `PAUSED` stay settable only through the switch (`OFF`) and, from S02, pause; `POST …/status` accepts `DRAFT → OPEN` only.

## Acceptance criteria
```gherkin
@FR-STO-001.1
Given I am the admin of an organization with "Colegio E2E" (store Abierta) and "Colegio E2E Anexo" (no store)
When I open Tiendas
Then I see "Colegio E2E" as "Abierta" with its link and "Colegio E2E Anexo" as "Apagada"

@FR-STO-001.2
When I switch on the store of "Colegio E2E Anexo"
Then it shows as "Borrador"
And when I choose "Abrir" it shows as "Abierta"

@FR-STO-001.2
Given "Colegio E2E" has 1 open order
When I switch its store off
Then I am asked "¿Apagar la tienda de Colegio E2E?" with "1 pedidos abiertos siguen en el back office"
And when I confirm it shows as "Apagada"

@FR-STO-001.3
Given the store of "Colegio E2E" is Apagada
When the guardian opens the dashboard
Then the sidebar has no "Tienda"
And opening /store/<its link> shows "Esta tienda no está disponible."
And the store directory doesn't list "Colegio E2E"

@FR-STO-001.3
Given the store of "Colegio E2E" is Apagada and the guardian had an open order there
When the guardian opens that order
Then they still see it

@FR-STO-001.1
Given I am the staff member or a teacher
Then calling the Tiendas or switch endpoints answers 403
And an admin of another organization gets 403 switching a store of "Colegio E2E"
```

Unit tests cover the rest: `DRAFT`/`OFF` catalog, cart and checkout answer `404 Tienda no disponible.` for buyers and work for admins (preview); the directory and by-link lookup only return the caller's organization's `OPEN`/`PAUSED` stores; switching off keeps products and orders, and switching on again returns `DRAFT`; invalid transitions answer `409 Cambio de estado no permitido.`

## Layers touched
- [x] Prisma migration: `StoreStatus` enum, `store_settings` (`schoolId`, `status`, timestamps), data migration (Q1: slug + active product → `OPEN`).
- [x] Nest `store`: `StoreManageController` with `GET manage/schools` and `PUT manage/schools/:schoolId/enabled` (+ `POST …/status` for *Abrir* only), `@RequirePermissions(MANAGE_STORE)`, org filter. Store-status check on every buyer endpoint (BR .2). `StorePublicService` scoped to the caller's organization and to visible stores (BR .3). Order reads ignore the store's status.
- [x] Current-school payload: `storeStatus`.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular: `/store/manage` *Tiendas* page (table, `role="switch"`, confirmation dialog, *Abrir* on draft rows). `nav-pages.ts` shows buyer *Tienda* only for `OPEN`/`PAUSED`, and points admin *Tienda* to `/store/manage`. The catalog route shows *"Esta tienda no está disponible."* on 404.
- [x] e2e data: give "Colegio E2E" a slug, an open store, one product and one open order by the guardian, and add a second school of the same organization, "Colegio E2E Anexo", without a store (check it doesn't change other specs' counts), in `fixtures.ts` + `prepare-db.ts`.
- [x] Tests: Nest unit (BR .1–.3, .7, cross-tenant refusal), Playwright `apps/web-dashboard-e2e/src/store/store-switch.spec.ts` tagged `@FR-STO-001.1`–`.3`.

## Out of scope for this slice
- The activation assistant, the empty state, pause, settings and the link editor (S02).
- Managers (S03). Until then only admins see *Tiendas*.
- Any change to the back office or the storefront's look.

## Done checklist
- [x] Acceptance criteria pass (`store-switch.spec.ts`, 8/8 in #257)
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
