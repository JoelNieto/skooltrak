# STO-001-S10 — Digital products and ticket codes

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.22 · FR-STO-001.13 (digital flag and event date in the editor) · FR-STO-001.17 (no delivery choice for digital) · BR-STO-001.16 (split physical and digital) · BR-STO-001.17 |
| **Status** | In review |
| **Branch** | `feat/STO-001-S10-digital-products` |
| **Estimate** | 3 days |

## User-visible outcome
"As a store admin, I mark *Entrada · Festival de Navidad* as digital, set its date and how many tickets there are.

As a parent, I buy two for Ana, pay, and right away see two ticket codes in *Mis pedidos*. A uniform in the same cart becomes its own order and goes through pickup or classroom as usual."

## Decisions taken in this slice
- **Split (decided 2026-12-13).**
  - **S10** is buying end to end: the product, the storefront, checkout, the codes and where they show.
  - **New S20** is after the sale:
    - the board's *Digital* delivery filter, deferred from S17;
    - cancelling a delivered digital order, with its codes voided and a refund;
    - an email with the codes.
- **The product (FR .13, BR .17).**
  - The editor's *Producto* card gets a ***Producto digital (entrada)*** switch and, when it's on, a required ***Fecha del evento*** (date and time, school time zone).
  - A digital product has only the size *Única*. The size presets hide, and the stock field reads *Entradas disponibles*.
  - **Stock counts down like any product (decided 2026-12-13: limited seats).** At 0 the product shows *Agotado*.
  - **Changing a product to or from digital** once it has orders is refused with `409 No se puede cambiar el tipo: el producto ya tiene pedidos.`
  - **API:** `fulfillment` (`PICKUP` / `DIGITAL`) and `eventAt` on the create and update DTOs. A digital product without `eventAt` gets `400 Indica la fecha del evento.`, and sizes other than *Única* get `400 Un producto digital solo tiene la talla Única.`
  - The products table shows an *Entrada digital* tag.
- **Event date (decided 2026-12-13: required; sales stop after it).**
  - The catalog card and the product page show the *Entrada digital* badge and the date, for example *"Sáb 20 dic · 7:00 p. m."*. The product page has no size picker.
  - Once the event has passed:
    - the product shows ***Evento finalizado*** and can't be added;
    - the API answers `409 El evento ya pasó.` on add to cart and at checkout;
    - lines already in a cart are blocked at checkout with that message.
- **Checkout (FR .17, BR .16).**
  - A child's lines split into **one physical order and one digital order**. *Para mí* splits the same way.
  - The digital order has `deliveryMethod DIGITAL`, no delivery choice, and no `deliveries` entry. Checkout shows *"Entrega digital: verás los códigos al confirmar."* for it.
  - The class-group snapshot (S17) still applies to child orders.
  - Teachers and staff can buy digital items *Para mí*.
