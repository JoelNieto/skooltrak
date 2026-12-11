# STO-001-S05 — Products table, visibility and categories

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.12 · BR .20, .11 (hidden product or category not buyable; 409 instead of 403 in the cart), .18 (`firstVisibleAt` for the *Nuevo* badge, stock words) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S05-products-table` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a store manager or admin I open **Productos** in the store's back office. I see every product by category, with its price and the stock of each size (*Agotado* and *Poco inventario* marked). I show or hide each product with a switch, which refuses a product with no price. I filter *Todos / Visibles / Ocultos / Sin inventario*, search, and order, rename, hide or delete categories. Families never see or buy a hidden product, or a product in a hidden category."

## Decisions taken in this slice
- **Split (decided 2026-12-10).** FR .12 plus FR .13 was 4–5 days. S05 is the **table** (FR .12). The **product editor** (FR .13: size presets, +/- stock, photo upload, side panel with stock, sold this year and in open orders) becomes a new slice **STO-001-S14**, built right after S05. The **digital flag and event date** of FR .13 move to **S10**, which issues the ticket codes (BR .17). A digital switch before S10 would sell tickets with no codes. Until S14, *Nuevo producto* and *Editar* open today's form at `/store/:slug/admin/products/new` and `…/:id/edit`.
- **A product with orders can't be deleted (decided 2026-12-10).** `DELETE admin/products/:id` on a product with order lines answers `409 Este producto tiene pedidos; ocúltalo en lugar de borrarlo.` (today the `Restrict` foreign key throws a 500). The row's menu then offers *Ocultar* in its place, and *Eliminar* only shows for products with no orders (the list says `hasOrders`). A product with no orders is deleted as today, after *"¿Eliminar {producto}? No se puede deshacer."*
- **Where it lives.** The table is at `/store/manage/:schoolId/productos` (FRD §7), keyed by `schoolId` like the other back-office pages.
  - The *Productos* tab and Resumen's *Ver productos* point there.
  - `/store/:slug/admin/products` and `/store/:slug/admin/categories` redirect to it. The *Categorías* sheet opens from the categories redirect.
  - `products-admin.ts` and `categories-admin.ts` are removed. The old shell `store-admin.ts` keeps only the editor routes until S14.
- **The table.** Products are grouped under their category in category order (`sortOrder`, then name). *Sin categoría* comes last. A group header shows the category's name, its product count and *Oculta* when the category is hidden. Each row has:
  - the photo (or the `shopping-bag` icon);
  - the name;
  - the price in the school's currency, or *Sin precio* (amber, with the word) when the price is 0;
  - the stock per size as chips: *"M · 3"*, with *Agotado* (red) at 0 and *Poco inventario* (amber) at 1–5, never colour alone (BR .18);
  - the *Visible* switch, a real `input[uiToggle]` with `role="switch"` and a label naming the product;
  - the row menu: *Editar*, *Ocultar*/*Mostrar*, *Eliminar*.

  The row says *"No se ve: la categoría está oculta"* when the product is visible but its category is hidden.
- **Filters and search.** A segmented control (`ui-selector-pill`) with *Todos · Visibles · Ocultos · Sin inventario*, with counts. A search box matches the product name, case- and accent-insensitive in the browser.
  - *Visibles* means a buyer can see the product: it is `active` and its category is null or active. This is the predicate S13's Resumen and `missingToOpen` use.
  - *Ocultos* is the rest.
  - *Sin inventario* means **every** size is at 0, which is the *Agotado* badge of BR .18.

  The filter and search are kept in the URL (`?ver=&q=`), as the table pattern does (`table-query`). The list is one request per page load (`GET admin/products?schoolId=`). A store has tens of products, so there's no server paging.
- **Price before showing (BR .20).** Showing a product with `price <= 0` answers `400 Pon un precio antes de mostrar el producto.` This applies to `PATCH admin/products/:id` with `active: true` and to `POST admin/products` created visible. The switch reverts and the toast shows the message. A product can still be saved hidden with price 0. That is how S06's template creates its products.
- **The *Nuevo* badge date (BR .18).** Migration `…_sto001_product_first_visible`: `StoreProduct.firstVisibleAt DateTime?`.
  - It is set the first time a product becomes visible (created visible, or switched on), and never reset by hiding it again.
  - The backfill sets it to `createdAt` for products that are active today.
  - The badge itself shows in the catalog with S07. S05 only keeps the date right.
- **Not buyable when hidden (BR .11).**
  - The catalog (`storeProducts`, `storeProduct`) leaves out products whose category is hidden, as `storeCategories` already does.
  - Adding or updating a cart line for a hidden product, or a product in a hidden category, answers `409 Producto no disponible.` (403 today).
  - Too little stock in the cart answers `409 Stock insuficiente para: {producto} ({talla})` (403 and *"Stock insuficiente."* today), the same message as checkout since S04.
- **Categories.** A *Categorías* button opens a `ui-sheet` listing the categories in order. Each one has:
  - up/down buttons that swap `sortOrder` with its neighbour (one `PATCH` each, no drag-and-drop primitive);
  - its name, renamed in place;
  - a *Visible* switch;
  - *Eliminar*, after *"¿Eliminar {categoría}? Sus {n} productos quedan sin categoría."*. Products already move to *Sin categoría* on delete (SetNull).

  *Nueva categoría* adds one at the end. The endpoints are today's, with `sortOrder` written by the arrows.
- **Access.** Every products and categories endpoint already goes through `assertCanOperate` (S03). The new page shows *"No tienes acceso a esta tienda."* on `403`, like the other back-office pages. A store that is `OFF` sends you to S01's empty state, as Resumen does.
- **Hiding the last visible product of an open store** is allowed. BR .5 only applies when opening. Resumen's low-stock list and the storefront's empty catalog cover it.

Built as decided, plus these calls taken while building:
- **Migration `20261225120000_sto001_product_first_visible`.** Adds `store_products."firstVisibleAt" TIMESTAMP(3)` and backfills it to `createdAt` where `active`. Written by hand, not applied.
- **Backend.**
  - `StoreService` has one visible rule, `visibleProductWhere` (`active` and a category that is none or active), used by `storeProducts` and `storeProduct`. Search moved into an `AND` so it doesn't clash with that `OR`. `isBuyable` is the same rule for a loaded row.
  - The public catalog (`store-public.service.ts`: `GET store/public/products` and `/:id`) uses the same rule. `visibleProductWhere` and `isBuyable` live in `store-visibility.ts`, shared by `StoreService`, `StorePublicService`, `missingToOpen` and the S13 summary's low-stock query. A product of a hidden category is left out of the list and answers not found by id, like an inactive one. `publicStoreCategories` already left out hidden categories.
  - BR .20 uses `price > 0`, on create (visible, the default) and on update when `active: true` is sent, with the price sent or the one stored. Saving a hidden product with price 0 works; changing the price of an already visible product to 0 is not refused here (the editor of S14 is the place).
  - `firstVisibleAt` is stamped once: on creation when visible, and on the first update with `active: true` while it is null.
  - `GET admin/products` returns `StoreProductAdminRow` (`StoreProduct` plus `hasOrders` and `visible`), declared with `@ApiOkResponse`. `hasOrders` comes from `_count.orderItems`.
  - Checkout also refuses a line of a hidden category (`409 Stock insuficiente para: …`, the S04 message), so a cart filled before the category was hidden can't be paid.
  - Updating a product with an empty `variants` array answers 400 (it was 403).
- **`currencyCode` in the settings view.** `GET manage/schools/:id/settings` now says the school's currency, because the page is keyed by `schoolId` and the school context may be another school. Prices use `formatMoney` (`es-MX`), so a USD school reads *"USD 12.50"*, not *"$12.50"*.
- **The filter is a `uiTabList variant="pill"`, not `ui-selector-pill`.** `ui-selector-pill` is a dropdown trigger; the pill tab list is the segmented control with counts that `libs/ui` documents for filtering a list.
- **URL state is `?ver=&search=`**, not `?q=`: `tableQuery({ url: true })` owns the `search` name. The table has no sort and no pages (one request, grouped), so only search and the filter are used.
- **Groups.** A category with no product left after the filter or the search is not shown. *Sin categoría* is shown only when it has products.
- **Row menu.** *Eliminar* is hidden when `hasOrders` (*Ocultar* is there as for any visible product), so the *409* message of the first acceptance scenario is exercised through the API in e2e, and in the page only if orders arrive after the list loaded (the toast shows it and the list reloads).
- **Pages and sheet.** `store-products-page.ts` (route `productos`) and `store-categories-sheet.ts`. The arrows renumber the whole list (`sortOrder = index`) and `PATCH` only the categories whose number changes, so categories that all have `sortOrder` 0 (as before this slice) still move. The sheet opens from `?categorias=1`, which the redirect of `/store/:slug/admin/categories` adds; the page removes it from the URL.
- **Redirects and links.** `/store/:slug/admin/products` and `/categories` redirect (current school id) to the new page. The *Productos* tab no longer needs the store link (its `slug` input is gone); Resumen's *Ver productos* and S02's *Agregar productos* point to `/store/manage/:schoolId/productos`. The old shell `store-admin.ts` keeps *Productos*, *Pedidos* and *Configuración* links and the editor routes.
- **The old editor loads from the admin list.** `product-form.ts` read the product from the catalog endpoint, which now (BR .11) leaves out hidden products and those of a hidden category, so *Editar* on a hidden product opened an empty form. It reads `GET admin/products` instead. Nothing else of the editor changed (S14).
- **Icon.** `shopping-bag` was not in the `libs/ui` icon set; it is added.
- **e2e seed.** Categories *Uniformes* (0: Polo E2E, Gorra E2E) and *Útiles* (1: Medias E2E); *Bufanda E2E* has none; *Medias E2E* is hidden, price 0, 20 units (never low or sold out, so Resumen's list is unchanged). Because *Medias E2E* is also hidden, *Ocultos* lists *Medias E2E* and *Bufanda E2E* in the e2e, and the scenario's *"only Bufanda E2E"* holds for *Sin inventario* with *Gorra E2E*.
- **`store-products.after.spec.ts`** (project `after-store-products`, after `after-store-summary`, excluded from `after`) makes Sofía a manager and resets Polo E2E M to 3 units in `beforeAll`; `afterAll` restores the categories' order and visibility, hides *Medias E2E* and removes Sofía. The *Ver productos* link of Resumen is only rendered when `lowStockMore` is true, which the seed never reaches, so it is covered by the Angular spec.

## Acceptance criteria
```gherkin
@FR-STO-001.12
Given "Sofía Secretaría" manages "Colegio E2E"
When she opens Productos
Then "Polo E2E" is listed under its category with "$12.50" and "M · 3" marked "Poco inventario"
And "Gorra E2E" shows "Única · Agotado"
And "Bufanda E2E" is hidden

