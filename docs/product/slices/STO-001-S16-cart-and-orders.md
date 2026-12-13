# STO-001-S16 — Web cart, checkout, confirmation and Mis pedidos

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.18 (without buying for a child, delivery per child and the family account) · FR-STO-001.19 (without the child column and ticket codes) · BR-STO-001.10 (buyer cancel) · BR-STO-001.14 (card and pay at pickup) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S16-cart-and-orders` |
| **Estimate** | 3 days |

## User-visible outcome
"As a parent, teacher or staff member:
- I review my cart, leave a note for the store, choose how I pay (card, or pay when I pick it up) and confirm.
- I see my order number and what happens next.
- In *Mis pedidos* I follow my open orders apart from past ones, pay an order whose card payment didn't go through, and cancel an order the store hasn't started on."

## Decisions taken in this slice
- **Origin.** Split from S07 on 2026-12-12 (see [S07](STO-001-S07-storefront-browse.md)). It's built before S08 because it doesn't need a child.
  - The cart stays per user, and each checkout makes one order.
  - S08 adds the *Para* grouping, delivery per child and the multi-order confirmation.
  - S09 adds *Cargar a mi cuenta familiar*.
- **Payment methods (BR .14, decided 2026-12-12: card and pay at pickup).**
  - **Endpoint:** `GET /api/v1/store/checkout/options?schoolId=` (`VIEW_STORE`) returns the methods offered to the caller, in this order:
    - *Tarjeta* (`CARD`) when the store has card on;
    - *Pagar al retirar* (`COUNTER`) always for teachers and staff, and for guardians only when card is off.
  - S09 slots *Cargar a mi cuenta familiar* in first.
  - `POST checkout` takes `paymentMethod` and refuses one not offered to the caller: `409 No hay un método de pago disponible para ti en esta tienda.` A body without a method is refused the same way.
  - Today every order is silently `CARD` and the store's card switch is ignored. Both are fixed here.
  - **A `COUNTER` order is marked paid when a manager delivers it.** `DELIVERED` sets `paymentStatus PAID` in the same update. Undoing the delivery (BR .9) puts it back to `PENDING`.
- **Checkout page.**
  - The fake card form is removed: *Pago (simulado)*, the demo name and last digits, and the notes built from them. Until now that demo card data reached managers as "the family's note".
  - The page shows:
    - the order summary: lines, quantities, sizes and total;
    - the pickup place and hours when pickup is on;
    - an optional *Nota para la tienda* (`notes`, up to 300 characters);
    - the method choice as radio cards;
    - one button: *Pagar {total}* for card, *Confirmar pedido · {total}* for pay at pickup.
  - **Card** is the store's mock payment (BR .19). The *Simular pago fallido* switch stays, as a small test control under the button, as today.
  - A failed card payment, or a second call that never happens, leaves the order *Nuevo* with `paymentStatus FAILED` or `PENDING`. The buyer lands on the order page with *"El pago no se completó. Puedes intentarlo de nuevo desde tu pedido."*
  - The checkout redirect while paused (S07) stays.
- **Paying later (decided 2026-12-12).**
  - In *Mis pedidos* and on the order page, a `CARD` order still unpaid and not cancelled shows *Pago pendiente* and a *Pagar* button. It runs the same mock, with BR .19 already enforced.
  - The buyer can also cancel it while it's *Nuevo*.
- **Confirmation page.**
  - It shows *¡Pedido recibido!*, the number (*T-0012*), the total and the method.
  - It says what happens next:
    - with pickup on: *"Te avisaremos cuando esté listo para retirar en {lugar} ({horario})."*;
    - for pay at pickup: *"Pagas al retirarlo."*;
    - for card: *"Pagado con tarjeta."*
  - Links to *Ver mis pedidos* and *Seguir comprando*.
- **Mis pedidos (FR .19; scope decided 2026-12-12: the current school's store, as today).**
  - Two tabs:
    - *En curso*: *Nuevo*, *Preparando* and *Listo*, using `OPEN_ORDER_STATUSES`;
    - *Anteriores*: *Entregado* and *Cancelado*.
  - Each row shows the number, date, status, *Entrega* (*"Retiro en la tienda"*; the child column and classroom delivery come with S08), payment (*Pagado*, *Pago pendiente*, *Pagas al retirar*, *Reembolsado*) and amount.
  - A *Listo* order shows its pickup code with *"Muestra este código en la tienda"*. The S04 wording stays; the FRD's *kiosco* is dropped.
  - Empty states: *"No tienes pedidos en curso."* and *"Aún no tienes pedidos anteriores."*
  - FRD Q2 (orders across organizations) stays open for the mobile slices.
- **Buyer cancel (BR .10, decided 2026-12-12: managers get an in-app notice).**
  - **Endpoint:** `POST /api/v1/store/orders/:id/cancel` (`VIEW_STORE`) cancels the caller's own order while it is *Nuevo* (`PENDING` or `CONFIRMED`). It takes no reason.
  - **Refusals:**
    - *Preparando* or *Listo*: `409 El pedido ya está en preparación.`;
    - *Entregado* or *Cancelado*: `409 Cambio de estado no permitido.`;
    - someone else's order, or an unknown one: `404`;
    - a student: `403` (BR .12).
  - **In one guarded transaction:**
    - the status becomes `CANCELLED` and `cancelledAt` and `cancelledById` are set;
    - stock goes back through `moveStock('give')`;
    - a card-paid order becomes `REFUNDED` (mock, BR .10), as the manager cancel already does.
  - **Paused store:** it works while the store is paused. BR .2 blocks only the cart and checkout.
  - **Who is told:** the order page asks *"¿Cancelar el pedido T-0012?"* before cancelling, then shows it as *Cancelado*.
    - The store's managers and admins get an in-app notification *"La familia canceló el pedido T-0012."* (`STORE_ORDER_CANCELLED_BY_BUYER`). It's sent only when the store's new-order notifications are on (`notifyManagers`, S03), and there's no push or email.
    - The buyer isn't notified of their own cancel.
- **Order page.** It also shows the note, the method, *Pago pendiente* with *Pagar*, and *Cancelar pedido* while *Nuevo*.
- **No migration.** `StorePaymentMethod` already has `COUNTER`. `notes` is reused, but the 300-character limit applies to new checkouts only.

## Acceptance criteria
```gherkin
@FR-STO-001.18 @BR-STO-001.14
Given "Colegio E2E" has card on and pickup at "Biblioteca E2E"
When the parent checks out "Polo E2E" with the note "Talla para 4.º grado"
Then they can choose only "Tarjeta"
When they press "Pagar"
Then they see "¡Pedido recibido!" with its number and "Pagado con tarjeta."
And the order is "Nuevo" and paid in "Mis pedidos · En curso"
And managers see the note "Talla para 4.º grado" on the board

