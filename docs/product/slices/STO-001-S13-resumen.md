# STO-001-S13 — Resumen

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.9 (all but the family-account amount) · BR .18 (low stock) · FRD §7 (managers land on Resumen) |
| **Status** | Done |
| **Branch** | `feat/STO-001-S13-resumen` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a store manager or admin, when I open a store I land on its **Resumen**. At a glance I see what to prepare, what is ready, this month's sales, the oldest open orders with a button to move each one on, the sizes running out, and this month's best sellers."

## Decisions taken in this slice
- **Origin.** Split from S04 on 2026-12-10 (see [S04](STO-001-S04-orders-board.md)). It is built right after S04.
- **Sales count every order that isn't cancelled (decided 2026-12-10).**
  - *Ventas del mes* is the sum of `total` and the count of this month's orders whose status isn't `CANCELLED`.
  - A subline says *"{n} pagados"* (`paymentStatus PAID`).
  - Card payment is still a mock, so "paid only" would show almost nothing before S09.
- **No family-account tile (decided 2026-12-10).** The FRD's *"saldo pendiente en cuentas familiares"* tile, its link to Finanzas and its admin-only gate move to **S09**, which creates the store charges. S13 shows no placeholder.
- **One calendar for the store: the school's.**
  - *This month* runs from the 1st at 00:00 to now, in the school's `timezone`. *Yesterday* starts at the school's local midnight one day back.
  - The timezone helpers come from `home/home-time.ts` (`localMidnight`, `schoolLocalTime`), as the admin home does. No new date code.
  - `listSchools`' *orders this month* (Tiendas) moves from the UTC month to the same school month, so the two pages agree.
- **Endpoint.** `GET /api/v1/store/manage/schools/:schoolId/summary` (FRD §6).
  - It sits behind `MANAGE_STORE` or `OPERATE_STORE` plus `assertCanOperate` for that school (BR .8). A manager of another school gets `403 No eres encargado de esta tienda.`
  - It answers for every store status except `OFF`. An `OFF` store answers `409 La tienda está apagada.` (the existing `STORE_OFF` message), and the page shows S01's empty state instead.
  - It returns `currencyCode` and the parts below.
- **The tiles.** Four tiles, built with `lib-stat-card` from `libs/ui`:

  | Tile | Value | Subline |
  |---|---|---|
  | *Por preparar* | orders in *Nuevo* (`PENDING`, `CONFIRMED`) plus *Preparando* (`PROCESSING`) | *"{n} nuevos desde ayer"*: orders still in *Nuevo* placed since yesterday's local midnight |
  | *Listos para retirar* | orders in `READY` | none until S08 adds classroom delivery; then *"{n} van a salones"* |
  | *Ventas del mes* | the sum of totals, in the school's currency | *"{n} pedidos · {m} pagados"* |
  | *Entregados hoy* | orders delivered on today's school day | none |

  *Por preparar*, *Listos* and *Entregados hoy* link to Pedidos, whose board shows all four columns at once. *Ventas* has no link.
- **Oldest open orders.** This lists the 5 oldest open orders (*Nuevo*, *Preparando*, *Listo*), oldest first.
  - Each row shows the number, the buyer, its age (*"hace 3 días"*), its status pill and the total.
  - Each row has its one forward step (*Empezar a preparar*, *Marcar listo*, *Marcar entregado*). The step calls S04's `PATCH admin/orders/status` unchanged, and the summary then refreshes.
  - Each row carries `actions` from S04's `orderActions`. Undo and cancel stay on the board.
  - Clicking the number opens S04's order panel. *Ver todos* opens Pedidos.
  - With no open orders: *"No hay pedidos pendientes."*
- **Low stock (BR .18).** This lists each **size** with 0–5 units left, for products a buyer can see. A buyer can see a product when it is `active` and its category is null or `active`; this is the rule `missingToOpen` uses.
  - *Agotado* (0) sizes come first, then by fewest units, then by product name. The list shows up to 8 rows, plus *Ver productos* when there are more.
  - A row shows the product, the size, the units (*"Agotado"* or *"Quedan 3"*), and a pill:
    - red with a word (*Agotado*) for 0;
    - amber with a word (*Poco inventario*) for 1–5;
    - never colour alone (FRD §8).
  - *Ver productos* opens today's products page until S05 redesigns it.
  - With nothing low: *"Todo el inventario está bien."*
- **Best sellers.** These are the top 5 **products** by units sold this month, in non-cancelled orders, with units and amount (Σ `quantity × unitPrice`).
  - The grouping is by `productId`, so lines whose variant was deleted still count.
  - The amount is summed in SQL (one `$queryRaw` with `GROUP BY "productId"`), because Prisma's `groupBy` can't multiply.
  - With no sales this month: *"Aún no hay ventas este mes."*
