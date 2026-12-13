# STO-001-S04 — Orders board, status rules and order notifications

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.10 (board, detail, move forward, undo, cancel), .11 (ready and cancelled notifications; new order gains the number) · BR .9, .10 (stock back, reason, card refund mark), .16 (order number and pickup code), .11 (guarded stock at checkout, part) |
| **Status** | Done |
| **Branch** | `feat/STO-001-S04-orders-board` |
| **Estimate** | 3 days |

## User-visible outcome
"As a store manager or admin I work the store's orders on a **Pedidos** board: *Nuevos*, *Preparando*, *Listos para retirar* and *Entregados hoy*. Each order has a number like `T-0007`. I move an order one step forward, undo a step taken by mistake, or cancel it with a reason, and its stock goes back. As the buyer I get a notification and an email when my order is ready, with the pickup code, and when it is cancelled, with the reason."

## Decisions taken in this slice
- **Split (decided 2026-12-10).** S04 as first cut (board, rules, numbers, notifications and Resumen) was 6–8 days. The **Resumen** (FR .9) moves to a new slice **STO-001-S13**, built right after S04. S05–S12 keep their numbers because other docs link to them. Until S13 ships, a manager of one store lands on **Pedidos**.
- **Buyer only on the board (decided 2026-12-10).** Orders have no child or group until S08. In S04 the cards and the detail show the **buyer's name**. Search finds an order by number or buyer. The *delivery method* and *group* filters, the printed classroom delivery list and the order label move to **S08**, where those fields exist.
- **Data (migration).** `StoreOrder` gains:
  - `number Int` with `@@unique([schoolId, number])` and `pickupCode String`;
  - `deliveryMethod StoreDeliveryMethod { PICKUP CLASSROOM DIGITAL } @default(PICKUP)`;
  - `paymentMethod StorePaymentMethod { FAMILY_ACCOUNT CARD COUNTER } @default(CARD)`;
  - `readyAt?`, `deliveredAt?`, `deliveredById?`, `cancelledAt?`, `cancelledById?`, `cancelReason?`;
  - an index on `[schoolId, status, createdAt]` for the board.

  `StoreSettings` gains `orderSequence Int @default(0)`. The migration backfills existing orders as the FRD says (Q1): numbers in creation order per school, `PICKUP`, `CARD`, and a random 4-digit pickup code each. It then sets each school's `orderSequence` to its highest number. A school with orders but no `StoreSettings` row gets an `OFF` row to keep the sequence. `studentId` and `classGroupName` wait for S08.
- **Numbers (BR .16).** Checkout takes the next number inside its transaction, the way finance receipts do (`finance/payments.service.ts`: `UPDATE … SET orderSequence = orderSequence + 1 … RETURNING`). It is shown as `T-` and 4 digits (`T-0007`, `T-12345` past 9999) everywhere: board, detail, Mis pedidos, confirmation, notifications. One order per checkout stays as today. Splitting per child is S08.
- **Pickup code (BR .16).** Checkout gives every order a random 4-digit code. The buyer's order endpoints return `pickupCode: null` until the order is `READY`, and again once it is `DELIVERED` or `CANCELLED`. Admins and managers always see it, in the detail, to check it at the counter.
- **Transitions (BR .9).** `PATCH admin/orders/status` takes `{ orderId, status, reason? }` and allows only:

  | From | Forward | Undo |
  |---|---|---|
  | *Nuevo* (`PENDING` / `CONFIRMED`) | `PROCESSING` | none |
  | `PROCESSING` | `READY` | back to *Nuevo*: `CONFIRMED` if paid, else `PENDING` |
  | `READY` | `DELIVERED` | `PROCESSING` |
  | `DELIVERED` | none | `READY`, only on the school day it was delivered (school `timezone`) |

  `CANCELLED` is reachable from every status before `DELIVERED`. `DELIVERED` (after its day) and `CANCELLED` are final. Anything else answers `409 Cambio de estado no permitido.`

  Each step stamps its time and who: `readyAt`, `deliveredAt` and `deliveredById`, or `cancelledAt`, `cancelledById` and `cancelReason`. An undo clears what it undoes. The old free-form `<select>` of statuses goes.
- **Cancel (BR .10).** A manager's cancel needs a reason of 3 to 300 characters. Without one the API answers `400 Escribe el motivo de la cancelación.`
  - In the same transaction, each line's quantity goes back to its variant's stock. Lines whose variant was deleted (`variantId` null) are skipped.
  - A paid card order is marked `REFUNDED` (mock).
  - The charge and `COUNTER` parts wait for S09, and the buyer's own cancel (FR .19) for S07.
