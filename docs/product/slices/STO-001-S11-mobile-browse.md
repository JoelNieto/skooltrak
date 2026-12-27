# STO-001-S11 — Store in the family app: browse, product page and Mis pedidos

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.23 (browse) · in the app: FR .15, .20 (paused store and *Avisarme cuando abra*), .19 (reading orders and codes) · BR-STO-001.2 .3 .16 .17 .18 |
| **Status** | In progress |
| **Branch** | `feat/STO-001-S11-mobile-browse` |
| **Estimate** | 3 days |

## User-visible outcome
"As a guardian, I open *Más* → *Tienda* on my phone and see what my children's school sells, with prices, sizes and what is running out. In *Mis pedidos* I follow my orders and show the pickup code or my event tickets from the app. When the store tells me my order is ready, the notification opens that order."

## Decisions taken in this slice
- **Which stores (FRD Q2, decided 2026-12-27): the active organization's only.** A guardian with children in two organizations switches school in the app, as for everything else there.
- **The *Tienda* row (FR .23).**
  - *Más* shows it after *Horario de clases*, one row per school that is both:
    - a school of the guardian's children in the active organization (`MySchools`), and
    - in `GET /api/v1/store/public/schools` (`OPEN` or `PAUSED`).
  - The second list holds every store of the organization, so the app keeps only the children's schools.
  - One store reads *Tienda*. Several read *Tienda · {escuela}*.
  - With no store there is no row. If the list can't be loaded, there is no row either, and the rest of *Más* works as usual.
- **Store home.**
  - **Header:** store name, description, and the delivery and payment line, as on the web (S07, S08).
  - **Event banner:** the visible digital product with the nearest event still ahead, with its name and date. It opens the product. Without one there is no banner. The web has no banner, so this is new.
  - **Categories** as chips (*Todos* first), and a search field.
  - **Grid** of 2 columns: photo or placeholder, name, price, sizes and at most one badge, with the web's wording and priority.
  - **Mis pedidos** opens from the header.
  - **Empty states:** *"Aún no hay productos en esta tienda."* and *"No hay productos que coincidan."*
- **The child chips move to S12 (decided 2026-12-27).** They choose who an item is for and don't filter the catalog (FRD §7), so before the cart exists they would do nothing.
- **Product page.** Full screen: photo, name, price, description, size chips (sold-out sizes disabled) and *"Quedan {n} en talla {t}."* at 1–5 units. A digital product shows *Entrada digital* and its date, or *Evento finalizado*, and no sizes.
- **Buying before S12 (decided 2026-12-27).** The bottom bar shows *Comprar en la web*, which opens the product's web page in the browser. S12 replaces it with *Agregar al carrito*. It is hidden when the product is sold out, its event has ended or the store is paused.
- **Paused store (FR .20).** The banner shows *"En pausa hasta el {d MMM}"* and the message. *Avisarme cuando abra*, *"Te avisaremos cuando abra"* and *Cancelar aviso* work as on the web, with the same endpoints.
- **Mis pedidos (FR .19), read only.**
  - *En curso* and *Anteriores*, with the web's rules: a digital order stays in *En curso* until its event has passed.
  - Each row shows number, date, status, child, delivery, payment and amount.
  - **Order page:** the lines, total, note, delivery and payment, plus:
    - the tracker *Recibido · Preparando · Listo · Entregado* for physical orders. A cancelled order shows *Cancelado* and its reason instead, and a digital order has no tracker;
    - the pickup code with *"Muestra este código en la tienda"*, only when the API sends one (BR .16);
    - ticket codes under their item, with voided ones as *Anulada* (BR .17).
  - Cancelling and *Pagar* arrive with S12.
- **Links.** `resolveAppLink` learns two web routes, so push and *Notificaciones* open them in the app, in the organization the link names:
  - `/store/{slug}` → the store home;
  - `/store/{slug}/orders/{id}` → the order.
  - `/store/manage…` is the back office. It must **not** be read as a store called "manage", and stays unresolved, as does a bare `/store`.
- **Order page after a store is turned off.** It loads by order id, so a notification still opens it (BR .2). The *Tienda* row is gone, so *Mis pedidos* can't be reached from *Más* until the store is back.
- **Data.**
  - Catalog and product come from `/api/v1/store/public/…`. The `VIEW_STORE` versions (`/api/v1/store/products`) don't carry the badge fields.
  - The app uses `HttpClient` with types in `libs/shared`, as its other screens do.
  - **No API change and no migration.**
