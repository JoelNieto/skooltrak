# STO-001-S12 — Store in the family app: cart, checkout, cancel and pay

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.23 (buy) · in the app: FR .16, .17, .18, .19 (cancel and pay), .20 (no buying while paused), .21 and .22 (buying side) · BR-STO-001.5 .10 .12 .13 .14 .15 .16 .17 .19 |
| **Status** | Done |
| **Branch** | `feat/STO-001-S12-mobile-buy` |
| **Estimate** | 3 days |

## User-visible outcome
"As a guardian, I choose which of my children I'm buying for, add the polo to the cart and confirm, all on my phone. I choose the delivery for each child and pay once. I get one order per child, and I can cancel a new order or pay one that is still unpaid from the app."

## Confirmed before Ready
- [x] **Card payment in the app.** `CARD` is still the mock (BR .14): *Pagar $X* marks the order *Pagado* and no money moves. **Decided:** the app offers what the API offers, as the web does, so a school that doesn't want it turns *Pagos con tarjeta* off (S19). Hiding card only in the app would need an API change: with card on, a guardian without a family account isn't offered *Pagar al retirar*, and would have no method. *(decided 2026-12-30)*
- [x] **One screen for cart and checkout.** **Decided:** one *Carrito* screen, as FR .23 describes it and as the design draws it (product, cart, confirmation). The web keeps two pages. *(decided 2026-12-30)*

## Decisions taken in this slice
- **Guardians only.** The app opens only for the role `PARENT`, so there is no *Para mí*: every line has a child (BR .12).
- ***Comprando para* (FR .16).**
  - Chips on the store home and on the product page, with the same choice in both. One child reads *Comprando para Ana*, with no choice.
  - The children come from `checkout/options`: linked, in this school and actively enrolled.
  - The first child is preselected. The choice is kept per school until the app closes or the user signs out. It never filters the catalog.
  - With no buyable child there are no chips and no *Agregar al carrito*. The product page reads *"No tienes hijos con matrícula activa en este colegio."* This copy is new.
- **Adding.**
  - The product page's bar has the quantity (− / +, up to the size's stock) and *Agregar al carrito*, in place of *Comprar en la web*.
  - After adding, the page stays and shows *Añadido al carrito* with *Ver carrito*. An error shows the API's message.
  - The bar is hidden when the product is sold out, its event has ended or the store is paused, as in S11.
- **Cart icon** with the number of units, in the header of the store home and the product page.
- ***Carrito*: one full-screen page at `store/:slug/cart`,** with a fixed bottom bar (total and button):
  1. **Lines grouped by child** (*Para Ana*, *Para Beto*): photo, name, size, unit price, quantity, line total and *Quitar*. With several children, *Para* moves a line to another child, and the API merges it with a line of the same size.
  2. **Delivery per child (FR .17):** *En su salón · {grupo}* or *Retiro en la tienda · {lugar} ({horario})*, among those the API offers. Classroom is the default when offered. With none: *"Retiro en la tienda no está disponible para {nombre}"*, and the order can't be confirmed until those lines go.
  3. **Tickets:** *"Entrega digital: verás los códigos al confirmar."*, with no delivery choice.
  4. **Note for the store,** optional, up to 300 characters.
  5. **Payment (BR .14):** the methods the API offers, in its order, the first one chosen. The reason why *Cuenta familiar* isn't offered, and the no-method messages, are the web's.
  - The button reads *Confirmar pedido · $X*, or *Pagar $X* with card.
  - The methods depend on what is in the cart, so `checkout/options` reloads after every cart change. The button waits for it.
  - *Vaciar carrito* asks first. An empty cart reads *"No hay artículos en el carrito."* with *Seguir comprando*.
