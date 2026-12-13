# STO-001-S09 — Charge to the family account

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.21 · FR-STO-001.18 (the family-account method) · BR-STO-001.14 · BR-STO-001.15 · BR-STO-001.10 (charge on cancel) · BR-STO-001.5 (a payment method to open). Takes over FR-FIN-001.20 / FIN-001-S10. |
| **Status** | In review |
| **Branch** | `feat/STO-001-S09-family-account` |
| **Estimate** | 3 days |

## User-visible outcome
"As a parent, I choose *Cargar a mi cuenta familiar* at checkout. Each child's order shows up as a charge in my *Estado de cuenta*, under *Tienda y otros*. I pay it there, or the school records it at the front desk, like any other charge, and my order then reads *Pagado*.

As a store admin, I turn the option on in *Entrega y pago*."

## Decisions taken in this slice
- **Split (decided 2026-12-13).**
  - **S09** is the method end to end: the switch, checkout, the charge, the order's payment status following the charge, the cancel rules, the *Estado de cuenta* entry, and e2e.
  - **New S19** is the *Resumen* tile for what families owe the store (FR .9, from S13), and the *Tarjeta* switch in the UI (deferred by S16).
- **The switch (decided 2026-12-13).**
  - `StoreSettings.chargeToAccountEnabled` defaults to **off**, so existing stores don't change.
  - It appears as ***Cargar a la cuenta familiar*** in step 2 of the assistant and in *Configuración* → *Entrega y pago*, with the help text *"Las familias con cuenta en el colegio pagan después desde su estado de cuenta."*
  - **BR .5:** a store with only this method on counts as having a payment method.
- **Who gets the method (BR .14; mixed children decided 2026-12-13).**
  - *Cuenta familiar* is offered to a **guardian** when the store has it on and **every child in the cart has a family account in this school**: a `FamilyAccountStudent` row for that child and school.
  - One method still applies to the whole checkout (S08). If any child lacks an account, the method isn't offered, and the checkout shows *"Cuenta familiar no está disponible: {nombre} no tiene cuenta en este colegio."*
  - Teachers and staff never get it.
  - *Pagar al retirar* is offered to guardians only when neither card nor family account is available to them (BR .14). S16 only looked at card.
  - **Method order:** *Cuenta familiar* first and preselected when offered, then *Tarjeta*, then *Pagar al retirar*.
  - `checkout/options` reads the cart to decide.
- **The charge (BR .15).**
  - Checkout creates one `STORE_ORDER` charge **per order** in the same transaction. Each charge is on that child's account, with:
    - description *"Tienda · T-0012 · Ana Pérez"*;
    - net amount equal to the order total, with no discounts (BR-FIN-001.8);
    - due date the order date, year the school's current year;
    - created by the buyer.
  - `studentId` stays null: the schema comment marks store charges as account-level, and *Estado de cuenta* lists them under *Tienda y otros*. The child is named in the description.
  - New `Charge.storeOrderId` is unique and links the two. A finance helper that takes the transaction creates the charge, and the store calls it. Family accounts are synced for the school before the transaction, as manual charges do.
- **Payment status follows the charge (BR .15).**
  - The order's `paymentStatus` becomes `PAID` when the charge is fully paid, and `PENDING` otherwise (partially paid included).
  - Three finance transactions update it: front-desk payment, family checkout, and voiding a payment.
  - **There's no event system,** so the update sits in those three places, through one shared helper.
- **Delivering an unpaid family-account order is allowed (decided 2026-12-13).**
  - The order moves through the board normally.
  - The panel's payment row reads *"Cargo pendiente en cuenta familiar"*, or *Pagado*.
  - *Pagar al retirar* keeps its own rule: paid when delivered.
- **Cancelling (BR .10, BR .15).**
  - **Cancelling an order** (the buyer while *Nuevo*, or a manager) cancels its unpaid charge in the same transaction, with the order's cancel reason, and puts the stock back.
  - **A charge with any payment applied** blocks the cancel with `409 No se puede cancelar: el cargo ya fue pagado.` The refund goes through Finanzas: void the payment first.
  - **Cancelling the charge in Finanzas** cancels its order with the reason *"Cargo anulado en Finanzas"* and puts the stock back.
  - If that order was already delivered, the charge cancel is refused with `409 El pedido de este cargo ya fue entregado.`
- **Copy.**
  - **Method card:** *Cargar a mi cuenta familiar* (the existing label *"Se carga a tu cuenta familiar."*). The button reads *Confirmar pedido · $X*.
  - **Confirmation:** *"Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta."*, with a link to `/parent/finances`.
  - ***Mis pedidos* and the order page:**
    - an unpaid family-account order reads *"Cargado a tu cuenta familiar"*, with *Ver estado de cuenta* instead of *Pagar*;
    - when paid, it reads *Pagado*.
- **No new notifications.** Finance already tells the family about charges and payments as it does today.
- **Migration** `…_sto001_family_account`:
  - `StoreSettings.chargeToAccountEnabled Boolean @default(false)`;
  - `Charge.storeOrderId String? @unique`, with a foreign key to `store_orders` (set null on delete).