@BR-STO-001.14
Given the store turns card off
Then the parent's checkout offers only "Pagar al retirar"
And the teacher's checkout offers "Pagar al retirar"
When the parent confirms
Then "Mis pedidos" shows "Pagas al retirar"
When a manager delivers it
Then it shows "Pagado"

@FR-STO-001.18
Given card is on
When the parent pays with "Simular pago fallido" on
Then they see "El pago no se completó. Puedes intentarlo de nuevo desde tu pedido."
And the order shows "Pago pendiente"
When they press "Pagar"
Then it shows "Pagado"

@FR-STO-001.19 @BR-STO-001.10
When the parent cancels a "Nuevo" order of theirs
Then it moves to "Anteriores" as "Cancelado"
And its stock is back
And a manager sees "La familia canceló el pedido {número}."
Given an order of theirs in "Preparando"
Then cancelling it answers 409 "El pedido ya está en preparación."

@FR-STO-001.19
Given the parent's order T-0004 is "Listo"
Then "Mis pedidos" shows its pickup code with "Muestra este código en la tienda"
```

Unit tests cover the rest:
- **Payment methods:**
  - the offered methods for a guardian (card on, card off), a teacher and staff member (card on, card off);
  - a method not offered, or no method, gives `409`;
  - a student gets `403`.
- **Delivery and pay at pickup:** delivering a `COUNTER` order sets it paid; undoing the delivery sets it back to `PENDING`.
- **Buyer cancel:**
  - from `PENDING` and from `CONFIRMED`, with stock back;
  - a paid card order is `REFUNDED`;
  - `PROCESSING` and `READY` give `409 …en preparación`, while `DELIVERED` and `CANCELLED` give `409 Cambio de estado no permitido.`;
  - another buyer's order gives `404`, and a student gets `403`;
  - it works on a paused store;
  - managers are notified only when `notifyManagers` is on;
  - a concurrent status change loses the guarded update.
- **Note:** 300 characters, trimmed, empty becomes null.

## Layers touched
- [x] Nest `store`:
  - `GET checkout/options`;
  - `paymentMethod` on checkout, with BR .14;
  - `COUNTER` paid on delivery and reset on undo;
  - `POST orders/:id/cancel`;
  - the buyer-cancel manager notification;
  - the note limit.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular (`store/pages`):
  - the cart page restyle (lines, sizes, quantity, total, *Continuar*);
  - checkout with summary, note, methods and one button;
  - the confirmation;
  - *Mis pedidos* with *En curso* / *Anteriores*, payment wording and empty states;
  - the order page with note, method, *Pagar* and *Cancelar pedido*;
  - the `store-api.service.ts` calls;
  - specs.
- [x] e2e: new `store-cart.after.spec.ts` in a project `after-store-cart` that depends on `after-store-storefront`, with `cart` added to the `after` project's ignore list.
  - It places its own orders through the UI and cancels or delivers them.
  - Its `afterAll` puts card back on, restores the store's stock with deltas, and empties the cart.
- [x] Tests: Nest unit (above), Angular specs for every page, and Playwright tagged `@FR-STO-001.18`, `@FR-STO-001.19`, `@BR-STO-001.10` and `@BR-STO-001.14`.

## Out of scope for this slice
- **S08:** buying for a child, the *Para* grouping, delivery per child, classroom delivery, and several orders per checkout.
- **S09 and S10:** *Cargar a mi cuenta familiar* and its charge; digital items and ticket codes.
- A real card provider, and a buyer's cancel reason.
- A *Tarjeta* switch in *Configuración* → *Entrega y pago*: S16 makes `cardEnabled` settable through `PATCH manage/schools/:id/settings` only, and the switch comes later (decided 2026-12-13).
- Orders across schools or organizations (FRD Q2).
- The mobile store (S11–S12).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated

### Built as decided, plus these calls taken while building:
- **`cardEnabled` is now editable.** Nothing in the API could change it (the store's card switch was only read), so `PATCH manage/schools/:id/settings` takes `cardEnabled` (`UpdateStoreSettingsInput`, no UI yet). The e2e needs it to turn card off, and the opening rule (BR .5, a form of payment) is untouched.
- **Guardian means role `PARENT`.** `paymentMethodsFor(user, cardEnabled)` in `store-access.ts` gives card when it is on and pay at pickup to everyone who isn't a `PARENT`, or to a `PARENT` when card is off. Admins and any other non-student role are treated like teachers and staff.
- **`paymentMethod` is optional in the DTO** so that a body without one answers the `409 No hay un método de pago…` the slice asks for, not a `400`. The options endpoint returns `{ methods }` (`StoreCheckoutOptions`) and answers like checkout for a student (`403`) and a store that isn't visible (`404`); a paused store still answers it.
- **Note.** The DTO only caps `notes` at 1000 characters; the service trims it and refuses more than 300 with `400 La nota admite hasta 300 caracteres.`, so a note with spaces around 300 characters still passes. Empty becomes `null`.
- **Buyer cancel** is `resolveBuyerCancel` in `store-orders.ts` (pure, like `resolveTransition`). It skips the store-availability check (it works while paused or off) and looks the order up by id and buyer: someone else's order is `404 Pedido no encontrado.`. The manager notice is `notifyStoreOrderCancelledByBuyer`: in-app only, to the store's `StoreManager` rows (admins aren't notified, as with new orders), under `notifyManagers`; its failure is logged and never fails the cancel.
- **`COUNTER` payment** is in `resolveTransition`: delivering sets `paymentStatus PAID` and undoing the delivery sets `PENDING`, in the same guarded update.
- **Manager panel** (`store-order-panel.ts`) showed *Tarjeta* for every order; it now shows the order's method (`data-testid="panel-method"`), because pay-at-pickup orders exist.
- **Failed payment.** The checkout sends the buyer to `orders/:id?pago=fallido`; the order page shows *"El pago no se completó…"* (`data-testid="payment-failed"`) while the order is still unpaid. If the second call itself errors (network), the buyer lands there too, with the order unpaid. The *Simular pago fallido* switch (a toggle) shows only for card.
- **Cart page** is a list of lines with a summary card (*Continuar*, *Seguir comprando*, *Vaciar carrito*) instead of a table; the button is disabled while the store is paused, as before.
- **Payment wording** for the buyer lives in `store-format.ts` (`buyerPaymentText`, `canPayOrder`, `isOpenOrder`): a cancelled order that was never charged reads *Sin cobro*. *Pagar* in Mis pedidos and on the order page runs the same mock with success.
- **Mis pedidos** drops the status filter and search for the two tabs (pill tabs with counts, no panels); sorting and client paging stay. The *Entrega* column always reads *Retiro en la tienda* until S08.
- **Existing e2e specs** that placed orders through the API (`store-orders`, `store-managers`, `store-editor`) now send `paymentMethod: 'CARD'`, since a body without one is refused.
- **No migration.** `bun run openapi` regenerated the dashboard client (`CheckoutStoreInput`, `StoreCheckoutOptions`, `StorePaymentMethod`, `cardEnabled`); the web app keeps using `StoreApiService` for the store calls, as before.