- **Shared wording.** The pure functions of the web's `store-format.ts` that both apps need (statuses, payment and delivery text, money, stock, events, tickets, *En curso*) move to `libs/shared`. The web imports them from there, with no visible change.
- **Offline (FRD §8).** The store list, store, categories, products and the guardian's orders join the readable-offline list, so a pickup code already loaded can be shown without signal. *Avisarme cuando abra* and *Comprar en la web* are disabled offline. Photos that can't load show the placeholder.
- **Shell.** Skeletons, *Reintentar* on error and pull-to-refresh follow MOB-003.

## Acceptance criteria
```gherkin
@FR-STO-001.23
Given Paula has a child in "Colegio E2E", whose store is open
And the organization's annex school has no store
When she opens "Más"
Then she sees one row "Tienda"
When she opens it
Then she sees "Polo E2E" with "Pocas unidades" and "Gorra E2E" with "Agotado"
And she doesn't see the hidden product

@FR-STO-001.23 @BR-STO-001.3
Given a store open in a school of the active organization where Paula has no child
Then "Más" shows no row for it
Given a guardian with children in two organizations
When they switch to a school of the other organization
Then "Más" shows only that organization's stores

@FR-STO-001.23 @FR-STO-001.15
When she opens "Polo E2E"
Then size "M" is chosen and she reads "Quedan 3 en talla M."

@FR-STO-001.23
Given a digital product with an event next week and another with an event next month
Then the store home's banner shows next week's event
When both events have passed
Then there is no banner

@FR-STO-001.20
Given the store is paused until a later date
When Paula opens it
Then she sees "En pausa hasta el {d MMM}" and can still open products
When she presses "Avisarme cuando abra"
Then she sees "Te avisaremos cuando abra"

@FR-STO-001.19 @BR-STO-001.16
Given Paula's order T-0004 is "Listo" for pickup
When she opens "Mis pedidos"
Then T-0004 is in "En curso"
And its page shows the tracker at "Listo" and its pickup code

@FR-STO-001.23
When she opens the "order ready" notification
Then the app opens that order
Given a link to "/store/manage"
Then the app doesn't open a store for it

@FR-STO-001.23
Given Paula opened T-0004 earlier and the phone has no connection
Then she can still open it and read its pickup code
```

Unit tests cover the rest:
- **Rows:** none, one and several stores; a store of a school without her children; the list failing.
- **Banner:** nearest event, past events, no digital products.
- **Links:** store, order, `/store/manage`, `/store/manage/{id}/pedidos`, bare `/store`, and the organization parameter.
- **Orders:** tracker per status, cancelled, digital with valid and voided codes, classroom order without a code.
- **Tenancy:** another organization's store answers `404 Tienda no disponible.` and another buyer's order is refused. Reuse the Nest tests where they exist and add what is missing.

## Layers touched
- [ ] Prisma migration: none.
- [ ] Nest: no behaviour change; tests only where a tenancy case is missing.
- [ ] OpenAPI: none.
- [ ] `libs/shared`: store types and the shared store wording, with specs; `web-dashboard` imports them.
- [ ] Mobile (`apps/mobile/src/app/store`): store home, product page, Mis pedidos and order page; routes under the family shell; the *Tienda* rows in `account.ts`; `app-links.ts`; `offline.interceptor.ts`; specs.
- [ ] e2e (`apps/web-dashboard-e2e/src/mobile`): one store spec tagged with the FRs above.
  - The desktop `after-store-*` specs change the same store's stock, orders and status, so it needs its own project after `after-store-digital-cancel`, and must be left out of `mobile-after`.
  - It creates its digital products itself (the seed has none) and leaves the store open.
- [ ] Web e2e: rerun the `after-store-*` specs, because the shared wording moves.

## Out of scope for this slice
- **S12:** child chips, cart, delivery and payment choice, checkout, confirmation, cancelling and paying an order.
- Stores of the guardian's other organizations (FRD Q2).
- The back office in the app: managers work on the web.
- QR codes and check-in at the event (FRD §9).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
