# STO-001-S14 — Product editor

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.13 (all but the photo upload, S15, and the digital flag and event date, S10) · BR .20 (also on price changes), .18 (stock words in the editor) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S14-product-editor` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a store manager or admin I create and edit a product on one page:
- I set its name, description, category, price and visibility;
- I add sizes from a preset (*Tallas de uniforme (4–16)*, *S · M · L · XL*, *Única*) or one by one;
- I raise or lower each size's stock with + and − without overwriting a sale that happened while I was editing;
- a side panel tells me the total stock, the units sold this year and the units waiting in open orders;
- I can't remove a size that open orders still need."

## Decisions taken in this slice
- **Origin.** Split from S05 on 2026-12-10 (see [S05](STO-001-S05-products-table.md)). It is built right after S05.
- **Photo upload is a new slice S15 (decided 2026-12-10).** S14 keeps today's *URL de la imagen* field, with a preview. **STO-001-S15**, built right after S14, adds:
  - one photo upload, JPEG, PNG or WebP up to 2 MB, like course covers;
  - signed read links in the catalog and the back office;
  - the upload control in this editor.
- **A size in open orders can't be removed (decided 2026-12-10).**
  - Saving without a size that has lines in open orders (*Nuevo*, *Preparando*, *Listo*; `OPEN_ORDER_STATUSES`) answers `409 La talla {talla} está en {n} pedidos abiertos; entrégalos o cancélalos antes de quitarla.`, and nothing is saved.
  - A size that only appears in delivered or cancelled orders, or in carts, can be removed. Its cart lines go away (the existing cascade). Delivered and cancelled order lines keep the size name (`variantLabel`).
  - The editor shows *"{n} en pedidos abiertos"* on each size row and disables its remove button, with that reason as the button's label.
- **Stock is saved as a change, not a total.** Until now the editor sent every size's absolute stock. A save made with a stale page could erase a checkout's decrement or a cancel's return (confirmed by reading `updateProduct`).
  - Now `PATCH admin/products/:id` takes, for an **existing** size, `{ id, label, sortOrder, stockDelta }`. It applies `stock = stock + stockDelta` with a guard against going below 0, in the same `updateMany … where stock >= -stockDelta` form S04's `moveStock` uses.
  - A **new** size takes `{ label, sortOrder, stock }`. An absolute `stock` on an existing size answers `400`.
  - A guard that fails answers `409 La talla {talla} solo tiene {n} unidades; recarga para ver el inventario actual.`
  - The product's fields and every size change are saved in **one transaction**. Today the product update runs after and outside it.
  - The e2e helpers that set stock (`store-summary.after`, `store-products.after`) send a delta from the stock they just read.
- **Sizes.**
  - A size needs a label of 1 to 120 characters. Labels are unique per product, ignoring case and surrounding spaces. A duplicate answers `400 Ya existe la talla {talla}.` (today the unique index throws a 500). The editor checks the same thing as you type.
  - A product needs at least one size: `400 Agrega al menos una talla.` (403 today).
  - Rows are ordered by `sortOrder`, set from their position in the editor, with up/down arrows. They move to the `ui-sortable-list` when it ships (`.kilo/plans/ui-sortable-list.md`).
- **Presets.** *Agregar tallas* offers three presets. A preset **adds** the sizes the product doesn't already have, with stock 0, and never replaces or duplicates (labels compared as above):
  - *Tallas de uniforme (4–16)*: 4, 6, 8, 10, 12, 14, 16;
  - *S · M · L · XL*;
  - *Única*.

  *Agregar talla* adds one empty row.
- **Stock controls.** Each size row has − and + buttons (`button[uiButton]` with the `minus` and `plus` icons, `aria-label` *"Restar uno a la talla {t}"* and *"Sumar uno a la talla {t}"*) and a number field for the stock.
  - The row shows the stock word from BR .18: *Agotado* at 0, *Poco inventario* at 1–5.
  - When the stock changed in the editor, it also shows the change (*"+3"*).
  - The field can't go below 0. Typing a number sets the change as the difference from the loaded stock.
  - There is no `libs/ui` stepper. The control is built in the feature folder from existing primitives.
- **Price and visibility (BR .20).**
  - The *Visible* switch is in the editor.
  - A price of 0 or less on a product that is or becomes visible answers `400 Pon un precio antes de mostrar el producto.`. This closes the gap S05 left, where `PATCH` with only `price` on a visible product passed.
  - A hidden product can have price 0.
  - `name` is required (`400 Escribe el nombre del producto.`).
- **Side panel.** On an existing product, a card beside the form (below it on narrow screens) shows:
  - **Inventario total**: the sum of every size's stock, as loaded;
  - **Vendidos este año**: units in orders that aren't cancelled, placed this calendar year in the school's time zone. This is S13's sales rule and calendar, and the school year varies per school;
  - **En pedidos abiertos**: units in *Nuevo*, *Preparando* and *Listo* orders, also per size for the rows above.

  It comes from `GET admin/products/:id/stats` (`assertCanOperate` on the product's school), returning `{ totalStock, soldThisYear, inOpenOrders, openBySize: { [variantId]: n } }`. A new product shows no panel.
- **Where it lives.** It is a page, not a sheet, so long size lists have room:
  - `/store/manage/:schoolId/productos/nuevo` and `/store/manage/:schoolId/productos/:productId`, keyed by `schoolId` like the other back-office pages, with the office tabs on *Productos*;
  - *Nuevo producto* and *Editar* on the Productos page point there;
  - `/store/:slug/admin/products/new` and `…/:id/edit` redirect to them.

  That leaves nothing under `/store/:slug/admin`. Its last pages redirect, and `store-admin.ts` and `product-form.ts` are removed. *Guardar* returns to Productos with a toast (*"Producto guardado"*). *Cancelar* returns without saving; it asks *"¿Descartar los cambios?"* when the form has changes.
- **Access.** Every endpoint stays behind `assertCanOperate` on the product's school (S03). The page shows *"No tienes acceso a esta tienda."* on `403`. A product of another school answers `403`, and an unknown product `404 Producto no encontrado.`

Built as decided, plus these calls taken while building:
- **Legacy `/store/:schoolSlug/admin/*` redirects resolve the school from the URL.** `products`, `products/new`, `products/:id/edit`, `categories` and `orders` use a `canActivate` guard (`legacyAdminRedirect` in `store.routes.ts`) that looks the store up by `:schoolSlug` (`GET store/public/schools/by-slug/:slug`) and returns a UrlTree to `/store/manage/{schoolId}/…`; a failed lookup lands on `/store/manage`. The old sync `redirectTo` read `SchoolContext`, which is empty on a fresh page load, so a single-store manager ended on Resumen.
- **No migration.** Everything uses the existing columns, the `@@unique([productId, label])` index and the cascades.
- **The endpoint stays `PATCH admin/products` with the id in the body**, as the other store endpoints are, not `PATCH admin/products/:id`. The stats endpoint is `GET admin/products/:id/stats`.
- **Backend.**
  - `updateProduct` checks name, price and size shape before writing, then does the size changes and the product update in one `$transaction`; a refused guard rolls back everything. Size sync is `syncSizes` in `store.service.ts`.
  - An existing size is one update with `where: { id, productId, stock >= -delta }` (only for a negative delta) that also writes `label` and `sortOrder`, so stock and label can't half-apply. A refused guard re-reads the size and answers `409 La talla {talla} solo tiene {n} unidades; recarga para ver el inventario actual.`
  - Renamed sizes are first parked on a throwaway label (`~{id}`) so two sizes can swap names in one save without the unique index failing.
  - `sortOrder` is the one sent or, if missing, the row's position. The editor always sends the position.
  - A new size also answers `400` if it carries a `stockDelta`, and a missing `stock` on a new size is 0. A blank label answers `400 Escribe el nombre de cada talla.`
  - The same size checks (at least one, no blank label, no duplicate) run on `createProduct`; its `ArrayMinSize` message is *Agrega al menos una talla.* `name` is trimmed on create and update.
  - BR .20 on update runs when `price` or `active` is in the payload, using the other one as stored. Editing only the name of a product that was already visible with no price (data from before S05) is not refused.
  - The *409* for a size in open orders counts **orders** (distinct), not units. The row text and the side panel count **units** (*"{n} en pedidos abiertos"*, as the slice says), so a size with 2 units in one order reads *"2 en pedidos abiertos"* in the row and *"1 pedidos abiertos"* in the 409.
  - `schoolStoreRange` also returns `yearStart` (1 January at the school's local midnight). `GET admin/products/:id/stats` answers `404` for a product that isn't in the caller's organization and `403` for one of another school of it, like `deleteProduct`. `StoreProductStats` is the response class; as with the other store entities the generated model is an open object, so the page types the answer itself in `store-api.service.ts`.
- **The editor.** `store-product-editor-page.ts` (routes `productos/nuevo` and `productos/:productId`) with the pure helpers (presets, duplicate check, payload) in `store-product-sizes.ts`. It reads the product from `GET admin/products` (there is no admin get-by-id), plus the categories, the settings (school name and currency) and, for an existing product, the stats.
  - *Agregar tallas* is three buttons (one per preset) next to *Agregar talla*, not a menu.
  - The stock field applies on every keystroke, ignores an empty field until blur, and snaps back to the stored number on blur.
  - The change (*"+3"*, *"−2"*) shows for existing sizes only; a new size just shows its stock.
  - The remove button of a size in open orders is disabled with the label *"No se puede quitar la talla M: 2 en pedidos abiertos"*. If the stats fail to load, nothing is blocked in the page and the API's 409 shows in the toast.
  - Name, price (0 or more), at least one size, blank labels and duplicates are checked in the page (duplicates as you type, the rest after the first *Guardar*). A price of 0 on a visible product is not checked in the page: the API's BR .20 message shows in a toast, as the slice's scenario expects.
  - A new product starts visible, as the old form did.
  - *Cancelar* asks *"¿Descartar los cambios?"* only when the form differs from what was loaded. Leaving by the tabs or the browser back button does not ask.
  - *Guardar* shows the API's message in a toast on error and stays on the page.
- **Links and routes.** *Nuevo producto* no longer needs the store link and *Editar* is never disabled. `/store/:slug/admin/products/new` and `…/:id/edit` redirect (current school) to the new routes; `/store/:slug/admin` keeps only redirects, so its `manageStoreGuard` is dropped (the target routes have it).
- **e2e.** `store-editor.after.spec.ts` (project `after-store-editor`, after `after-store-products`, excluded from `after`) covers the seven scenarios, the discard prompt and the old links. Its first scenario's order of events is the slice's; the concurrent sale places a parent order through the API and cancels it in a `finally`. The side panel is checked against `GET admin/products/:id/stats` rather than fixed numbers, because other store specs place and cancel orders. `store-summary.after` and `store-products.after` reset Polo E2E M with a `stockDelta` from the stock they just read.

## Acceptance criteria
```gherkin
@FR-STO-001.13
Given "Sofía Secretaría" manages "Colegio E2E"
When she creates "Camiseta deportiva E2E" in "Uniformes" at $9.00 with the preset "S · M · L · XL"
And sets M to 4 with "+" and saves it visible
Then Productos lists it with "S · Agotado", "M · 4" and "Poco inventario", "L · Agotado", "XL · Agotado"

@FR-STO-001.13
When she applies "Tallas de uniforme (4–16)" to "Polo E2E", which has size M
Then sizes 4, 6, 8, 10, 12, 14 and 16 are added and M is still there once

@FR-STO-001.13
Given "Polo E2E" M has 3 units in the editor
And meanwhile the parent buys 1 Polo E2E M
When she adds 2 with "+" and saves
Then Polo E2E M has 4 units, not 5

@FR-STO-001.13
Given the parent's open order T-0002 has Polo E2E M
When she removes size M and saves
Then she sees "La talla M está en 1 pedidos abiertos; entrégalos o cancélalos antes de quitarla."
And M is still there

@FR-STO-001.13 @BR-STO-001.20
Given "Polo E2E" is visible
When she sets its price to 0 and saves
Then she sees "Pon un precio antes de mostrar el producto."

@FR-STO-001.13
Then the side panel of "Polo E2E" shows its total stock, units sold this year and units in open orders

@FR-STO-001.13
Given "Sofía Secretaría" manages only "Colegio E2E"
Then the product stats and the update of a product of "Colegio E2E Anexo" answer 403 for her
```

Unit tests cover the rest:
- **Stock deltas:**
  - `+n` and `−n` applied atomically;
  - a delta that would go below 0 answers `409` and saves nothing, product fields included;
  - absolute `stock` on an existing size answers `400`;
  - a concurrent checkout between load and save keeps its decrement.
- **Sizes:**
  - a duplicate label (case and spaces ignored) answers `400`;
  - no sizes answers `400`;
  - removing a size in an open order answers `409` with the count;
  - removing one that only appears in delivered or cancelled orders works and keeps `variantLabel`;
  - removing one in carts deletes the cart lines;
  - `sortOrder` follows the order sent.
- **BR .20:** price ≤ 0 with the product already visible and no `active` in the payload answers `400`; a hidden product with price 0 saves.
- **Stats:**
  - *vendidos este año* leaves out cancelled orders and last year's orders, with the year cut at the school's local midnight on 1 January;
  - *en pedidos abiertos* counts the three open stages, per size too;
  - `403` for another school's product, `404` for an unknown one.

## Layers touched
- [x] Nest `store`:
  - `updateProduct` in one transaction with `stockDelta` for existing sizes;
  - duplicate, empty and open-order checks on sizes;
  - BR .20 on price changes, and `name` required;
  - `GET admin/products/:id/stats`.

  No migration.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular:
  - `store-product-editor-page.ts` at `productos/nuevo` and `productos/:productId`, with:
    - the presets, the size rows with −/+, stock words and open-order counts;
    - the up/down arrows;
    - the visible switch, the URL field with preview, the side panel, and the discard prompt;
  - links from the Productos page;
  - redirects for the old editor routes; `store-admin.ts` and `product-form.ts` removed.
- [x] e2e:
  - the stock helpers in `store-summary.after.spec.ts` and `store-products.after.spec.ts` send deltas;
  - new `store-editor.after.spec.ts` in a project `after-store-editor` that depends on `after-store-products`. Its `afterAll` deletes *Camiseta deportiva E2E*, removes the added sizes from *Polo E2E*, and puts Polo's price and M stock back.
- [x] Tests: Nest unit (above), Angular specs for the editor (presets, −/+, duplicate check, blocked remove, BR .20 toast, discard prompt), and Playwright tagged `@FR-STO-001.13`.

## Out of scope for this slice
- Uploading the photo (**S15**).
- The digital flag and event date (**S10**).
- Drag-and-drop for sizes (`.kilo/plans/ui-sortable-list.md`).
- Per-size price, per-order limits and several photos (FRD §9).
- A stock history or audit of who changed stock.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
