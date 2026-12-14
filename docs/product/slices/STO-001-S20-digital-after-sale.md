# STO-001-S20 — After the digital sale: board filter, cancel with refund, codes email

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.10 (the *Digital* filter on the board) · FR-STO-001.22 (codes by email) · BR-STO-001.10 (cancelling a ticket order) · BR-STO-001.17 (voided codes) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S20-digital-after-sale` |
| **Estimate** | 3 days |

## User-visible outcome
"As a store manager, I pick *Digital* on the Pedidos board and see every ticket order for an event still to come. Ana's family asks to drop her tickets, so I cancel the order with a reason. Her codes stop working, the two seats go back on sale and the family gets the money back the way they paid.

As a parent, the codes for the tickets I buy also arrive by email. If the school cancels them, I'm told by email and in the app that the codes no longer work and how the money comes back."

## Decisions taken in this slice
- **Split from S10 (decided 2026-12-13).** S10 sold the tickets; S20 is everything after the sale.
- **The *Digital* filter on the board (FR .10; decided 2026-12-13: upcoming-event orders).**
  - The board's *Entrega* filter gets a third value, ***Digital***, next to *En su salón* and *Retiro*. The API accepts `delivery=DIGITAL` (today `400 Entrega no válida.`), and the OpenAPI enum and generated client follow.
  - With *Digital* selected, the last column lists **every delivered ticket order whose event is still to come**, not only today's, and its title reads ***Entradas vigentes***. Unpaid card ticket orders still show under *Nuevos*.
  - Without the filter, the board is unchanged: a ticket order shows in *Entregados hoy* on the day it is bought.
  - Search and the group filter combine with it as they do with the other values.
  - The classroom print list (S18) is unchanged.
  - The S17 slice doc's stale note ("Digital is added in S10") is corrected to point here.
- **Cancelling a delivered ticket order (BR .10, .17; decided 2026-12-13: manager, before the event).**
  - **Who:** an admin or a manager of that school, from the order panel, with a reason (3–300 characters, as for any manager cancel). Families still cancel only a *Nuevo* order (S16), and a paid ticket order is never *Nuevo*.
  - **Until when:** until the event starts. For a ticket order, `orderActions` gives `cancel: true` while every ticket line's event is still to come. After that the panel has no *Cancelar pedido*, and the API answers `409 El evento ya pasó.`
  - **In one transaction:**
    - the order becomes *Cancelado*, with the reason;
    - **every code of the order is voided** (`voidedAt`); codes are never deleted;
    - **the seats go back on sale** (stock returned as for any cancel);
    - **the refund**, by payment method (below).
  - **The cancel dialog** for a ticket order reads *"Los códigos dejan de valer, las entradas vuelven a la venta y avisamos a {comprador}."*, followed by the refund line.
- **The refund (decided 2026-12-13: a paid family-account charge goes to saldo a favor).**
  - **Tarjeta, paid:** the order is marked *Reembolsado* (the existing mock, BR .14). Refund line: *"Devolvemos {total} a la tarjeta."*
  - **Cuenta familiar, charge not paid:** the `STORE_ORDER` charge is cancelled (as S09 does for a *Nuevo* order). The guard that refuses a delivered order's charge is lifted for this path only; cancelling the charge from Finanzas still refuses a delivered order (`409 El pedido de este cargo ya fue entregado.`). Refund line: *"Quitamos el cargo de la cuenta familiar."*
  - **Cuenta familiar, charge paid in full or in part:** the charge is cancelled and **what was paid on it becomes saldo a favor** on the family account: a credit entry linked to the charge (`CreditEntry.chargeId`), with the payment's allocation to the charge released, so the family's balance and Estado de cuenta add up. Any unpaid rest of the charge is simply cancelled. The order is marked *Reembolsado*. Refund line: *"{pagado} quedan como saldo a favor en la cuenta familiar."* This is the one exception to BR .10's `409 No se puede cancelar: el cargo ya fue pagado.`, which still holds for physical orders.
- **Voided codes.**
  - The confirmation, *Mis pedidos*, the order page and the managers' panel show a voided code struck through with ***Anulada***.
  - A cancelled ticket order moves to *Anteriores* in *Mis pedidos*, whatever its event date.
  - Codes stay unique per school, voided or not: a voided code is never reissued.
- **The codes email (FR .22; decided 2026-12-13: codes in the email).**
  - When codes are issued (family account at checkout, card on success, *Pagar* included), the buyer also gets an email: subject ***"Tus entradas de {producto}"***, with the event date, each code printed large, and a link to the order. The in-app and push notice from S10 stays.
  - When a ticket order is cancelled, the buyer gets ***"Entradas anuladas · Pedido T-…"*** in-app, by push and by email: the product, the reason, *"Estos códigos ya no son válidos."*, and the refund line. It replaces the generic cancel notice for ticket orders, whose text says the stock went back to the store.
  - Both use the existing email layer (`renderEmail` templates, `EMAIL_SENDER`), Spanish copy, and never log recipients.
- **Migration** `…_sto001_ticket_voids`: `StoreTicket.voidedAt DateTime?`. The new notice type `STORE_TICKETS_VOIDED` needs no migration (`Notification.type` is a string).

## Acceptance criteria
```gherkin
@FR-STO-001.10
Given Paula bought tickets for Ana yesterday and for Beto today
When Sofía picks "Digital" on the Pedidos board
Then "Entradas vigentes" lists both ticket orders and no uniform order