@FR-STO-001.12
When she chooses "Sin inventario"
Then only "Gorra E2E" and "Bufanda E2E" are listed
When she chooses "Ocultos"
Then only "Bufanda E2E" is listed

@FR-STO-001.12 @BR-STO-001.20
Given a hidden product "Medias E2E" with no price
When she switches it to visible
Then she sees "Pon un precio antes de mostrar el producto." and it stays hidden

@FR-STO-001.12 @BR-STO-001.11
Given "Polo E2E" is in category "Uniformes"
When she hides "Uniformes" from Categorías
Then the parent doesn't see "Polo E2E" in the store
And adding it to the cart answers 409 "Producto no disponible."
When she shows "Uniformes" again
Then the parent sees "Polo E2E"

@FR-STO-001.12
When she moves "Útiles" above "Uniformes" in Categorías
Then the table lists "Útiles" first

@FR-STO-001.12
When she deletes "Polo E2E", which has orders
Then she sees "Este producto tiene pedidos; ocúltalo en lugar de borrarlo."
And the row offers "Ocultar"

@FR-STO-001.12
Given "Sofía Secretaría" manages only "Colegio E2E"
Then the products and categories of "Colegio E2E Anexo" answer 403 for her
```

Unit tests cover the rest:
- **BR .20:** visible with price 0 or less gives `400` on create and on update; hidden with price 0 is fine; switching visible once the price is set works.
- **`firstVisibleAt`:** set on creation when visible and on the first switch on; kept on hide and show again; null for a product that was never visible.
- **BR .11:**
  - the catalog leaves out products of a hidden category;
  - cart add and update give `409 Producto no disponible.` for a hidden product and for a hidden category;
  - `409 Stock insuficiente para: {producto} ({talla})` when there isn't enough stock.
- **Delete:** a product with order lines gives `409`; a product without them is deleted.
- **List:** `hasOrders`, `visible` (product and category), the price, and sizes in `sortOrder`.
- **Access:** a manager of school A gets `403` on the products and categories of school B; an admin of another organization gets `403`.

## Layers touched
- [x] Prisma migration `…_sto001_product_first_visible`: `StoreProduct.firstVisibleAt` and its backfill.
- [x] Nest `store`:
  - BR .20 on create and update; `firstVisibleAt` writes;
  - BR .11 category check in the catalog and the cart, with 409s;
  - delete refused with orders;
  - `hasOrders` and `visible` in the admin list.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular:
  - `/store/manage/:schoolId/productos` (`store-products-page.ts`) with groups, chips, the switch, filters, search and the row menu;
  - the *Categorías* sheet with arrows, rename, switch and delete;
  - the tab and Resumen links; redirects from the old products and categories routes; `products-admin.ts` and `categories-admin.ts` removed.
- [x] e2e:
  - `prepare-db.ts` and `fixtures.ts` put *Polo E2E* in *Uniformes* and add an *Útiles* category after it, plus a hidden *Medias E2E* with no price;
  - new `store-products.after.spec.ts` in a project `after-store-products` that depends on `after-store-summary`. Its `afterAll` restores the categories' order and visibility and hides *Medias E2E* again;
  - the S13 spec's *Ver productos* follows the new link.
- [x] Tests: Nest unit (above), Angular specs for the table, the filters, the switch reverting on 400 and the categories sheet, and Playwright tagged `@FR-STO-001.12`.

## Out of scope for this slice
- The product editor: size presets, +/- stock, photo upload, side panel (**S14**). Rules for deleting a size that is in open orders or carts come with it.
- The digital flag and event date (**S10**).
- The *Nuevo*, *Pocas unidades* and *Agotado* badges in the catalog (**S07**).
- Reordering products inside a category (FR .12 only orders categories).
- Drag-and-drop reordering of categories. S05 uses up/down arrows. A `libs/ui` drag-and-drop list is planned in `.kilo/plans/ui-sortable-list.md`, and categories are its first adopter.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
