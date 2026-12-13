# STO-001-S08 — Buy for a child, with delivery per child

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.16 · FR-STO-001.17 · FR-STO-001.18 (several orders) · FR-STO-001.19 (the child) · FR-STO-001.11 (classroom ready notice) · BR-STO-001.5 (pickup or classroom) · BR-STO-001.12 (guardian ↔ child) · BR-STO-001.13 · BR-STO-001.16 (one order per child) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S08-buy-for-a-child` |
| **Estimate** | 3 days |

## User-visible outcome
"As a parent I pick which of my children I'm buying for at the top of the store. In the cart, things are grouped by child, and for each child I choose *En su salón · 7°A* or *Retiro en la tienda*. I pay once, and I get one order per child. I can see each child's order in *Mis pedidos*, and I'm told when it goes to their classroom.

As a teacher or staff member, my items are *Para mí* and I pick them up."

## Decisions taken in this slice
- **S08 split (decided 2026-12-13).**
  - **S08** is the buying side.
  - **New S17** is the back office:
    - the child and group on the board cards and the order panel;
    - the board's delivery and group filters, and search by student (FR .10);
    - the classroom delivery list grouped by group, and the order label.

  The S04 doc had parked those in S08.
- **Who a guardian can buy for (BR .12).** A guardian can buy for a child who is:
  - linked to them (`Parent.students`);
  - in **this store's school** (`Student.schoolId`);
  - actively enrolled (`enrollmentStatus = ACTIVE`).

  Anything else answers `400 Ese estudiante no está vinculado a tu cuenta en esta escuela.` That applies to cart writes and to checkout, which checks again because a child can change between adding and paying.
  - **Endpoint:** `GET /api/v1/store/checkout/options?schoolId=` (S16) also returns `children`: id, first name, and the class group name or null. The storefront builds the chips from that.
  - **Parents can't buy for themselves.** A guardian's cart line always has a child, and *Para mí* is for teachers and staff only.
  - A user who is both a parent and a teacher counts as a guardian when they have linked children in this school. Then they get the chips and *Para mí* as well.
- ***Comprando para* (decided 2026-12-13: chips in the store header).**
  - The header shows *Comprando para: Ana · Beto* for a guardian with several buyable children. With one child it shows *Comprando para Ana* and no choice. Teachers, staff and students see nothing.
  - The first child is preselected. The choice is kept for the visit (session storage per school) and doesn't filter the catalog (FRD §7: the *"Mostramos lo de su nivel"* copy goes).
  - *Agregar al carrito* adds for the chosen child.
  - The cart groups lines under *Para Ana*, *Para Beto* or *Para mí*.
  - Each guardian line has a *Para* select to move it to another child. Moving merges it into an existing line for the same size and child, and stock is checked against the total.
  - The same size for two children stays as two lines.
- **Cart data.**
  - `StoreCartItem.studentId?` with a foreign key to the student (cascade).
  - Lines are unique on (user, variant, student) when there's a child, and on (user, variant) when there isn't. That second rule needs a partial unique index, written in the migration SQL as in `ppl002_change_requests`. A plain composite unique allows duplicate rows without a child.
  - The add, update and move code finds a line by those fields. Prisma's compound `findUnique` can't match a null child.
  - Stock checks in the cart add up all of the user's lines for the variant.
  - **Existing lines without a child for guardians are deleted by the migration.** Carts are short-lived, and BR .12 forbids such lines. Lines without a child for teachers and staff stay.
- **Delivery per child (FR .17, BR .13; a child without a group decided 2026-12-13).**
  - In checkout, each child's group has a delivery choice among those the store offers:
    - *En su salón · {grupo}*, when the store has classroom delivery on and the child has a class group (`Student.classGroupId`; the schema has no class-group year, so the current group is the one that counts);
    - *Retiro en la tienda · {lugar} ({horario})*, when pickup is on.
  - A child without a group gets pickup only. With pickup off too, that group shows *"Retiro en la tienda no está disponible para {nombre}"* and the checkout can't be confirmed until those lines are removed. The API answers `409 No hay una forma de entrega disponible para {nombre}.`
  - **Teachers and staff:** *Para mí* is always pickup. If the store has pickup off, `409 No hay una forma de entrega disponible para ti.`
  - The choice defaults to classroom when offered, else pickup.
  - **New setting `classroomDeliveryEnabled`** (default **off**, so existing stores don't change): an *Entrega en el salón* switch in step 2 of the assistant and in *Configuración* → *Entrega y pago*.
  - S16 left no pickup switch: `pickupEnabled` has no write path. S08 adds a *Retiro en la tienda* switch next to it, and the place and hours fields show only while it's on.
  - **BR .5** (needed to open the store): *"una forma de entrega"* is now pickup **or** classroom on. Before, it was pickup only.
- **One order per child (BR .16; payment decided 2026-12-13: one method, one payment).**
  - `POST checkout` takes `paymentMethod`, `notes` (shared by every order) and `deliveries: [{ studentId | null, method }]`.
  - In one transaction it creates one order per child, plus one for *Para mí*. Each order gets:
    - its own number and pickup code;
    - `studentId` and `deliveryMethod`;
    - `classGroupName`, a snapshot when the delivery is classroom.
  - Stock moves per variant across all the lines.
  - It returns `{ orders: [...] }`, ordered by child name, with *Para mí* last.
  - One method applies to every order. With card, **one mock payment covers them all**: `POST payments/process` takes `orderIds` and checks BR .19 for each one, all or nothing. A failure leaves them all *Pago pendiente*, payable one by one from *Mis pedidos* (S16).
  - Managers get one *new order* notification per order, as today.
- **Confirmation with several orders.**
  - One row per order: *T-0012 · Para Ana · En su salón · 7°A E2E · USD 25.00*, then the total and the method.
  - Next steps per delivery:
    - classroom: *"Lo entregamos en su salón cuando esté listo."*;
    - pickup: *"Te avisaremos cuando esté listo para retirar en {lugar} ({horario})."*
  - The route becomes `order-confirmation?ids=…` and keeps the S16 links.
- ***Mis pedidos* and the order page.**
  - A *Para* column shows the child's first name, or *Mí* for staff orders.
  - *Entrega* shows *En su salón · {grupo}* or *Retiro en la tienda*.
  - **A classroom order never shows a pickup code to the buyer.** The code stays on the order for the back office. Its *Listo* row says *"Va a su salón"*.
- **Classroom ready notice (FR .11).** When a classroom order becomes *Listo*:
  - in-app and push: *"El pedido {número} de {nombre} va a su salón ({grupo})."*;
  - email: a classroom variant of `storeOrderReadyEmail`.

  Pickup orders keep today's wording.
- **Migration** `…_sto001_child_orders`:
  - `store_cart_items.studentId` with the new unique rules, and guardian lines without a child deleted;
  - `store_orders.studentId` (set null on delete) and `classGroupName`;
  - `store_settings.classroomDeliveryEnabled`.

## Acceptance criteria
```gherkin
@FR-STO-001.16
Given the parent "Paula" with Ana and Beto in "7°A E2E" at "Colegio E2E"
When she opens the store
Then she sees "Comprando para" with Ana chosen
When she adds "Polo E2E" for Ana and, after choosing Beto, "Polo E2E" for Beto
Then the cart shows "Para Ana" and "Para Beto", each with one line
When she moves Beto's line to Ana
Then "Para Ana" has one line with quantity 2 and "Para Beto" is gone