- **Landing.** A store that isn't `OFF` now opens on **Resumen**: `store-manage-entry.ts` navigates to `resumen` instead of `pedidos`. Nothing else changes:
  - a manager of one store still goes through the entry, so lands on Resumen;
  - a manager of several stores, and an admin, still land on Tiendas.
- **Tabs.** `store-office-tabs.ts` becomes **Resumen · Pedidos · Productos · Configuración**.
- **Page behaviour.**
  - Loading shows skeletons. A `403` shows *"No tienes acceso a esta tienda."*, as in S03.
  - The page refreshes when the window regains focus, like the board.
  - A draft store shows S02's *Borrador* banner above the tiles.
- **Performance (FRD §8).** All the counts in one request come from a few indexed queries on `[schoolId, status, createdAt]` (S04's index). There are no N+1 queries per product or order.

Built as decided, plus these calls taken while building:
- **Backend files.** `store-summary.ts` holds the pure parts (`schoolStoreRange` for the school's month, today and yesterday; `rankLowStock`), `store-summary.service.ts` the request-scoped service, and `entities/store-summary.entity.ts` the response shape. `StoreManageController` gets `GET schools/:schoolId/summary` and the module registers the service. The access check runs first (`assertCanOperate`, so `403` before anything), then the `OFF` check (`409`).
- **The response is `{ schoolId, schoolName, status, currencyCode, tiles, oldestOpen, lowStock, lowStockMore, bestSellers }`.** `tiles` has `toPrepare`, `newSinceYesterday`, `ready`, `deliveredToday`, `salesTotal`, `salesOrders`, `salesPaid`. Money is a `number` (not a Decimal string). `schoolName` and `status` are extra: the page needs the *Borrador* banner and the heading.
- **Queries: eight in one `Promise.all`.** A `groupBy` on `status` over the open statuses (gives *Por preparar* and *Listos*), a count of *Nuevo* since yesterday, a count of *Entregados hoy*, an `aggregate` (sum and count) and a count of `PAID` for Ventas, the 5 oldest open orders, the low-stock variants and the best-sellers `$queryRaw`. All the order queries sit on `[schoolId, status, createdAt]`.
- **Low stock is ranked in memory.** The database returns every size with 0-5 units of a visible product (a handful per store); `rankLowStock` sorts them (*Agotado*, then fewest units, then product name, then size) and cuts 8. The `lowStockMore` flag drives *Ver productos*.
- **Best sellers tie-break** by amount, then product name. The raw SQL joins `store_products` for the name and counts lines whose `variantId` is null.
- **`listSchools` counts per school.** Each school's month is its own, so the `groupBy` filters with an `OR` of `{ schoolId, createdAt >= that school's month start }`. `store-switch.spec.ts`'s fake of that `groupBy` follows.
- **The page reads two endpoints**: the summary and `storeSettings` (for the store link of *Productos* and *Ver productos*, and the school's name while the summary loads). A `403` on either shows *"No tienes acceso a esta tienda."*. A `409` (or settings saying `OFF`) sends the manager to `/store/manage/:schoolId`, the store entry, which already shows S01's *"Abre la tienda de ..."* empty state, so the empty state isn't built twice.
- **Tiles**: *Por preparar*, *Listos* and *Entregados hoy* are links (`<a>` around `lib-stat-card`) to Pedidos; *Ventas* is a plain block. The singular reads *"1 nuevo desde ayer"* and *"1 pedido · 1 pagado"*.
- **Row age says *"hace 3 días"*.** `timeSince` got a `long` flag for it; the board keeps *"hace 3 d"*. Low-stock rows use `uiStatus` (a dot plus the word *Agotado* or *Poco inventario*) next to the units text.
- **The order panel is reused as is** (`app-store-order-panel`): opening it from a number, and a change inside it reloads the summary.
- **e2e seed.** *Polo E2E* M has 3 units; *Gorra E2E* (Única, 0) and *Bufanda E2E* (inactive, 0) are new. T-0003 *Preparando*, T-0004 *Listo*, T-0005 *Entregado* (today, paid) and T-0006 *Cancelado* are the parent's, each with one Polo E2E, created in number order, so T-0001 is the oldest open order; `orderSequence` is 6. That makes 4 open orders (the *"4 pedidos abiertos"* of `store-switch.spec.ts`, which also picks the open order by status instead of position). Specs that land on Resumen: `store-managers.after.spec.ts` and `store-orders.after.spec.ts` (which then opens Pedidos by its tab).
- **`store-summary.after.spec.ts` resets what earlier specs left.** The managers and orders specs place orders of their own, so `beforeAll` cancels every order beyond number 6 (stock goes back) and sets Polo E2E M to 3 units through the products API; `afterAll` puts T-0001 back to *Nuevo* and removes Sofía as a manager. The checks therefore match the acceptance numbers: 3, 1, 5 orders and 1.

## Acceptance criteria
```gherkin
@FR-STO-001.9
Given "Sofía Secretaría" manages "Colegio E2E" only
And it has 2 orders Nuevo, 1 Preparando, 1 Listo and 1 Entregado today, and 1 cancelled order this month
When she opens Tienda
Then she lands on Resumen of "Colegio E2E"
And "Por preparar" shows 3
And "Listos para retirar" shows 1
And "Ventas del mes" shows the total of the 5 orders that aren't cancelled, with "5 pedidos"
And "Entregados hoy" shows 1

@FR-STO-001.9
Given the oldest open order is T-0001, Nuevo
When she chooses "Empezar a preparar" on its row in Resumen
Then T-0001 shows "Preparando" and "Por preparar" still shows 3

@FR-STO-001.9 @BR-STO-001.18
Given "Polo E2E" size M has 3 units and "Gorra E2E" size Única has 0
Then "Poco inventario" lists "Gorra E2E · Única · Agotado" first, then "Polo E2E · M · Quedan 3"
And a hidden product with 0 units isn't listed

@FR-STO-001.9
Then "Más vendidos" lists "Polo E2E" first with its units this month

@FR-STO-001.9
Given "Sofía Secretaría" manages only "Colegio E2E"
Then the summary of "Colegio E2E Anexo" answers 403 for her
```

Unit tests cover the rest:
- **Month and day boundaries** in the school's time zone:
  - an order at 23:30 local on the last day of the month counts in that month, even when UTC says next month;
  - *"desde ayer"* starts at yesterday's local midnight;
  - checked for `America/Panama` and one other time zone.
- **Ventas:**
  - `CANCELLED` orders are left out;
  - `PENDING` unpaid orders count, and *pagados* counts only `PAID`;
  - an order of last month is left out;
  - `listSchools`' *orders this month* gives the same count.
- **Low stock:**
  - 0–5 sizes listed and 6+ left out;
  - inactive products and products in inactive categories left out;
  - ordering is agotado first, then fewest units, then name;
  - capped at 8, with a flag that there are more.
- **Best sellers:** grouped by product, including lines with a deleted variant; cancelled orders left out; top 5 by units; amount = Σ quantity × unit price.
- **Oldest open:** 5 oldest of *Nuevo*, *Preparando* and *Listo*; each carries the right forward action; `DELIVERED` and `CANCELLED` never appear.
- **Access:**
  - a manager of school A gets `403` on school B;
  - an admin of another organization gets `403`;
  - an `OFF` store gives `409`;
  - a buyer without `MANAGE_STORE`/`OPERATE_STORE` gets `403`.

## Layers touched
- [x] Nest `store`: `store-summary.service.ts` (tiles, oldest open with `actions`, low stock, best sellers), `GET manage/schools/:schoolId/summary`, and the school-month alignment in `listSchools`. No migration.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular:
  - the `resumen` route and page (`store-summary-page.ts`) with four `lib-stat-card`s and three lists;
  - the row action reusing `updateStoreOrderStatus`, and clicking a number opening S04's order panel;
  - the tabs with Resumen, and the landing on `resumen`;
  - `stores-page.spec.ts`: the stale test name fixed.
- [x] e2e:
  - `prepare-db.ts` and `fixtures.ts` add a second product *Gorra E2E* (size Única, 0 units) and a hidden product with 0 units, and set *Polo E2E* M to stock 3;
  - they add orders for this month in *Preparando*, *Listo*, *Entregado* (today) and *Cancelado*, keeping T-0001 and T-0002 *Nuevo*, and set `orderSequence` to match;
  - the open-order counts in `store-switch.spec.ts` and the landing in `store-managers.after.spec.ts` and `store-orders.after.spec.ts` follow;
  - new `store-summary.after.spec.ts` runs in a project `after-store-summary` that depends on `after-store-orders`.
- [x] Tests: Nest unit (above), Angular specs for the summary page (tiles, empty states, row action, 403), and Playwright tagged `@FR-STO-001.9`.

## Out of scope for this slice
- The family-account amount and its Finanzas link (**S09**).
- *"{n} van a salones"* under *Listos* (**S08**, built in **S17**).
- Charts, comparisons with last month, and CSV export (FRD §9).
- The *Nuevo* product badge and low-stock badges in the catalog (**S05**, **S07**).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