- **Guarded stock at checkout (BR .11, part).** Checkout decrements stock with a guarded update (`stock >= quantity`) inside its transaction, so two buyers can't drive a size below zero. If it fails: `409 Stock insuficiente para: {producto} ({talla})`. Today's pre-check answers `403`, and it moves to the same `409`. The cancel's stock return and this guard live in one helper.
- **One access check.** Every order endpoint for the back office uses S03's `assertCanOperate` on the order's school:
  - the list;
  - the status change;
  - `GET orders/:id` for someone who isn't the buyer. Today that endpoint lets only `MANAGE_STORE` read other people's orders, so a manager got `403`. Now the school's managers read them too.
- **The list.** `GET admin/orders` becomes `?schoolId=&stage=NEW|PREPARING|READY|DELIVERED_TODAY&q=&skip=&take=` and returns `{ items, total }`.
  - 50 per page (FRD §8); *Ver más* loads the next page of that column.
  - `q` matches the number (`T-0007`, `0007` or `7`) or the buyer's name, case- and accent-insensitive.
  - `DELIVERED_TODAY` means delivered on today's school day.
  - Each item carries the number, the buyer (`id`, `name`), the item count, total, status, payment status, `createdAt`, `readyAt` and `deliveredAt`.
  - Cancelled orders don't show on the board. They stay readable in the detail and in Mis pedidos.
- **Where the board lives.** It's at `/store/manage/:schoolId/pedidos`, keyed by `schoolId` like Configuración (FRD §7).
  - The per-school back office gets a tab bar: **Pedidos · Productos · Configuración**. *Productos* still opens today's `/store/:slug/admin/products` until S05.
  - `/store/:slug/admin/orders` redirects to the new board, and `orders-admin.ts` is removed.
  - The S03 landings (`stores-page.ts` and `store-manage-entry.ts`, both marked *"S04 changes this…"*) go to `pedidos` for a store that isn't `OFF`. S13 moves them to Resumen.
- **The board UI.** Four columns, each with its count: *Nuevos*, *Preparando*, *Listos para retirar*, *Entregados hoy*.
  - **Card:** number, buyer, *"{n} artículo(s)"*, total in the school's currency, time since it was placed (*"hace 2 h"*), and a payment pill (*Pagado* / *Pendiente*).
  - **Selecting a card** opens a side panel. The panel shows:
    - the number, the buyer, when it was ordered;
    - the lines (product, size, quantity, subtotal) and the total;
    - the delivery (*Retiro en la tienda · {lugar} · {horario}*);
    - the payment and its status, and the family's note;
    - the pickup code;
    - the history (*Recibido*, *Listo*, *Entregado* / *Cancelado* with time, who, and the reason).
  - **Panel actions:** the one forward step (*Empezar a preparar*, *Marcar listo*, *Marcar entregado*), *Deshacer* when an undo is allowed, and *Cancelar pedido*.
  - **Cancel dialog:** *"¿Cancelar el pedido T-0007?"*, a required *Motivo* field, and *"El inventario vuelve a la tienda y avisamos a {comprador}."*
  - **Building blocks:** `libs/ui` only. There is no board primitive, so the columns are a layout of `Card`s in the feature folder. The status pills use `uiStatus` and always carry a word. API errors show as toasts with the API's message.
- **Notifications (FR .11).** These go in `notifications/store-notifications.ts`, next to `STORE_ORDER_NEW`. Like it, each one is a helper called after the transaction inside a try/catch, so a failed notification never fails the status change. Each one goes to the **buyer**:
  - `STORE_ORDER_READY`:
    - title *"Tu pedido T-0007 está listo"*;
    - message *"Retíralo en {lugar} · {horario}. Código de retiro: {código}"*, or *"Retíralo en la tienda. Código de retiro: {código}"* when the store has no place set;
    - it links to the order in Mis pedidos.
  - `STORE_ORDER_CANCELLED`: title *"Pedido T-0007 cancelado"*, message *"Motivo: {motivo}. El inventario volvió a la tienda."*.
  - **Push:** `PushService.sendToUser` with `routine` urgency. It delivers to guardians today (MOB-002). Lock-screen text names no child (FRD §8). The child isn't on the order yet anyway.
  - **Email:** a new store email template in `libs/auth/src/lib/email/templates.ts` (`storeOrderReadyEmail`, `storeOrderCancelledEmail`), rendered with the shared layout and sent through `ResendService`. This is the store's email layout that S03 left for S04.
  - **New order:** S03's notification changes its message to *"T-0007 · {n} artículo(s) · {total}"*.
- **Buyer pages.** These pick up the number and readable statuses:
  - Mis pedidos, the order detail and the confirmation show `T-0007` instead of the id;
  - the status reads in Spanish: *Nuevo*, *Preparando*, *Listo para retirar*, *Entregado*, *Cancelado*;
  - so does the payment status: *Pendiente*, *Pagado*, *Fallido*, *Reembolsado*;
  - a `READY` order shows its pickup code (*"Muestra este código en la tienda"*);
  - a cancelled order shows the reason.

  The full redesign of these pages stays in S07.