## Acceptance criteria
```gherkin
@FR-STO-001.21 @BR-STO-001.14
Given "Colegio E2E" has "Cargar a la cuenta familiar" on
And Paula's children Ana and Beto are on "Familia E2E"
When Paula checks out for Ana and Beto
Then "Cargar a mi cuenta familiar" is offered first and chosen
When she confirms
Then she sees two orders and "Se cargó a tu cuenta familiar"
And "Estado de cuenta" shows "Tienda · {número} · Ana …" and "Tienda · {número} · Beto …" under "Tienda y otros"
And "Mis pedidos" shows both as "Cargado a tu cuenta familiar"

@BR-STO-001.15
When the front desk registers a payment for Ana's store charge
Then Ana's order reads "Pagado"
When that payment is voided
Then Ana's order reads "Cargado a tu cuenta familiar" again

@BR-STO-001.10
When Paula cancels Beto's "Nuevo" order
Then its charge is cancelled and the stock is back
When a manager cancels Ana's order while its charge is paid
Then it is refused with "No se puede cancelar: el cargo ya fue pagado."

@BR-STO-001.14
Given the teacher "Tomás"
Then "Cargar a mi cuenta familiar" is not offered

@BR-STO-001.5
Given a draft store with card off and family account on
Then "Falta" doesn't list "un método de pago"
```

Unit tests cover the rest:
- **Offering the method:**
  - every child in the cart needs an account, and the message names the child who has none;
  - switch off, staff and teachers: not offered;
  - *Pagar al retirar* for guardians only when neither card nor family applies.
- **Charges:**
  - one charge per order, on the right account, with the description, amount, due date and link;
  - all in the checkout transaction, so a stock failure creates no charge.
- **Payment status:** follows the charge on a front-desk payment, family checkout, a partial payment and a void.
- **Cancels:**
  - an unpaid charge is cancelled with the order;
  - a paid charge blocks the cancel with the 409;
  - a Finanzas charge cancel cancels the order, and is refused when the order was delivered.
- **Delivery:** an unpaid family order can be delivered and stays `PENDING`.
- **Opening:** BR .5 counts the family switch as a payment method.
- **Access:** a charge for another organization's account is impossible.

## Layers touched
- [x] Prisma migration `…_sto001_family_account`.
- [x] Nest `finance`:
  - a transaction-aware store-charge helper, exported from `FinanceModule`;
  - the payment-status update in `PaymentsService.register`, `CheckoutService.checkout` and `voidPayment`;
  - `ChargesService.cancel` cancelling the linked order.
- [x] Nest `store`:
  - `paymentMethodsFor` with the family-account rule;
  - `checkout/options` reading the cart;
  - checkout creating charges;
  - cancels through the charge;
  - the settings switch and BR .5;
  - the panel payment text.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular:
  - the switch in assistant step 2 and in *Configuración*;
  - the checkout method card, the unavailability note and the order;
  - the confirmation copy and link;
  - *Mis pedidos* and order page status with *Ver estado de cuenta*;
  - the panel payment row;
  - specs.
- [x] e2e:
  - a new `store-family.after.spec.ts` in a project `after-store-family` that depends on `after-store-print` **and** `after-void`, so it runs after the finance specs whose balances and receipt numbers it would shift, with `family` added to the `after` project's ignore list;
  - it turns the switch on and off, pays through the front-desk API and voids, cancels what's open, and restores stock.
- [x] Tests: Nest unit (above), Angular specs, and Playwright tagged `@FR-STO-001.21` and `@BR-STO-001.14`, `.15`, `.10`, `.5`.

## Built as decided, plus these calls taken while building:
- **Helpers.** `finance/store-charges.ts` holds the three pieces as plain functions that take the transaction: `createStoreCharge`, `syncStoreOrderPayment` and `cancelChargeOfOrder`. `StoreChargesService` (exported from `FinanceModule`) only syncs the school's accounts and reads each child's account. `StoreModule` imports `FinanceModule`; finance never imports the store module, so there is no cycle (finance does import `moveStock` from the store's `store-orders.ts` for the stock return).
- **Account check.** `createStoreCharge` re-reads the account by id, school and organization, so a charge can't land on another organization's account.
- **Options without a cart.** An empty cart offers the family account when the switch is on (no child lacks an account). The unavailability reason travels as `familyAccountUnavailable` on `checkout/options`, and checkout answers `409` with that same text when the family method is chosen anyway.
- **Order payment status** is only touched for orders paid by `FAMILY_ACCOUNT` that aren't cancelled. Paying a family order doesn't move it from *Nuevo* (a card payment confirms it; this one doesn't).
- **Cancel reasons.** A manager's reason goes to the charge. The buyer gives none, so the charge reads *"Pedido cancelado por la familia"*.
- **Finanzas cancel** is silent for the buyer: no notification is sent for the order's cancel, as the slice adds none.
- **Due date** is the school-local day of the order.
- **Copy.** The method card reads *Cargar a mi cuenta familiar* in checkout only; the order and panel keep the label *Cuenta familiar*. *Ver estado de cuenta* also shows on the confirmation. The board column keeps *Pendiente*; only the panel reads *Cargo pendiente en cuenta familiar*.
- **e2e.** `store-family.after.spec.ts` also covers the Finanzas charge cancel, the delivered-order refusal (409), and delivering an unpaid family order. It drives the front desk through `POST finance/payments` and the void endpoint.

## Out of scope for this slice
- **S19:** the *Resumen* tile for what families owe, and the *Tarjeta* switch in the UI.
- Discounts on store charges (BR-FIN-001.8); refunds of paid store charges, which stay in Finanzas.
- The mobile store (S11, S12).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