- **Payment (decided 2026-12-13: pay at pickup isn't for digital).**
  - A cart with any digital line offers only *Tarjeta* and *Cuenta familiar*, under their usual rules (BR .14, S09).
  - If neither applies, checkout shows *"Las entradas digitales se pagan con tarjeta o cuenta familiar."* and can't be confirmed until those lines are removed. The API answers `409` with that text.
  - One method still covers the whole checkout (S08).
- **Codes (BR .17).**
  - **One code per unit:** quantity 2 gives 2 codes.
  - Codes are 8 characters, uppercase letters and digits without look-alikes (no 0/O, 1/I/L), unique per school.
  - They're stored as `StoreTicket` (`schoolId`, `orderItemId`, `code`, `createdAt`).
  - **When they're issued:**
    - **Cuenta familiar:** at checkout, in its transaction. The `STORE_ORDER` charge is created as usual (S09), and the order goes straight to *Entregado* (`deliveredAt` now).
    - **Tarjeta:** on a successful payment (S16 *Pagar* included). The order goes to *Entregado* and *Pagado*.
    - **A failed card payment** leaves the order *Nuevo*, unpaid, with no codes, payable later from *Mis pedidos* as today.
  - A digital order never shows a pickup code.
  - A delivered digital order has no undo and no cancel. Cancelling it comes with S20. An unpaid one can still be cancelled while *Nuevo*, as S16 allows.
- **Where codes show.**
  - The confirmation, *Mis pedidos* and the order page list each code under its item: *"Entrada · Festival de Navidad — K7P2X9QM"*.
  - *Entrega* reads *"Digital · {fecha del evento}"*.
  - A digital order stays in *En curso* until its event has passed, then moves to *Anteriores*.
  - The managers' order panel lists the codes too.
  - Codes are text only, with no QR. There's no check-in at the event (FRD §9).
- **Notifications.**
  - Managers get the usual new-order notice (FR .11).
  - When codes are issued, the buyer gets an in-app and push notice: *"Tus entradas de {producto} están listas."* It links to the order. Email comes with S20.
- **Back office.**
  - Delivered digital orders show in *Entregados hoy* and in the *Resumen* sales, like any delivered order.
  - They aren't on the classroom list (S18), which only holds classroom orders.
- **Migration** `…_sto001_digital_products`:
  - an enum `StoreFulfillment { PICKUP DIGITAL }`;
  - `StoreProduct.fulfillment` (default `PICKUP`) and `eventAt DateTime?`;
  - a new `StoreTicket`, unique on (`schoolId`, `code`), with a foreign key to the order item.

## Acceptance criteria
```gherkin
@FR-STO-001.13 @BR-STO-001.17
When the admin creates "Entrada E2E" as a digital product for an event next week, with 10 tickets
Then it has only the size "Única"
And saving it without a date says "Indica la fecha del evento."

@FR-STO-001.22 @BR-STO-001.16
Given the store has card on
When Paula adds 2 "Entrada E2E" and 1 "Polo E2E" for Ana and pays by card
Then she sees two orders for Ana: the Polo with its delivery, and the tickets with "Entrega digital"
And the tickets order shows 2 codes of 8 characters and is "Entregado" and "Pagado"
And "Entrada E2E" has 8 tickets left
And she is told "Tus entradas de Entrada E2E están listas."

@FR-STO-001.22
Given card is off and Paula's family account is on
When she buys 1 "Entrada E2E" for Beto
Then the order is "Entregado" with 1 code, and a store charge is on her account

@BR-STO-001.14
Given card and the family account are off
Then a cart with "Entrada E2E" says "Las entradas digitales se pagan con tarjeta o cuenta familiar."

@BR-STO-001.17
Given "Entrada E2E"'s event has passed
Then the product shows "Evento finalizado" and adding it says "El evento ya pasó."
```

Unit tests cover the rest:
- **The product:**
  - a digital product needs a date and only *Única*;
  - the type can't change once the product has orders.
- **Checkout:**
  - physical and digital split per child and for *Para mí*;
  - pay at pickup is excluded with digital lines;
  - the 409s for no method and a past event.
- **Codes:**
  - one per unit, 8 characters from the allowed alphabet, unique per school, retried on a clash;
  - issued at checkout for the family account, and on card success (*Pagar* included);
  - none after a failed card payment.
- **Delivered digital orders:** no undo, no cancel, and no pickup code shown.
- ***Mis pedidos*:** a digital order is *En curso* until its event passes.
- **Notices:** the new-order notice to managers and the codes notice to the buyer.
- **Access:** another school's tickets are never shown.

## Layers touched
- [x] Prisma migration `…_sto001_digital_products`.
- [x] Nest `store`:
  - the product DTOs and rules;
  - the catalog payload (`fulfillment`, `eventAt`, *Evento finalizado*);
  - the add-to-cart and checkout event check;
  - the checkout split, digital delivery and method rule;
  - code issuing in checkout and `processPayment`;
  - `present()` with the codes;
  - order actions for delivered digital orders;
  - the codes notice.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular:
  - the editor switch, event date and *Única*-only sizes;
  - the products table tag;
  - the catalog and product-page badge, date and *Evento finalizado*;
  - checkout with the digital group and its note, and the method note;
  - codes in the confirmation, *Mis pedidos*, the order page and the panel;
  - specs.
- [x] e2e:
  - a new `store-digital.after.spec.ts` in a project `after-store-digital` that depends on `after-store-owed`, with `digital` added to the `after` project's ignore list;
  - it creates its own digital product through the admin API, so the seed doesn't change, then hides it and cancels or cleans up in `afterAll`.
- [x] Tests: Nest unit, Angular specs, and Playwright tagged `@FR-STO-001.22`, `@FR-STO-001.13`, `@BR-STO-001.16` and `@BR-STO-001.17`.

## Built as decided, plus these calls taken while building:
- **No Postgres enum for the notice.** `Notification.type` is a plain string, so the new `STORE_TICKETS_READY` type needs no migration; the migration holds only `StoreFulfillment`, the two product columns and `store_tickets`.
- **Digital orders are not moved by hand.** For a `DIGITAL` order, `orderActions` gives no forward step and no undo; only an unpaid one in *Nuevo* can be cancelled. The codes come with payment, so a manager can't push an unpaid ticket order through to delivered without them.
- **The family-account order is created already `DELIVERED`** (`deliveredAt` now, no `deliveredById`), in the same transaction as the charge and the codes; its `paymentStatus` stays `PENDING` like any family-account order, because the charge is what is owed.
- **The pickup code is still stored** (the column is non-null), but a digital order never shows it, to the buyer or to the back office.
- **Codes are drawn in batches.** `issueTickets` draws all the codes of an order, asks the school's tickets which already exist, draws again for those, then inserts with `createMany`; the unique index is the backstop (a race is possible in theory with 31^8 codes, and would fail the transaction).
- **The event check also lives in the catalog payload**: public products carry `fulfillment`, `eventAt` and `eventEnded`. The cart's quantity change doesn't re-check the event; adding and checkout do.
- **Delivery entries for a child with only tickets are refused** with the usual `400 La entrega no corresponde a ningún pedido del carrito.`; the checkout page sends a `deliveries` entry only for physical orders.
- **`deliveries` is optional on checkout** (omitted means `[]`), so a tickets-only checkout can leave it out; with a physical line it is still required and a missing choice answers `400 Elige cómo recibir cada pedido.` The page still always sends the array.
- **A past event can be saved** in the editor or the API (it is how an event is closed early, and what the e2e does); the date is only required, not checked against today.
- **The event date is typed in the browser's time zone**, not the school's: the editor uses a `datetime-local` field and sends the instant as ISO. The catalog shows it in the viewer's zone too. Schools are in one time zone with their families, so they agree in practice.
- **`hasDigital` on the checkout options.** `GET checkout/options` answers `hasDigital` (the cart has a ticket) so the page can show the digital-payment message instead of the generic one; OpenAPI and the generated client were regenerated for it.
- **The buyer's notice has no email** (S20): `notifyBuyer` now takes an optional email, and the codes notice uses none. Its title is *Tus entradas están listas* and the message *Tus entradas de {producto} están listas.*, with each product named once.
- **Store design pass from the S10 preview**: order panel padding and sections, phone header, Mis pedidos cards, order page cards, card surfaces, catalog/product/settings widths.
- **The board's delivery tag** reads *Digital* for these orders; the filter itself stays on classroom and pickup (S20).
- **The e2e leaves its delivered ticket orders and the family-account charge behind**, since neither can be cancelled before S20; it hides the product, puts the event back next week and restores the switches, the Polo's stock and the carts.
- **Mis pedidos link in the store header**, found in the S10 preview; missing since S16. It shows to anyone who can buy, also with the store paused, and *Mis pedidos* has a *Volver a la tienda* link.

## Out of scope for this slice
- **S20:**
  - the board's *Digital* filter;
  - cancelling a delivered digital order, with codes voided and a refund;
  - an email with the codes.
- QR codes, and check-in at the event (FRD §9).
- The mobile store (S11, S12).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