@FR-STO-001.17 @BR-STO-001.13
Given the store has classroom delivery and pickup on
When Paula checks out for Ana and Beto with card
Then each child offers "En su salón · 7°A E2E" and "Retiro en la tienda"
When she chooses classroom for Ana and pickup for Beto and pays
Then she sees two orders: one "Para Ana · En su salón · 7°A E2E" and one "Para Beto · Retiro en la tienda"
And both are paid
And managers got two new-order notifications

@FR-STO-001.19 @FR-STO-001.11
When a manager marks Ana's order "Listo"
Then Paula is told "El pedido {número} de Ana va a su salón (7°A E2E)."
And "Mis pedidos" shows it as "Va a su salón" without a pickup code

@BR-STO-001.12
Then adding to the cart for Carla, who isn't her child, answers 400 "Ese estudiante no está vinculado a tu cuenta en esta escuela."
And a guardian line without a child is refused the same way

@FR-STO-001.16
Given the teacher "Tomás"
Then the store shows no "Comprando para" and his cart says "Para mí"
And his checkout offers only "Retiro en la tienda"

@BR-STO-001.5
Given a draft store with pickup off and classroom on
Then "Falta" doesn't list "una forma de entrega"
```

Unit tests cover the rest:
- **BR .12:**
  - a linked child in another school, a withdrawn child and an unlinked child each give `400`;
  - a guardian line without a child gives `400`;
  - checkout re-checks the child.
- **Cart:**
  - lines are unique with and without a child, and two of the same variant without a child can't coexist;
  - moving a line merges it and checks stock against the total;
  - stock counts every one of the user's lines.
- **Delivery:**
  - classroom needs the switch on and a group;
  - a child without a group gets pickup only, and the `409` messages when nothing applies;
  - staff orders are always pickup;
  - `classGroupName` is a snapshot.
- **Checkout:**
  - one order per child plus *Para mí*, each with its own number and code;
  - one transaction, so a stock failure creates nothing;
  - the payment covers every order or none, with BR .19 checked per order.
- **Display and settings:**
  - the classroom ready notice and email;
  - a classroom order shows no pickup code to the buyer;
  - BR .5 with pickup or classroom;
  - the pickup and classroom switches read and write.
- **Migration:** guardian lines without a child are deleted.

## Layers touched
- [x] Prisma migration `…_sto001_child_orders`, with the partial unique index in raw SQL.
- [x] Nest `store`:
  - children in `checkout/options`;
  - the BR .12 child check on cart writes and checkout;
  - cart `studentId` and moving a line;
  - delivery per child;
  - multi-order checkout and multi-order payment;
  - `present()` hiding the code on classroom orders;
  - `classroomDeliveryEnabled` and `pickupEnabled` in settings;
  - BR .5.
- [x] Notifications and `libs/auth`: the classroom ready wording and email variant.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular:
  - the *Comprando para* chips and their session choice;
  - add to cart for the child;
  - the cart grouped by *Para*, with the move select;
  - checkout delivery per child and its blocked state;
  - the multi-order confirmation;
  - the *Mis pedidos* and order page *Para* and *Entrega* columns;
  - the pickup and classroom switches in assistant step 2 and in *Configuración*;
  - specs.
- [x] e2e:
  - a new `store-child.after.spec.ts` in a project `after-store-child` that depends on `after-store-cart`, with `child` added to the `after` project's ignore list;
  - `store-cart.after`, `store-storefront.after` and `store-activation.after` updated to the new cart and checkout shape;
  - a seeded linked child without a class group, if the negative case needs one.
- [x] Tests: Nest unit (above), Angular specs, and Playwright tagged `@FR-STO-001.16`, `@FR-STO-001.17`, `@FR-STO-001.19` and `@BR-STO-001.12`.

## Out of scope for this slice
- **S17:**
  - the child and group on the board and in the order panel;
  - the delivery and group filters, and search by student;
  - the classroom delivery list and the order label.
- **S09 and S10:** the family account; digital items, which need no delivery.
- Filtering the catalog by the child's level (FRD §7).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated

### Built as decided, plus these calls taken while building:
- **Own child query, not `parent-home.service`.** `linkedChildOrThrow` answers 403 with another message and has no school or status filter, so `store-child.ts` has its own `buyableChildren` (linked, this store's school, `ACTIVE`) and `assertBuyerFor` (always `400` with the slice's message). It also holds the delivery rules (`childDeliveryMethods`, `selfDeliveryMethods`).
- **Guardian means role `PARENT`.** "Para mí" is allowed for any other role (teacher, staff, admin); a `PARENT` without a child is `400`. A teacher who is also linked to children gets the chips and "Para mí", and may add a child only when linked to them.
- **Migration.** `20261228120000_sto001_child_orders` deletes cart lines of every user linked as a guardian (`parents.userId`) and drops `store_cart_items_userId_variantId_key`. The two partial unique indexes (`…_user_variant_student_key` where the child is set, `…_user_variant_nostudent_key` where it isn't) exist only in the SQL, as in `ppl002_change_requests`. `prisma migrate diff` between the old and new schema gives exactly the other statements; Prisma doesn't know the partial indexes, so a future `migrate dev` against a database that has them may propose to drop them (as it would for the PPL-002 one). Not applied to any database.
- **Checkout options** also return, per child, `deliveryMethods` (classroom first) and, for the caller, `canBuyForMe`, `selfDeliveryMethods`, `pickupLocation` and `pickupHours`, so the checkout page needs no other call. A child's delivery that isn't offered, or a missing, repeated or foreign `deliveries` entry, is `409`/`400` before anything is written.
- **Payment.** `POST payments/process` takes `orderIds` (replacing `orderId`) and answers `{ orders }`; a simulated failure marks all of them `FAILED` (shown as *Pago pendiente*), and the buyer pays them one by one from *Mis pedidos*. Checkout answers `{ orders }` too.
- **Cart move.** `PATCH cart/items` takes `{ cartItemId, quantity?, studentId? }`; `studentId: null` moves a line to "Para mí" (teachers and staff). A line is found with `findMany` on user and size and matched on the child in memory; the partial index backs it up.
- **Storefront.** `BuyingFor` (`buying-for.service.ts`) loads the checkout options for the chips and keeps the choice in session storage per school; the header also says *En su salón* when the store has classroom delivery on. The cart and checkout read the same options.
- **Confirmation.** The route is `order-confirmation?ids=o1,o2`; a classroom order's next step is *"Lo entregamos en su salón cuando esté listo."* A classroom order that is *Listo* reads *Va a su salón* for the buyer in *Mis pedidos* and the order page, with no code.
- **Cart shape fix.** The cart API nests the product under the variant (`line.variant.product`), but the web cart read `line.product`, so the cart and checkout showed no name and 0.00. Pre-existing since the cart page was written; found in the S08 preview. `CartLine`, the cart page, checkout and `CartService.subtotal` read the real shape; the unit fixtures use it, and the cart e2e asserts the name and a total of price × quantity.
- **Failed card payment** with several orders goes to *Mis pedidos*; with one order it still goes to its page with `?pago=fallido`.
- **Notices.** The classroom ready notice and `storeOrderReadyEmail` (new `classroom` input, no pickup code) are in `store-notifications.ts` and `libs/auth`.
- **No migration test.** The deletion of guardian lines is plain SQL and has no unit test; the new e2e doesn't cover it either.
- **"Mí" only for a non-guardian.** The order the API shows carries `forSelf` (no child, not the back office, and the caller isn't a `PARENT`). *Mis pedidos*, the order page and the confirmation show the child, *Mí* / *Para mí* when `forSelf`, and *—* for a guardian's order without a child (`orderForText` in `store-format.ts`).
- **e2e.** `store-child.after.spec.ts` (project `after-store-child`, after `after-store-cart`) covers the Gherkin; it uses the seeded Ana, Beto and Carla and needs no new seed. The negative "child without a group" case is covered by unit tests only, so no extra student was seeded. `support/store-child.ts` holds the helpers the other store specs use to place an order for Ana; `store-cart`, `store-storefront`, `store-orders`, `store-managers` and `store-editor` use the new shapes.

