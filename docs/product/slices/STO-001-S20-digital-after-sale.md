# STO-001-S20 — After the digital sale: board filter, cancel with refund, codes email

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.10 (the *Digital* filter on the board) · FR-STO-001.22 (codes by email) · BR-STO-001.10 (cancelling a ticket order) · BR-STO-001.17 (voided codes) |
| **Status** | Ready |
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
- [ ] Prisma migration `…_sto001_ticket_voids`.
- [ ] Nest `store`: the board's `DIGITAL` filter and *Entradas vigentes* stage; `orderActions` and `resolveTransition` for delivered ticket orders; voiding codes; the refund per method; `present()` with `voidedAt`.
- [ ] Nest `finance`: the store-charge cancel of a delivered ticket order, with the paid part as saldo a favor (`store-charges.ts`), without loosening Finanzas' own charge cancel.
- [ ] Notifications and email: the codes email, the `STORE_TICKETS_VOIDED` notice, its email, templates in `libs/auth/src/lib/email/templates.ts`.
- [ ] OpenAPI: `bun run openapi`.
- [ ] Angular: the board's *Digital* filter and column title; the ticket cancel dialog copy; voided codes; *Mis pedidos* placing; specs.
- [ ] e2e: a new `store-digital-cancel.after.spec.ts` in a project `after-store-digital-cancel` that depends on `after-store-digital`. It cancels the ticket orders S10's e2e leaves behind and sets up the paid-charge case. `store-digital.after.spec.ts`'s check that a manager cancel answers `409` moves to the new spec as the after-the-event case.
- [ ] Tests: Nest unit, Angular specs, and Playwright tagged `@FR-STO-001.10`, `@FR-STO-001.22`, `@BR-STO-001.10` and `@BR-STO-001.17`.

## Out of scope for this slice
- Cancelling part of a ticket order (single codes): cancel is whole-order.
- A real card refund through a payment provider (the mock stays, BR .14).
- QR codes and check-in at the event (FRD §9).
- Families cancelling their own ticket orders.
- The mobile store (S11, S12).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