- **A line that can't be bought any more** (hidden, out of stock, event passed) is refused by the API at checkout. The app shows its message, keeps the cart and reloads it. A line whose event has passed is already marked *Evento finalizado* and blocks the button.
- **Never two orders for one cart.**
  - The button is disabled from the first tap until the answer, and a checkout is never retried automatically.
  - Checkout empties the cart in its own transaction, so sending it twice can't create a second set of orders: the second answers `403 El carrito está vacío.`
  - If the connection drops before the answer arrives, the app can't know the result. It reads the cart again: if it is empty, the order went through, and the app opens *Mis pedidos*. Otherwise the cart stays as it was, with *Reintentar*.
- **Card.** Checkout, then one payment for all its orders (S08). If the payment fails or gets no answer, the orders exist unpaid: one order opens its page, several open *Mis pedidos*. The web's *Simular pago fallido* switch isn't in the app.
- **Confirmation** at `store/:slug/confirmation?ids=…`, full screen:
  - *¡Pedido recibido!*, and one card per order: number, child, delivery, amount, its tracker (physical orders) or its ticket codes;
  - the total, the method and the web's next steps;
  - *Ver mis pedidos* and *Seguir comprando*. Back goes to the store, never to the cart.
- **Order page (FR .19),** which S11 left read only:
  - ***Cancelar pedido*** while the order is *Nuevo*. It asks *"¿Cancelar el pedido {número}?"* in a sheet. The API puts the stock back, cancels an unpaid family charge and marks a paid card order *Reembolsado* (BR .10, BR .15).
  - ***Pagar*** on a card order that is still unpaid (BR .19).
  - ***Ver estado de cuenta*** on an order charged to the family account. The app has no statement page, so it opens the web's in the browser. The confirmation has the same button.
  - If the school moved the order meanwhile, the app shows the API's message (*"El pedido ya está en preparación."*) and reloads the order.
- **Paused store (FR .20).** The cart can be read and lines removed. Adding, changing and confirming are disabled, with the pause notice. An order placed earlier can still be paid or cancelled, as the API allows.
- **Offline (FRD §8).** Buying needs a connection: every button that writes is disabled with the app's usual reason. The cart and `checkout/options` are **not** saved on the phone, because they say which children have a family account (BR-MOB-003.4). Offline, the cart shows *Sin conexión* and *Reintentar*.
- **Haptics (FR-MOB-001.21):** selection when the child changes, success on adding and on a confirmed order, error when either fails.
- **Data.** Existing endpoints only: `cart`, `cart/items`, `cart/clear`, `checkout/options`, `checkout`, `payments/process` and `orders/:id/cancel`. **No API change and no migration.**
- **Shared wording.** The web's `nextSteps`, `canPayOrder`, `forText`, payment hints and delivery grouping move to `libs/shared`, as S11 did with the rest. The web shows no change.

## Acceptance criteria
```gherkin
@FR-STO-001.23 @FR-STO-001.16
Given Paula has Ana and Beto in "7°A E2E" at "Colegio E2E"
When she opens the store in the app
Then she sees "Comprando para" with Ana chosen
When she adds "Polo E2E" in "M" for Ana and, after choosing Beto, the same for Beto
Then the cart icon shows 2
And "Carrito" shows "Para Ana" and "Para Beto", each with one line
When she moves Beto's line to Ana
Then "Para Ana" has one line with quantity 2 and "Para Beto" is gone

@FR-STO-001.17 @FR-STO-001.18 @BR-STO-001.16
Given the store has classroom delivery, pickup and card on
And the cart has one "Polo E2E" for Ana and one for Beto
When she chooses classroom for Ana, pickup for Beto and pays by card
Then the confirmation shows two orders: "Para Ana · En su salón · 7°A E2E" and "Para Beto · Retiro en la tienda"
And both are in "Mis pedidos" as "Pagado"
And the cart is empty

@FR-STO-001.21 @BR-STO-001.14
Given the store has "Cargar a la cuenta familiar" on and Ana has a family account
When Paula opens the cart with a line for Ana
Then "Cargar a mi cuenta familiar" is offered first and chosen
When she confirms
Then she reads "Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta."

@FR-STO-001.22 @BR-STO-001.17
When she buys 2 tickets for Ana by card
Then the confirmation shows 2 codes and no delivery choice was asked

@FR-STO-001.19 @BR-STO-001.10
Given Paula has a "Nuevo" order
When she presses "Cancelar pedido" and confirms
Then the order reads "Cancelado" and the stock is back
Given the school already moved the order to "Preparando"
Then cancelling it says "El pedido ya está en preparación."

@FR-STO-001.18 @BR-STO-001.19
Given a card payment that fails
Then the order opens as "Pago pendiente" with "Pagar"
When she presses "Pagar"
Then it reads "Pagado"

@FR-STO-001.20
Given the store is paused and Paula has a line in the cart
Then she can remove it, but can't add, change or confirm

@FR-STO-001.18
Given the phone loses its connection right after she confirms
When the connection is back and the cart is empty
Then the app opens "Mis pedidos" with one order per child, and none twice
```

