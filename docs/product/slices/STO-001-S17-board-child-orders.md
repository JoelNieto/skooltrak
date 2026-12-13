# STO-001-S17 — Orders board for child orders

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.10 (child, group, delivery, filters, search by student) · FR-STO-001.9 (*"{n} van a salones"*) · BR-STO-001.13 (group snapshot) |
| **Status** | Ready |
| **Branch** | `feat/STO-001-S17-board-child-orders` |
| **Estimate** | 2.5 days |

## User-visible outcome
"As a store manager, I can see on each order card who it's for and where it goes: *Ana · 7°A E2E · En su salón*. I can filter the board to classroom or pickup orders and to one group. I can find an order by typing the child's name. The order panel shows the real delivery.

The *Resumen* tells me how many of the ready orders go to classrooms."

## Decisions taken in this slice
- **Split (decided 2026-12-13).**
  - **S17** is the board, the order panel and the *Resumen* line.
  - **New S18** is printing: the classroom delivery list grouped by group, and the order label.
- **Group snapshot on every child order (decided 2026-12-13).**
  - Checkout stores the child's class group name on **every** order for a child, pickup included, not only classroom ones as S08 did.
  - A child without a group stores none.
  - A data migration fills it for the child orders placed since S08, from the child's current group.
  - A later group change doesn't move old orders.
- **Cards** show, under the buyer:
  - the child's first name and last name;
  - the group, when the order has one;
  - a tag *En su salón* or *Retiro*.

  An order without a child shows *"Para sí"* for a teacher's or staff member's own purchase, and *"—"* for a parent's order from before S08.

  *Own purchase* means the order has no child and the buyer has no guardian profile in the organization. It's computed for the back office, the same rule S08 used for *Mí* on the buyer's side.
- **Order panel.**
  - New rows: *Para* (child and group), and *Entrega* (*En su salón · {grupo}*, or *Retiro en la tienda · {lugar}*), using the shared delivery text.
  - The *Entrega* row was hard-coded to *Retiro en la tienda*.
  - For a classroom order in *Listo*, the forward action reads *"Marcar entregado en el salón"*.
- **Filters (FR .10).**
  - A toolbar above the board has:
    - **Entrega:** *Todas* / *En el salón* / *Retiro*;
    - **Grupo:** *Todos* plus the groups seen in this store's orders, from the snapshots, in name order.
  - They apply to every column and its count. Digital is added in S10.
  - Active filters show as chips with an ×.
  - Filters and search are kept in the URL (`?entrega=CLASSROOM&grupo=7°A E2E&q=ana`), so a reload or a shared link keeps them.
  - No filter is set by default.
- **Search by student (decided 2026-12-13).** The one search box matches the order number, the buyer's name, or the child's name (first or last), case- and accent-insensitive, as buyer search works today.
- ***Resumen* (from S13).** The *Listos para retirar* tile gets the subline *"{n} van a salones"* when any ready order is a classroom order.
- **API.**
  - `GET store/admin/orders` takes `delivery` and `group`, and returns the child, group and own-purchase flag on each card.
  - `GET store/admin/orders/groups?schoolId=` lists the group names for the filter.
  - Both use the same operator access as the board (BR .8).

## Acceptance criteria
```gherkin
@FR-STO-001.10
Given Paula ordered for Ana by classroom and for Beto by pickup at "Colegio E2E"
When the manager "Sofía" opens Pedidos
Then Ana's card shows "Ana" and "7°A E2E" and "En su salón"
And Beto's card shows "Beto" and "7°A E2E" and "Retiro"
And the seeded orders show "—"
When she filters Entrega "En el salón"
Then only Ana's order remains, and the column counts follow
When she clears it and filters Grupo "7°A E2E"
Then Ana's and Beto's orders show and the seeded orders don't
When she reloads the page
Then the filter is still applied
When she searches "beto"
Then only Beto's order shows

@FR-STO-001.10
When she opens Ana's order
Then the panel shows "Para Ana" with the group and "En su salón · 7°A E2E"
And once it is "Listo" the action reads "Marcar entregado en el salón"

@FR-STO-001.10
Given the teacher "Tomás" bought for himself
Then his card shows "Para sí"

@FR-STO-001.9
Given Ana's classroom order is "Listo"
Then the Resumen's Listos tile says "1 van a salones"
```

Unit tests cover the rest:
- **Filters:**
  - delivery and group combined with each stage, counts and search;
  - the group list from snapshots only for this school;
  - a group filter value from another school matches nothing.
- **Search:** child first or last name, accents.
- **Own-purchase flag:** a teacher's order with no child is own; a pre-S08 parent order is not.
- **Group snapshot:** checkout stores the group on pickup orders too, and none for a child without a group.
- ***Resumen*:** the classroom count.
- **Access:** an operator of another school gets 403 on the groups list.

## Layers touched
- [ ] Prisma: a data migration `…_sto001_order_group_backfill` that sets `classGroupName` on child orders without one, from the child's current group. No schema change.
- [ ] Nest `store`:
  - the checkout group snapshot for every child order;
  - board `delivery` and `group` filters, search by child, and child, group and own purchase on cards;
  - the groups endpoint;
  - the *Resumen* classroom count.
- [ ] OpenAPI: `bun run openapi`.
- [ ] Angular `store/manage`:
  - the board toolbar with filters and chips, and URL state;
  - cards with child, group and delivery tag;
  - the panel's *Para* and *Entrega* rows and the classroom forward label;
  - the *Resumen* subline;
  - specs.
- [ ] e2e:
  - a new `store-board.after.spec.ts` in a project `after-store-board` that depends on `after-store-child`, with `board` added to the `after` project's ignore list;
  - its own orders through the API, including a classroom option in `placeOrderFor`;
  - the `store-summary.after` subline, if it fits there.
- [ ] Tests: Nest unit (above), Angular specs, and Playwright tagged `@FR-STO-001.10` and `@FR-STO-001.9`.

## Out of scope for this slice
- **S18:** the printed classroom delivery list by group, and the order label.
- **S10:** a digital filter value.
- A second seeded guardian child in another group. The group filter e2e uses 7°A orders against seeded orders without a group.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
