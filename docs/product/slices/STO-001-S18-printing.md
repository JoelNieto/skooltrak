# STO-001-S18 — Printing: classroom delivery list and order label

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.10 (print the classroom delivery list grouped by group, and an order label) · BR-STO-001.16 (managers see the pickup code) |
| **Status** | Ready |
| **Branch** | `feat/STO-001-S18-printing` |
| **Estimate** | 2 days |

## User-visible outcome
"As a store manager, I print the list of ready classroom orders, one page per group, and walk it round the classrooms. The teacher ticks *Recibido* next to each child.

For any order I print a half-page slip to staple to the bag."

## Decisions taken in this slice
- **Which orders (decided 2026-12-13).**
  - The list holds **classroom orders in *Listo*** (`READY`, `CLASSROOM`) of the school's store.
  - It's narrowed by the board's *Grupo* filter and search when they're set. The *Entrega* filter doesn't apply, because the list is always classroom.
  - Pickup orders and orders without a group never appear.
  - The list has no row limit.
- **Layout (decided 2026-12-13: one page per group).**
  - Each group starts a new Letter page with a header:
    - the store's name, with the school logo when the school has one;
    - *"Entregas en el salón · {grupo}"*;
    - the print date and time;
    - the order count.
  - Groups are in name order.
  - Each row is one order, sorted by the child's surname then first name, with these columns:
    - *Estudiante*: surname and first name;
    - *Artículos*: each item as *"2 × Polo E2E (M)"*, one per line;
    - *Pedido*: `T-0012`;
    - *Recibido*: an empty box.
  - The family's note shows under the items in small type when there is one.
  - With no orders to print, the page says *"No hay pedidos listos para entregar en salones."* and the print button is disabled.
- **Where it's printed.**
  - The board toolbar gets an ***Imprimir entregas en salones*** button. It opens a print page in the store back office (`/store/manage/{schoolId}/pedidos/imprimir?grupo=&q=`), carrying the board's group filter and search.
  - The page shows a preview on screen with ***Imprimir*** (`window.print()`) and ***Volver a pedidos***.
  - The shell, header and buttons are hidden when printing, using the global print CSS (`styles.css`, Letter, as the receipts and grade report do).
- **Order label (decided 2026-12-13: half-letter slip from the panel).**
  - The order panel gets ***Imprimir etiqueta***. It opens `/store/manage/{schoolId}/pedidos/{orderId}/etiqueta`, which prints one slip in the top half of a Letter page, to be cut in half. The slip shows:
    - the store's name;
    - the order number, large;
    - *Para {child} · {grupo}*, or *Para sí · {buyer}* for an own purchase, or the buyer for a pre-S08 order;
    - the delivery, *En su salón · {grupo}* or *Retiro en la tienda · {lugar}*;
    - the items with sizes and quantities;
    - the date;
    - for **pickup orders only**, *"Código de retiro: 1234"* (BR .16 lets managers see it; a classroom order has no code to show).
  - Any order status can be printed, cancelled orders included.
- **Printing changes nothing.** There's no printed flag or log, and orders aren't marked delivered from the list; that stays on the board (FRD §9 has no print log).
- **API.**
  - `GET store/admin/orders/classroom-list?schoolId=&group=&q=` returns the groups with their orders: number, child, items with product, size and quantity, and note.
  - The label reuses the operator order detail (`GET store/orders/:id`), which has the items, delivery and pickup code.
  - Both use the board's operator access (BR .8): an operator of another school gets 403.

## Acceptance criteria
```gherkin
@FR-STO-001.10
Given Paula's classroom order for Ana in "7°A E2E" is "Listo"
And her pickup order for Beto is "Listo"
When the manager "Sofía" chooses "Imprimir entregas en salones" on Pedidos
Then the print page shows a "7°A E2E" section with Ana's order, its items and a "Recibido" box
And Beto's pickup order is not on it
And the seeded orders are not on it
When she opens the print page for group "8°A E2E", which has no ready classroom orders
Then the page says "No hay pedidos listos para entregar en salones."

@FR-STO-001.10 @BR-STO-001.16
When she opens Beto's order and chooses "Imprimir etiqueta"
Then the slip shows the order number, "Para Beto · 7°A E2E", "Retiro en la tienda", the items and the pickup code
And the slip for Ana's classroom order shows no pickup code

@FR-STO-001.10
Given the page is emulated for print
Then the sidebar and the buttons are hidden
```

Unit tests cover the rest:
- **The list's contents:**
  - only `READY` + `CLASSROOM` orders of the school;
  - grouped and sorted by group, then surname and first name;
  - the group filter and search;
  - no row cap.
- **Access:** 403 for an operator of another school or a parent.
- **The label:** the pickup code shows only on pickup orders; the *Para sí* and pre-S08 variants.
- **Empty state:** the empty message, with the print button disabled.

## Layers touched
- [ ] Nest `store`: `classroomList` with the operator check, the controller route, and a spec.
- [ ] OpenAPI: `bun run openapi`.
- [ ] Angular `store/manage`:
  - the print page for the classroom list and the label page, with routes under `store/manage/:schoolId/pedidos`;
  - the toolbar button and the panel button;
  - `print:hidden` on the chrome;
  - specs.
- [ ] e2e:
  - a new `store-print.after.spec.ts` in a project `after-store-print` that depends on `after-store-board`, with `print` added to the `after` project's ignore list;
  - it places its own orders, Ana by classroom and Beto by pickup, moves them to *Listo*, and cleans up;
  - it checks the page content, and uses `emulateMedia({ media: 'print' })` for the hidden chrome.
- [ ] Tests: Nest unit, Angular specs, and Playwright tagged `@FR-STO-001.10`.

## Out of scope for this slice
- PDFs, sticker sheets and thermal label sizes.
- Marking orders delivered from the list, and a printed flag or log.
- A pickup list.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