Unit tests cover the rest:
- **Chips:** none, one and several children; the choice kept between the store home and a product; another school has its own; reset on sign-out.
- **Adding:** quantity up to the stock, the chosen child is sent, the API's error is shown.
- **Cart:** grouping, moving, removing, emptying; `checkout/options` reloads after each change, and the button waits for it.
- **Delivery:** classroom by default, a child without a group, no method blocks, tickets have none, the right `deliveries` entry per child.
- **Payment:** the API's order, the *Cuenta familiar* reason, no method, no method with tickets.
- **Checkout:** a double tap sends one request; no answer with an empty and with a full cart; `409` keeps the cart; card failure with one and with several orders.
- **Order page:** *Cancelar* and *Pagar* by status and method.
- **Offline:** the cart and `checkout/options` are not saved; the buttons are disabled.
- **Tenancy:** the API already refuses a child who isn't the caller's (`400`), another buyer's order and another organization's store. The Nest tests from S08 and S16 cover them; add one only where a case is missing.

## Layers touched
- [x] Prisma migration: none.
- [x] Nest: no behaviour change; tests only where a tenancy case is missing.
- [x] OpenAPI: none.
- [x] `libs/shared`: cart, options and checkout types, and the shared wording, with specs; `web-dashboard` imports them.
- [x] Mobile (`apps/mobile/src/app/store`):
  - the child choice and the cart as services, the chips, the cart icon;
  - the product page's bar, the *Carrito* and confirmation pages with their routes, full screen in `family-shell.ts`;
  - cancel, pay and statement on the order page;
  - specs. *Comprar en la web* and its code go.
- [x] e2e: a new `src/mobile/store-buy.after-store.spec.ts`. It runs in the project `after-store-mobile`, which has one worker, so it never overlaps S11's spec.
  - It sets the switches, the stock and the family account it needs. In `afterAll` it cancels its orders and puts the switches, the stock and the cart back.
  - S11's `store.after-store.spec.ts` expects *Comprar en la web* and is updated.
- [x] Web e2e: rerun the `after-store-*` specs, because the shared wording moves.

### Built as decided, plus these calls taken while building:
- **No answer and still no connection:** the *Carrito* stays blocked and reads the cart again by itself when the connection is back.
- **e2e:** `store-buy.after-store.spec.ts` covers the buying flow. The guardian with one child or none, the failed payment with several orders and the no-method messages are covered by unit tests only. Cross-tenant and wrong-role refusals are the API's, already covered by `store-child.spec.ts` and `store-storefront.spec.ts`.

## Out of scope for this slice
- A real card provider: `CARD` stays the mock everywhere (BR .14).
- An *Estado de cuenta* page in the app, and paying the family account from it.
- Buying as a teacher or staff member in the app: they use the web.
- English texts in the app (LOC-001). The new copy is in Spanish, like the rest of the app's store.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