@BR-STO-001.10 @BR-STO-001.17
Given Ana's ticket order of 2 was paid by card and the event is next week
When Sofía cancels it with the reason "La familia no asistirá"
Then the order is "Cancelado" and "Reembolsado"
And both codes show "Anulada" to Paula
And "Entrada E2E" has 2 more tickets for sale
And Paula is told "Entradas anuladas" in the app and by email

@BR-STO-001.10
Given Beto's ticket order was charged to Paula's family account and the charge is unpaid
When Sofía cancels it with a reason
Then the store charge is cancelled and Paula's balance no longer includes it

@BR-STO-001.10
Given a ticket order charged to the family account whose charge was paid at the front desk
When Sofía cancels it with a reason
Then the charge is cancelled and its amount is saldo a favor on Paula's account

@BR-STO-001.17
Given the event of a ticket order has passed
Then the order panel has no "Cancelar pedido" and the API says "El evento ya pasó."

@FR-STO-001.22
When Paula buys a ticket
Then she gets an email "Tus entradas de Entrada E2E" with the code
```

Unit tests cover the rest:
- **Board:** `delivery=DIGITAL` filtering; the *Entradas vigentes* rule (delivered, event to come, any day); `delivery` still refuses other values.
- **Actions:** a delivered ticket order is cancellable by a manager only before the event; never by the buyer; physical delivered orders still aren't.
- **Cancel:** codes voided, stock back, reason required, the `409` after the event, all in one transaction.
- **Refund per method:** card to *Reembolsado*; unpaid charge cancelled; paid and partly paid charge to saldo a favor linked to the charge, allocation released, rest cancelled; Finanzas' own charge cancel still refuses a delivered order.
- **Notices and emails:** the codes email on issue (family, card, *Pagar*), the voided notice and email with the right refund line, no generic cancel notice for ticket orders.
- **Display:** voided codes as *Anulada*; a cancelled ticket order in *Anteriores*.
- **Access:** another school's manager, a teacher, and the buyer get `403`/`404` on the cancel.

## Layers touched
- [x] Prisma migration `…_sto001_ticket_voids`.
- [x] Nest `store`: the board's `DIGITAL` filter and *Entradas vigentes* stage; `orderActions` and `resolveTransition` for delivered ticket orders; voiding codes; the refund per method; `present()` with `voidedAt`.
- [x] Nest `finance`: the store-charge cancel of a delivered ticket order, with the paid part as saldo a favor (`store-charges.ts`), without loosening Finanzas' own charge cancel.
- [x] Notifications and email: the codes email, the `STORE_TICKETS_VOIDED` notice, its email, templates in `libs/auth/src/lib/email/templates.ts`.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular: the board's *Digital* filter and column title; the ticket cancel dialog copy; voided codes; *Mis pedidos* placing; specs.
- [x] e2e: a new `store-digital-cancel.after.spec.ts` in a project `after-store-digital-cancel` that depends on `after-store-digital`. It cancels the ticket orders S10's e2e leaves behind and sets up the paid-charge case. `store-digital.after.spec.ts`'s check that a manager cancel answers `409` moves to the new spec as the after-the-event case.
- [x] Tests: Nest unit, Angular specs, and Playwright tagged `@FR-STO-001.10`, `@FR-STO-001.22`, `@BR-STO-001.10` and `@BR-STO-001.17`.

## Built as decided, plus these calls taken while building:
- **Migration timestamp.** The migration is `20261231130000_sto001_ticket_voids`, named after S10's `20261231120000_…` so it sorts after it (a fresh timestamp would have sorted before S10's and out of order on the dev database).
- **"Event to come" is the earliest event of the order's ticket lines.** `ticketEventAt(items)` feeds `orderActions` and `resolveTransition` as `eventAt`; a delivered ticket order with no event loaded (no product on the lines) is not cancellable. A checkout makes one ticket order per child, so this is the product's date in practice.
- **`409 El evento ya pasó.` comes from `resolveTransition`**, only for a delivered `DIGITAL` order whose event has started; every other refused cancel keeps the table's `409 Cambio de estado no permitido.`. The cancel check runs before any write, so the order, codes and stock are untouched.
- **Cancel of an unpaid ticket order in *Nuevo* is unchanged.** It has no codes, so nothing is voided and the buyer gets the generic cancel notice (the stock really did go back); the voided notice goes out only when at least one code was voided.
- **Paid family-account refund is per payment.** `cancelChargeOfOrder(…, { refundPaid: true })` releases each live allocation (`reversedAt`), takes the sum off the charge's `paidAmount`, writes one `CreditEntry` per allocation (linked to the charge **and** to the payment, so voiding that payment later still takes the credit back, as `voidPayment` does today), raises the account's `creditBalance` and adds the amount to the `CHARGE_CANCEL` audit payload. The charge is row-locked, and so is the account row. Without `refundPaid` (physical orders, the buyer's cancel) the paid-charge `409` is unchanged; Finanzas' own cancel is untouched and still refuses a delivered order.
- **The order is `REFUNDED` for a paid card and for any family-account charge with something paid** (partly paid included); an unpaid family-account ticket order keeps `PENDING`, as the charge is simply cancelled. The `REFUNDED` write for the account case is in the cancel's transaction, after the charge is cancelled (`syncStoreOrderPayment` skips cancelled orders).
- **The cancel dialog's refund line needs the paid amount**, so the manager's order view carries `chargePaidAmount` (null for others and for orders without a charge). The web builds the line (`ticketRefundText`) and the server's notice builds the same line (`ticketRefundLine`); money reads `USD 10.00` in the web (the app's `formatMoney`) and `$10.00` in notices and emails (the notification layer's format), as elsewhere.
- **The dialog's ticket copy applies to delivered `DIGITAL` orders.** An unpaid ticket order still in *Nuevo* gets the generic copy (there are no codes yet).
- **`present()` and the e-mail read codes with `voidedAt`.** Voided codes are never filtered out: they stay listed on the order (struck through and *Anulada* in the confirmation, *Mis pedidos*, the order page and the panel, as one shared `app-store-tickets`), and the order page says *Estos códigos ya no son válidos.* when cancelled. *Anteriores* needed no change: only *Entregado* ticket orders with an event ahead are *En curso*.
- **The board's last column with *Digital*.** `stageWhere(..., digital)` gives `DELIVERED` + `DIGITAL` + every line's product `eventAt > now`, with no day limit; the other columns just add `deliveryMethod = DIGITAL`. The web renames the column *Entradas vigentes* (empty text *Sin entradas vigentes*) while the filter is *Digital*. The classroom print link is unchanged. The S17 doc's note already said "Digital is added in S20", so no edit was needed there.
- **The codes email is sent by `notifyStoreTicketsReady`** itself (same call sites: family checkout, card success, *Pagar*), through the shared `notifyBuyer`; the email says the event date on the school's time zone, with each code large (`renderEmail` got an optional `codes` block, struck when voided). Subject *Tus entradas de {productos}* (names joined when an order has several).
- **The voided notice** is type `STORE_TICKETS_VOIDED`, titled *Entradas anuladas · Pedido T-…*, with the products, the reason, *Estos códigos ya no son válidos.* and the refund line; push and email follow the in-app notice and fail on their own, as every buyer notice does.
- **The `delivery` filter's `@ApiQuery` enum** now lists `DIGITAL`; the generated client changed only that enum. The web keeps its hand-written API service.
- **e2e.** The new spec reuses S10's leftovers (Ana's card order, Beto's family-account order) and buys its own when a rerun finds them already cancelled. It re-shows "Entrada E2E" for the run and hides it again with the event next week. The front-desk payment on the paid-charge case is voided in `afterAll` (after the orders are cancelled), which takes the saldo a favor back, so the account ends where it started. S10's spec now expects `cancel: true` for the manager before the event, and the old manager-cancel `409` check lives in the new spec's after-the-event case, which moves the event into the past for the one order it buys for that, then back.

## Out of scope for this slice
- Cancelling part of a ticket order (single codes): cancel is whole-order.
- A real card refund through a payment provider (the mock stays, BR .14).
- QR codes and check-in at the event (FRD §9).
- Families cancelling their own ticket orders.
- The mobile store (S11, S12).

## Done checklist
- [ ] Acceptance criteria pass (unit tests green; the e2e spec `store-digital-cancel.after.spec.ts` not yet run)
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