Built as decided, plus these calls taken while building:
- **Migration `20261224120000_sto001_order_numbers_and_status`**: hand-written, with the backfill in the slice (numbers per school in creation order, random 4-digit codes, `StoreSettings.orderSequence` = highest number, an `OFF` row for a school with orders and no row). `number` and `pickupCode` are added nullable, filled, then set `NOT NULL`. Checked by reading against the schema (`migrate diff` needs a shadow database, which wasn't allowed); not applied to any database. The two new foreign keys (`deliveredById`, `cancelledById`) are `ON DELETE SET NULL`.
- **Transitions live in `store/store-orders.ts`** as pure functions (`orderActions`, `resolveTransition`, `stageWhere`, `moveStock`), so the unit tests cover the table without a database. The status change is an `updateMany` guarded by the status that was read, so two managers acting on one order get a `409` for the loser. Either *Nuevo* status as the target of an undo is accepted; the paid state decides whether it lands on `CONFIRMED` or `PENDING`.
- **Responses carry more than the slice lists**: every order endpoint adds `numberLabel` (`T-0007`), `buyer {id, name}`, `deliveredByName`, `cancelledByName`, `currencyCode` and `pickup {enabled, location, hours}`; for the back office also `actions {forward, undo, cancel}` so the UI never repeats the table. The board list adds `currencyCode` next to `{ items, total }`. A missing or unknown `stage` defaults to `NEW` or answers `400 Etapa no válida.`; access is checked first.
- **The buyer's own view masks the code even for a manager who is also the buyer** (the view is decided by "is this my order", not by role). Others' orders always go through `assertCanOperate` and show the code.
- **`q` by buyer name filters in memory** (the database has no `unaccent`): the stage's newest 2,000 orders are read with a light select and matched with accents folded; the number match (`T-0007`, `0007`, `7`) is exact. Without `q` the page is a plain `skip`/`take` with `count`.
- **Guarded stock**: `moveStock('take')` runs first inside the checkout's transaction, and the pre-check stays as an early `409` with the same message. A checkout in a school with no `StoreSettings` row inserts an `OFF` row (`sto_{schoolId}`) before taking its number, so the sequence always has a row to lock.
- **Paying never regresses an order**: `processPayment` sets `CONFIRMED` only on a `PENDING` order and answers `409` for a cancelled one (cancelled orders are final, and a late payment would have reopened them).
- **The side panel is `ui-sheet`** (`width="wide"`, expandable on phones): `libs/ui` has no drawer. The cancel dialog is a `Modal` over it. The panel reloads the order and the columns after each action, including after a refused one.
- **Back office**: `app-store-office-tabs` (Pedidos · Productos · Configuración) sits on the board and on Configuración. *Productos* waits for the store's link. The `/store/:slug/admin` shell now links *Pedidos* and *Configuración* to the new pages, and `/store/:slug/admin/orders` redirects to the board of the current school (or to Tiendas when there is none). Both S03 landings reach `pedidos` through the store entry page.
- **Buyer pages**: Mis pedidos also shows the pickup code next to a `READY` order and its number column; the status filter offers *Nuevo* once (it matches both statuses).
- **Email**: `storeOrderReadyEmail` and `storeOrderCancelledEmail` in `libs/auth`, sent through `sendEmail` from the notification helper; a failing email or push is swallowed on its own and never blocks the row or the status change.
- **e2e**: `after-store-orders` also puts Sofía back as no manager. The cancel runs on an order the spec places itself (a cancelled order is final, so T-0002 stays *Nuevo* for what follows). `secondOrder` has quantity 2. The *403 on the annex status change* is covered by the unit tests: the annex has no orders to point at, so the e2e checks the annex list only.

## Acceptance criteria
```gherkin
@FR-STO-001.10
Given "Sofía Secretaría" manages "Colegio E2E" and the parent has orders T-0001 and T-0002 there, both Nuevo
When she opens Tienda
Then she lands on Pedidos of "Colegio E2E"
And T-0001 and T-0002 are under "Nuevos" with the parent's name and total
And searching "0002" leaves only T-0002

@FR-STO-001.10 @FR-STO-001.11
Given T-0001 is Nuevo
When she chooses "Empezar a preparar" and then "Marcar listo"
Then T-0001 is under "Listos para retirar"
And the parent has a notification "Tu pedido T-0001 está listo" with the pickup code
And in Mis pedidos the parent sees T-0001 "Listo para retirar" with the same pickup code
And an email "Tu pedido T-0001 está listo" was sent to the parent

@FR-STO-001.10
Given T-0001 is Listo
When she chooses "Marcar entregado" and then "Deshacer"
Then T-0001 is back under "Listos para retirar"
And when she marks it delivered again it is under "Entregados hoy"

@FR-STO-001.10 @FR-STO-001.11
Given T-0002 is Nuevo and the product's size has 4 units in stock
When she cancels T-0002 without a reason
Then she can't confirm the cancel
When she cancels it with the reason "Talla equivocada"
Then T-0002 leaves the board and the size has 4 + its quantity units
And the parent has a notification "Pedido T-0002 cancelado" with "Motivo: Talla equivocada"

@FR-STO-001.10
Given an order is Entregado
When a manager asks the API to move it to Preparando
Then the API answers 409 "Cambio de estado no permitido."

@FR-STO-001.10
Given "Sofía Secretaría" manages only "Colegio E2E"
Then the orders list and status change of "Colegio E2E Anexo" answer 403 for her
```

Unit tests cover the rest:
- **BR .9:**
  - the transition table, every allowed and refused pair, both *Nuevo* statuses;
  - undo back to *Nuevo* goes to `CONFIRMED` when paid and to `PENDING` when not;
  - undo out of `DELIVERED` is refused the next school day (`America/Panama` and a school in another time zone);
  - an undo clears the timestamps it undoes.
- **BR .10:**
  - a cancel returns stock for every line in the same transaction, and skips a line whose variant was deleted;
  - no reason gives `400`;
  - a paid card order becomes `REFUNDED`;
  - `DELIVERED` and `CANCELLED` can't be cancelled (`409`).
- **BR .16:**
  - two checkouts at once in one school get consecutive numbers, and two schools number on their own;
  - the formatting goes `T-0001` … `T-9999`, then `T-10000`;
  - the buyer sees `pickupCode` only while `READY`, and managers always see it.
- **BR .11 (part):** the last unit bought twice at once: one checkout passes, the other gets `409 Stock insuficiente para: …`, and stock never goes below 0.
- **Access:**
  - a manager of school A gets `403` on the list, the detail and the status change of an order of school B;
  - an admin of another organization gets `403`;
  - the buyer can still read their own order.
- **Notifications:** ready and cancelled create one row each for the buyer, with push and email. A failing email or push doesn't fail the status change. The new-order message carries the number.
- **List:** the four stages, `q` by number and by buyer name (accents ignored), paging with `total`, `DELIVERED_TODAY` cut at the school's midnight.

## Layers touched
- [x] Prisma migration `…_sto001_order_numbers_and_status`:
  - `StoreOrder` gains the number, pickup code, delivery and payment method, the `ready`/`delivered`/`cancelled` stamps and the board index;
  - `StoreSettings.orderSequence`;
  - backfill of existing orders and of each school's sequence.
- [x] Nest `store`:
  - the transition map and cancel helper (stock back, reason, `REFUNDED`);
  - the guarded stock decrement and number/pickup code at checkout;
  - `GET admin/orders` with stages, search and paging;
  - `PATCH admin/orders/status` with `reason`;
  - `assertCanOperate` on the order detail;
  - pickup code hidden from the buyer until `READY`.
- [x] Notifications: `STORE_ORDER_READY` and `STORE_ORDER_CANCELLED` (row, push, email), and the number in `STORE_ORDER_NEW`. Store email templates in `libs/auth`.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular:
  - the `pedidos` route, the board, the side panel and the cancel dialog;
  - the back-office tab bar;
  - the landing on Pedidos and the redirect from `/store/:slug/admin/orders`, with `orders-admin.ts` removed;
  - buyer pages showing the number, Spanish statuses, the pickup code and the cancel reason.
- [x] e2e:
  - `prepare-db.ts` and `fixtures.ts` give the seeded order number 1 and a pickup code, add a second open order (`store.secondOrder`), and set `orderSequence` to 2;
  - `store-switch.spec.ts` keeps `openOrders` right with the second order;
  - `store-managers.after.spec.ts` follows the board instead of the old orders page;
  - new `store-orders.after.spec.ts` runs in a project `after-store-orders` that depends on `after-store-managers`. Its `afterAll` leaves both orders as the next specs expect.
- [x] Tests: Nest unit (BR .9, .10, .16, .11 part, access, notifications, list), Angular specs for the board, panel and cancel dialog, and Playwright tagged `@FR-STO-001.10` and `.11`.

## Out of scope for this slice
- *Resumen* and its landing (new **S13**).
- Child, group and classroom delivery on the board, the delivery-method and group filters, and the printed delivery list and order label (**S08**, moved to **S17** on 2026-12-13).
- The buyer's cancel while *Nuevo* (FR .19, **S07**). Family-account charges, `COUNTER` paid on delivery, and cancelling an order whose charge is paid (**S09**).
- Real-time updates of the board. It refreshes on each action and when the page regains focus.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
