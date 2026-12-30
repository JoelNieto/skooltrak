# STO-001 — School store revamp (encender, administrar y comprar)

| | |
|---|---|
| **Status** | Shipped (S01–S20 on `main`, 2026-12-30) |
| **Context** | STO — School Store (see [capabilities](../capabilities.md#sto-school-store)) |
| **Owner** | Joel |
| **Last updated** | 2026-12-30 |
| **Related** | Design: [Skooltrak · Tienda escolar (rediseño)](https://claude.ai/artifact/UrG9VGCHEBea15zqWFn9vB) · [FIN-001](FIN-001-financing-module.md) (takes over FR-FIN-001.20 / FIN-001-S10, store orders in the family ledger) · [MOB-003](MOB-003-family-mobile-experience.md) (family app) · [COM-004](COM-004-parent-initiated-messages.md) (per-school handler pattern) · code: `apps/dashboard-backend/src/app/store/`, `apps/web-dashboard/src/app/store/` · outdated plan: `.cursor/plans/school_online_store_db85cb35.plan.md` (GraphQL / `web-store` remote; superseded by this FRD) |

## 1. Problem & outcome
Today every school that has a `slug` silently "has" a store. No one decides to open it, the *Tienda* menu item shows to every user whether the school sells anything or not, and there is no screen to set or change a school's store link (`school-form.ts` has no slug field; onboarding sends `slug: null`). Only org admins can run it, from `/store/:slug/admin`, so a kiosk employee needs organization-wide access. Orders move between statuses with no rules, cancelling doesn't return stock, the payment is a mock unrelated to the family account, a parent can't say which child an order is for or where to deliver it, and the mobile app has no store at all.

When this ships, an org admin **turns a store on or off per school** from one *Tiendas* page and sets it up in a short assistant (name and link, delivery, payment, managers, starting products). The store stays in **Borrador** (draft) until someone opens it, and the team can **pause** it with a message and a return date. **Store managers** (*encargados*), chosen per school, run the back office: a summary, an orders board (Nuevo → Preparando → Listo → Entregado), products with stock per size. Guardians buy on the web and in the app **for a specific child**, choose **classroom delivery or pickup**, and **charge the order to the family account** (or pay by card). They follow the order to a pickup code or, for event tickets, digital codes.

**Success metric (proposal, confirm):** in schools with an open store, ≥ 40 % of families place at least one order in the first term, and ≥ 90 % of orders reach *Entregado* within 3 school days of being placed.

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| School admin (`ORG_ADMIN`) | Turn stores on/off, run the activation assistant, choose managers, plus everything a manager can do, in every school | `Perm.MANAGE_STORE` | Organization (every school of `organizationId`) |
| Store manager (*encargado*): a `STAFF` or `TEACHER` member chosen for a school | Open/pause the store, edit its settings (except managers), manage products and categories, prepare/deliver/cancel orders, see the store summary | **new** `Perm.OPERATE_STORE` **and** a `StoreManager` row for that school | The schools where they are a manager |
| Parent / guardian | Browse an open or paused store, buy for a linked child, choose delivery and payment, follow and cancel their orders | `Perm.VIEW_STORE` | Stores of schools in the caller's organization where they have a linked child |
| Teacher / school office staff | Browse and buy for themselves (no child, no family account) | `Perm.VIEW_STORE` (**newly seeded for `STAFF`**) | Stores of schools in the caller's organization |
| Student | Browse only, no cart or checkout | `Perm.VIEW_STORE` | Stores of schools in the caller's organization |

New permission: **`Perm.OPERATE_STORE`**, "Run the school stores you manage: products, stock and orders". Seeded for `STAFF` and `TEACHER`. It grants nothing without a `StoreManager` row (BR .8). `ORG_ADMIN`/`SYSADMIN` get it through `ALL_PERMISSIONS`. `Perm.VIEW_STORE` is added to `STAFF`. Both are seeded in STO-001-S03.

## 3. Functional requirements

### Turning a store on and off
- **FR-STO-001.1**: An admin opens **Tiendas** and sees every school of the organization with its store status (*Apagada*, *Borrador*, *Abierta*, *En pausa*, plus the pause's return date), its link, its managers and its orders this month, and an on/off switch per school.
- **FR-STO-001.2**: An admin switches a school's store **on**, which creates it in *Borrador* and opens the activation assistant (FR .4). Switching it **off** makes it *Apagada*. When the store has open orders, the admin first confirms: *"¿Apagar la tienda de {colegio}? Las familias dejarán de verla en la web y en la app. Los {n} pedidos abiertos siguen en el back office para entregarlos."*
- **FR-STO-001.3**: When a school's store is *Apagada* or *Borrador*, buyers don't see it: no *Tienda* item in the web sidebar for that school, no row in the app, no entry in the store directory. Its link shows *"Esta tienda no está disponible."* Admins and the school's managers still reach the back office, and can preview a draft with *Ver como familia*.
- **FR-STO-001.4**: When a school's store is *Apagada*, an admin who opens *Tienda* for that school sees an empty state (*"Abre la tienda de {colegio}"*) with **Activar tienda**, which starts the assistant.

### Activation assistant and settings
- **FR-STO-001.5**: An admin completes the **activation assistant** in four steps, each saved as they go: (1) *Nombre y enlace* (store name, link `skooltrak.com/store/{slug}` with a live *Disponible* / taken check, short description, use the school's logo and colour); (2) *Entrega y pago* (pickup at the store with place and hours; classroom delivery; charge to the family account; card); (3) *Encargados* (pick staff and teachers, notify them of new orders); (4) *Productos y apertura* (start from the template or empty, FR .14; finish as *Borrador* or open now).
- **FR-STO-001.6**: An admin or manager **opens** a draft store and switches it between *Abierta* and *En pausa*. Pausing asks for a message for families, an optional return date, and what happens to open orders (*Seguir entregándolos* or *Cancelarlos y avisar*).
- **FR-STO-001.7**: An admin or manager edits the store's **Configuración**: name, link, description, delivery options, payment options, and the new-order notification. Only an admin edits the managers list (FR .8) and sees *Apagar tienda*.

### Store managers
- **FR-STO-001.8**: An admin adds or removes a school's **managers** from the organization's staff and teachers, in the assistant or in Configuración. A manager sees *Tienda* in the sidebar, with the count of new orders, for the schools they manage, and the back office for those schools only.

### Back office
- **FR-STO-001.9**: An admin or manager sees the store's **Resumen**: orders to prepare (with how many came in since yesterday), ready for pickup (and how many go to classrooms), sales this month (amount and order count), the amount still owed in family accounts (linking to Finanzas, admins only), the oldest open orders with a one-step action, low stock (BR .18) and this month's best sellers.
- **FR-STO-001.10**: An admin or manager works the **Pedidos** board: columns *Nuevos*, *Preparando*, *Listos para retirar* and *Entregados hoy*, with search by student, guardian or order number, and filters for delivery method and group. Selecting an order shows the child and group, who ordered it and when, the lines and total, the delivery, the payment and its status, and the family's note. They move the order one step forward (*Empezar a preparar*, *Marcar listo*, *Marcar entregado*) or cancel it, and print the classroom delivery list (grouped by group) and an order label.
- **FR-STO-001.11**: When an order becomes *Listo*, the buyer gets a notification with where to collect it (or that it goes to the child's classroom). When a manager cancels an order, the buyer gets a notification with the reason. When the store's setting is on, managers get a notification for each new order.
- **FR-STO-001.12**: An admin or manager sees **Productos** as a table by category: name, category, price, stock per size (*agotado* in red, low stock in yellow, BR .18) and a *Visible* switch. They can filter by *Todos / Visibles / Ocultos / Sin inventario*, search, and manage and reorder categories.
- **FR-STO-001.13**: An admin or manager edits a **product**: name, description, category, price, one photo, sizes with stock (with presets *Tallas de uniforme (4–16)*, *S · M · L · XL* and *Única*, and +/- stock controls), visible or not, and whether it is a *digital* product (event ticket) with an optional event date and time. The side panel shows total stock, units sold this year and units in open orders.
- **FR-STO-001.14**: In the assistant, an admin can start from the **uniforms and supplies template**. It creates hidden products (*Polo de diario*, *Pantalón*, *Falda*, *Suéter*, *Uniforme de educación física*, *Agenda escolar*, *Lonchera*, *Útiles básicos*) in the categories *Uniformes* and *Útiles*, with standard sizes, so managers only add prices and stock.

### Buying (web)
- **FR-STO-001.15**: A buyer browses an open or paused store: header with the store name, school logo and how delivery and payment work, categories, and product cards with price, size range and badges (*Agotado*, *Pocas unidades*, *Nuevo*, BR .18). A product page shows the description, the sizes (sold-out sizes disabled), the stock note (*"Quedan 2 en talla 10."*) and the quantity.
- **FR-STO-001.16**: A guardian chooses **which linked child** each item is for (*Comprando para* / *Para*). The cart groups lines by child (and a *Para mí* group for staff and teachers).
- **FR-STO-001.17**: For each child, a guardian chooses the **delivery**: *En su salón · {grupo}* or *Retiro en la tienda* (place and hours), among those the store offers (BR .13). Digital items need no delivery choice.
- **FR-STO-001.18**: A buyer **checks out**: an optional note for the store, a payment method among those allowed to them (BR .14), *Confirmar pedido · $X* (family account, or pay at pickup) or *Pagar $X* (card). They then see the order number(s) and what happens next.
- **FR-STO-001.19**: A buyer sees **Mis pedidos**: *En curso* and *Anteriores*, each with its number, status, child, delivery and amount. A ready order shows the **pickup code** (*"Muestra este código en el kiosco"*), and a digital order shows its ticket codes. A buyer can cancel an order while it is *Nuevo*.
- **FR-STO-001.20**: When the store is *En pausa*, buyers still see the catalog with the pause message and return date (*"En pausa hasta el 8 ene"*). Adding to the cart and checking out are disabled. *Avisarme cuando abra* subscribes them to one notification when the store reopens.

### Family account
- **FR-STO-001.21**: A guardian with a family account in that school can pay with **Cargar a mi cuenta familiar**. Each order becomes a `STORE_ORDER` charge on that account, due on the order date, shown under *Tienda* in Estado de cuenta, and paid through family checkout or at the front desk like any charge. The order's payment status follows the charge. *(This takes over FR-FIN-001.20 and slice FIN-001-S10.)*

### Digital products
- **FR-STO-001.22**: Buying a **digital** product (e.g. *Entrada · Festival navideño*) issues one code per unit once the order is confirmed (charged to the account, or paid by card). The order goes straight to *Entregado*, and the codes show in Mis pedidos and in the order detail of the back office.

### Mobile app
- **FR-STO-001.23**: In the family app, the *Más* grid (MOB-003 FR .23; *amended 2026-12-28*, it was a row on the *Más* page) shows a **Tienda** tile for each open or paused store of the guardian's children's schools in the active organization. It opens the store home (child chips, categories, an event banner, a 2-column product grid, *Mis pedidos* and the cart with its count), then the product page, the cart (grouped by child, delivery per child, payment), the confirmation (order tracker *Recibido · Preparando · Listo · Entregado*) and Mis pedidos, all as on the web (FR .15–.22).

## 4. Business rules
- **BR-STO-001.1**: Each school's store has one status: `OFF` (no `StoreSettings` row, or status `OFF`), `DRAFT`, `OPEN` or `PAUSED`. Only `Perm.MANAGE_STORE` turns a store on (`OFF → DRAFT`) or off (`→ OFF`). An `OPERATE_STORE` caller gets `403 Solo la administración puede encender o apagar la tienda.` Managers move `DRAFT → OPEN` and `OPEN ↔ PAUSED`. Any other change is `409 Cambio de estado no permitido.`
- **BR-STO-001.2**: The buyer endpoints (catalog, product, cart, checkout, payment) answer `404 Tienda no disponible.` for a school whose store is `OFF` or `DRAFT`, unless the caller is an admin or a manager of that school (preview). When it is `PAUSED`, the catalog is readable, but adding to the cart and checking out answer `409 La tienda está en pausa.` *Mis pedidos* and order detail work whatever the store's status, so families keep seeing open orders after a store is paused or turned off.
- **BR-STO-001.3**: The store directory and the by-link lookup only return schools of the **caller's organization** whose store is `OPEN` or `PAUSED`, plus `DRAFT` stores for admins and the school's managers. Any other link answers `404 Tienda no disponible.`
- **BR-STO-001.4**: A store link (`School.slug`) is 3–40 characters from `a–z`, `0–9` and `-`, starting and ending with a letter or digit, and unique across the platform. A taken link gives `409 Ese enlace ya está en uso.` and an invalid one gives `400 Enlace no válido.` After a change, the old link answers 404.
- **BR-STO-001.5**: A store opens (`DRAFT → OPEN`) only when it has a link (`School.slug`), at least one visible product with stock, at least one delivery method and at least one payment method. Otherwise: `409 Para abrir la tienda falta: {lista}` (*un enlace para la tienda*, *un producto visible con inventario*, *una forma de entrega*, *una forma de pago*). The assistant can always finish as `DRAFT`. *(Link added 2026-12-09 in S02: a store switched on for a school without a slug can't be reached.)*
- **BR-STO-001.6**: A `PAUSED` store whose `reopensAt` has passed (school time zone) counts as `OPEN` for reads and checkout. It is stored as `OPEN` on its next write. When it reopens, *Avisarme cuando abra* subscribers get one notification. Pausing with *Cancelarlos y avisar* cancels every order still *Nuevo* or *Preparando*, as in BR .10.
- **BR-STO-001.7**: Turning a store off keeps its products, categories, orders, charges and settings, and turning it back on returns it to `DRAFT` with all of them. Open orders stay in the back office for admins and managers until they are delivered or cancelled.
- **BR-STO-001.8**: A store manager is a `StoreManager` row (`schoolId`, `userId`) for a member of the same organization whose role is `STAFF` or `TEACHER`. Anyone else gives `400 Solo personal o docentes pueden ser encargados.` A caller with `OPERATE_STORE` but no row for that school gets `403 No eres encargado de esta tienda.` on every back-office endpoint of that school. Managers can't change the managers list (`403`). Admins (`MANAGE_STORE`) need no row.
- **BR-STO-001.9**: Order statuses go one step at a time: *Nuevo* (`PENDING`, or `CONFIRMED` for card-paid orders) → `PROCESSING` (*Preparando*) → `READY` (*Listo*) → `DELIVERED` (*Entregado*). One step back is allowed (an undo), except out of `DELIVERED` after the school day it was delivered. `CANCELLED` can be reached from any status before `DELIVERED`. `DELIVERED` and `CANCELLED` are final. Anything else gives `409 Cambio de estado no permitido.`
- **BR-STO-001.10**: Cancelling an order puts each line's quantity back into its variant's stock, in the same transaction. A buyer can only cancel a *Nuevo* order (`409 El pedido ya está en preparación.`). A manager's cancel needs a reason. An unpaid `STORE_ORDER` charge is cancelled with it. If that charge is already paid, cancelling gives `409 No se puede cancelar: el cargo ya fue pagado.` (BR-FIN-001.20), and the refund goes through FIN. A card-paid order is marked `REFUNDED` (mock, BR .14).
- **BR-STO-001.11**: Stock is checked when a line is added to the cart and again at checkout, inside the transaction that decrements it. Too little stock gives `409 Stock insuficiente para: {producto} ({talla})` (today the API answers `403`). A hidden product, or one in a hidden category, can't be added (`409 Producto no disponible.`).
- **BR-STO-001.12**: Who can buy: guardians, for a child linked to them who is actively enrolled in that school (anything else: `400 Ese estudiante no está vinculado a tu cuenta en esta escuela.`); teachers and staff of the organization, for themselves. Students can't have a cart or check out: `403 Los estudiantes no pueden comprar en la tienda.`, and the UI hides the buttons.
- **BR-STO-001.13**: Classroom delivery is offered only when the store enables it and the child has a class group in the school's current year. The group's name is snapshotted on the order. Pickup is offered only when the store enables it. A staff or teacher purchase is always pickup (or digital).
- **BR-STO-001.14**: Payment methods: *Cargar a mi cuenta familiar* (`FAMILY_ACCOUNT`) only for a guardian with a family account in that school, when the store enables it. *Tarjeta* (`CARD`, the store's mock payment until a real provider exists) when the store enables it. *Pagar al retirar* (`COUNTER`) always offered to teachers and staff, and to guardians only when neither of the others is available to them. When no method applies: `409 No hay un método de pago disponible para ti en esta tienda.` A `COUNTER` order is marked paid by a manager when it is delivered.
- **BR-STO-001.15**: A `FAMILY_ACCOUNT` order creates its `STORE_ORDER` charge in the checkout transaction: description *"Tienda · {número} · {estudiante}"*, net amount equal to the order total, no discounts (BR-FIN-001.8), due on the order date (BR-FIN-001.20). The order's `paymentStatus` mirrors the charge (`PENDING` / `PAID`, and the charge's cancellation cancels the order).
- **BR-STO-001.16**: Checkout creates **one order per child** (and one for the buyer's own items), split again when a group mixes physical and digital items. Each order gets the school's next number, shown as `T-0001`, and a random 4-digit **pickup code** that the buyer sees only once the order is `READY`. Managers see the code to check it at pickup.
- **BR-STO-001.17**: A digital product has no sizes beyond *Única* and no delivery. Its codes (8 characters, unique per school) are issued when the order is confirmed (checkout for `FAMILY_ACCOUNT` and `COUNTER`, a successful payment for `CARD`), and the order then goes to `DELIVERED`. A manager can cancel a delivered digital order until the event: its codes are voided (kept, shown as *Anulada*), the seats go back on sale, a card payment is marked `REFUNDED`, an unpaid `STORE_ORDER` charge is cancelled, and what was paid on the charge becomes saldo a favor (the exception to BR .10's paid-charge 409). After the event: `409 El evento ya pasó.` *(S20, decided 2026-12-13.)*
- **BR-STO-001.18**: *Low stock* is 1–5 units left in a size, and *Agotado* is 0 (in every size, for the product badge). The *Nuevo* badge lasts 14 days from the moment a product first becomes visible. The sidebar badge on *Tienda* counts orders still *Nuevo*, for admins and managers only.
- **BR-STO-001.19**: The mock card payment (`POST /v1/store/payments/process`) is accepted only for the caller's own `CARD` order that is still unpaid and not cancelled. Otherwise: `409 Este pedido no se puede pagar.`
- **BR-STO-001.20**: A product can't be made visible with a price of zero or less: `400 Pon un precio antes de mostrar el producto.` Template products start hidden with no price.

## 5. Data
- **New enum** `StoreStatus { OFF DRAFT OPEN PAUSED }`.
- **New** `StoreSettings` (one per school): `schoolId @unique`, `status`, `name`, `description?`, `useSchoolBranding`, `pickupEnabled`, `pickupLocation?`, `pickupHours?`, `classroomDeliveryEnabled`, `chargeToAccountEnabled`, `cardEnabled`, `notifyManagers`, `pauseMessage?`, `reopensAt?`, `orderSequence Int`, `openedAt?`, timestamps. The link stays on `School.slug`.
- **New** `StoreManager`: `schoolId`, `userId`, `addedById?`, `createdAt`, `@@unique([schoolId, userId])` (same shape as `SchoolInboxHandler`).
- **New** `StoreReopenSubscription`: `schoolId`, `userId`, `@@unique([schoolId, userId])`. Rows are deleted after the reopen notification.
- `StoreProduct` (new fields): `fulfillment StoreFulfillment { PICKUP DIGITAL } @default(PICKUP)`, `eventAt?`, `firstVisibleAt?`.
- `StoreCartItem` (new field): `studentId?`. Uniqueness becomes (`userId`, `variantId`, `studentId`). A null `studentId` must still be unique per user and variant, either with a partial index or with a `forSelf` sentinel decided in S08.
- `StoreOrder` (new fields): `number Int` (`@@unique([schoolId, number])`), `studentId?`, `classGroupName?` (snapshot), `deliveryMethod StoreDeliveryMethod { PICKUP CLASSROOM DIGITAL }`, `paymentMethod StorePaymentMethod { FAMILY_ACCOUNT CARD COUNTER }`, `pickupCode String?`, `readyAt?`, `deliveredAt?`, `deliveredById?`, `cancelledAt?`, `cancelledById?`, `cancelReason?`.
- **New** `StoreTicket`: `schoolId`, `orderItemId`, `code`, `createdAt`, `@@unique([schoolId, code])`.
- `Charge` (FIN): `storeOrderId? @unique`, linking a `STORE_ORDER` charge to its order (FIN-001 §5 already plans it). `ChargeSource.STORE_ORDER` already exists.
- **Migration of today's stores (Q1, decided):** each school with a `slug` and at least one active product gets `StoreSettings` with `status OPEN`, `name "Tienda {shortName}"`, pickup and card enabled, and the family account off until S09. Every other school has no row (`OFF`). Existing orders get numbers in creation order, `deliveryMethod PICKUP`, `paymentMethod CARD`.
- Tenancy: every read and write filters on `school.organizationId = caller's organizationId`. Manager endpoints also require a `StoreManager` row for that school unless the caller has `MANAGE_STORE` (BR .8). Buyer reads of orders are restricted to `userId = caller`.
- Audit: status changes of the store and of orders record who and when (`openedAt`, `readyAt`, `deliveredById`, `cancelledById`, `cancelReason`). Charges are audited by FIN.

## 6. API surface
Existing paths keep their shape unless noted. Admin paths take `schoolId`, not the slug, so draft stores without a link work.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/store/manage/schools` | Tiendas: every school with store status, link, managers, orders this month (admins); managed schools only (managers) | `MANAGE_STORE`, `OPERATE_STORE` | .1 .8 |
| `PUT /api/v1/store/manage/schools/:schoolId/enabled` | Turn on (`DRAFT`) / off (`OFF`); returns open-order count for the confirmation | `MANAGE_STORE` | .2 |
| `GET/PATCH /api/v1/store/manage/schools/:schoolId/settings` | Read / save store settings (assistant steps and Configuración), slug included | `MANAGE_STORE`, `OPERATE_STORE` | .5 .7 |
| `GET /api/v1/store/manage/slug-availability?slug=` | Live *Disponible* check | `MANAGE_STORE`, `OPERATE_STORE` | .5 |
| `POST /api/v1/store/manage/schools/:schoolId/status` | Open / pause (message, return date, open-orders choice) / resume | `MANAGE_STORE`, `OPERATE_STORE` | .6 |
| `GET/POST/DELETE /api/v1/store/manage/schools/:schoolId/managers` | List / add / remove managers | `MANAGE_STORE` (`GET` also `OPERATE_STORE`) | .8 |
| `POST /api/v1/store/manage/schools/:schoolId/template` | Create the template products | `MANAGE_STORE` | .14 |
| `GET /api/v1/store/manage/schools/:schoolId/summary` | Resumen KPIs and lists | `MANAGE_STORE`, `OPERATE_STORE` | .9 |
| `GET /api/v1/store/admin/orders` *(existing, gains filters + paging)* · `PATCH /api/v1/store/admin/orders/status` *(existing, gains BR .9 / .10 + reason)* | Orders board and transitions | `MANAGE_STORE`, `OPERATE_STORE` *(today `MANAGE_STORE` only)* | .10 .11 |
| `GET/POST/PATCH/DELETE /api/v1/store/admin/products`, `…/admin/categories` *(existing)* | Products, sizes, stock, visibility, digital flag | `MANAGE_STORE`, `OPERATE_STORE` | .12 .13 |
| `GET /api/v1/store/public/schools` · `GET /api/v1/store/public/schools/by-slug/:slug` *(existing, scoped per BR .3)* | Directory and link lookup | signed in | .3 .15 |
| `GET /api/v1/store/categories`, `…/products`, `…/products/:id` *(existing, BR .2)* | Catalog | `VIEW_STORE` | .15 .20 |
| `GET/POST/PATCH/DELETE /api/v1/store/cart…` *(existing; lines gain `studentId`)* | Cart per child | `VIEW_STORE` | .16 |
| `GET /api/v1/store/checkout/options?schoolId=` | Allowed delivery per child, and payment methods for the caller | `VIEW_STORE` | .17 .18 |
| `POST /api/v1/store/checkout` *(existing; gains delivery per child, payment method; returns several orders)* | Place orders | `VIEW_STORE` | .18 .21 .22 |
| `POST /api/v1/store/payments/process` *(existing, BR .19)* | Mock card payment | `VIEW_STORE` | .18 |
| `GET /api/v1/store/orders`, `…/orders/:id` *(existing)* · `POST /api/v1/store/orders/:id/cancel` | Mis pedidos, cancel while *Nuevo* | `VIEW_STORE` | .19 |
| `POST/DELETE /api/v1/store/schools/:schoolId/reopen-subscription` | *Avisarme cuando abra* | `VIEW_STORE` | .20 |

Events and side effects: `Notification` rows for *order ready*, *order cancelled*, *new order* (managers, when enabled) and *store reopened*. Push goes out once MOB-002's native push ships, and email reuses `ResendService` and the shared email layout. Checkout calls FIN to create the `STORE_ORDER` charge (FR .21). FIN's charge cancellation and payment events update the order's `paymentStatus`.

## 7. UX
Design: [Skooltrak · Tienda escolar (rediseño)](https://claude.ai/artifact/UrG9VGCHEBea15zqWFn9vB). It has 17 artboards: admin Tiendas, store off, the assistant, Resumen, Pedidos, Productos, the product editor, Configuración, the web catalog, product and cart, and the mobile store, product, cart, confirmation, Mis pedidos and paused store. Where the design and this FRD differ, the FRD wins:
- No per-level product visibility (out of scope). The *Comprando para* chips choose the child and don't filter the catalog, so the copy *"Mostramos lo de su nivel"* goes.
- No per-size price and no per-order limit in the product editor (out of scope).
- Each child gets its own order number (BR .16). The confirmation lists them.
- The family-account confirmation says the charge is due on the order date (BR .15), not *"Vence con la mensualidad de enero"*.

Entry points:
- Admins: the sidebar *Tienda* item goes to `/store/manage` (*Tiendas*), and per school to `/store/manage/:schoolId/{resumen|pedidos|productos|configuracion}`, `/store/manage/:schoolId/activar` (assistant) and the empty state when `OFF`.
- Managers: the same routes, landing on their only school's *Resumen* when they manage one store.
- Buyers: `/store` (directory, BR .3) and `/store/:slug` (catalog, product, cart, Mis pedidos). The sidebar *Tienda* shows only when the current school's store is `OPEN` or `PAUSED`.
- Mobile: a *Tienda* tile in the *Más* grid (FR .23; *amended 2026-12-28*).

States: store off (empty state), draft (banner *"Borrador · las familias aún no la ven"* in the back office and on the preview), paused (banner + disabled buttons), empty catalog, empty orders column, loading skeletons, error toasts with the API's message, no permission (`403` → *"No tienes acceso a esta tienda."*).

Components: `libs/ui` primitives only (cards, pill badges, switch, segmented control, stepper, table, sheet on mobile), semantic tokens, no raw palette colours. Product photos keep the single `imageUrl` upload. Icons come from the `ui-icon` registry (`shopping-bag`, `shirt`, `book`, `ticket`, `clipboard`, `map-pin`).

## 8. Non-functional
- Accessibility: the switches are real `role="switch"` inputs with labels, size pickers are radio groups, touch targets are ≥ 44 px, and status is never shown by colour alone (each status pill has a word).
- i18n: the UI is in Spanish. Money uses the school's `currencyCode`.
- Privacy (minors): order lists show the child's name and group only to admins, the store's managers and the buyer. Notifications on the lock screen never name the child (MOB-002 rule).
- Performance: the orders board pages by column (50 per column). The Resumen is computed from indexed queries on `schoolId`, `status` and `createdAt`.
- Mobile: the store screens follow MOB-003's patterns. The product page, cart and confirmation fill the screen with a fixed bottom action bar. Data last loaded stays readable offline (MOB-003 S06), and checkout needs a connection.

## 9. Out of scope
- Showing products only to some levels or grades.
- Per-size price, per-order limits, several photos per product.
- A real card provider, and refunds of card payments beyond the mock `REFUNDED` mark.
- Scanning or redeeming ticket codes at the event.
- Stores shared by several schools, and a public store without sign-in.
- Purchase reports and CSV export beyond the Resumen.
- Buying across organizations in one cart (the mobile row only lists stores in the active organization).

## 10. Open questions
- [x] **Q-A**: Who runs a store day to day? **Per-school managers (`StoreManager` + `OPERATE_STORE`); admins run every store.** *(decided 2026-12-09)*
- [x] **Q-B**: Where does charging store orders to the family account live? **In STO-001 (FR .21, slice S09). FIN-001-S10 points here.** *(decided 2026-12-09)*
- [x] **Q-C**: Which new ideas are in? **Buying for a child + classroom delivery, pickup code + digital items, the starter template. Per-level visibility is out.** *(decided 2026-12-09)*
- [x] **Q-D**: Who buys? **Guardians (for a child) and teachers/staff (for themselves). Students browse only.** *(decided 2026-12-09)*
- [x] **Q1**: Migration of today's stores. **Schools that already have a slug and at least one active product stay open (`OPEN`); every other school starts `OFF`.** *(decided 2026-12-09)*
- [x] **Q2**: Which stores does a guardian with children in two organizations see? **The active organization's only (FR .23), as for messages in the web app.** *(decided 2026-12-27)*
- [ ] **Q3**: Confirm the success metric. *(Can be deferred.)*
- [x] **Q4**: Is the uniforms and supplies template the same for every school, or set per organization by the platform admin? **The same for every school; per-organization templates can be a later slice.** *(decided 2026-12-12)*

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [STO-001-S01](../slices/STO-001-S01-store-switch-per-school.md) | Store switch per school: Tiendas page, on/off, families only see open stores | .1 .2 .3 · BR .1 .2 .3 .7 | Done |
| [STO-001-S02](../slices/STO-001-S02-activation-assistant.md) | Activation assistant, draft/open/pause, Configuración, link editor | .4 .5 .6 .7 (.20 banner) · BR .4 .5 .6 | Done |
| [STO-001-S03](../slices/STO-001-S03-store-managers.md) | Store managers per school (`OPERATE_STORE`, `StoreManager`), Encargados step, new-order notification and badge | .8 (.5 .7 .11 parts) · BR .1 .8 .18 | Done |
| [STO-001-S04](../slices/STO-001-S04-orders-board.md) | Orders board, status rules with undo, cancel with stock back, order numbers and pickup code, ready/cancel notifications (Resumen moved to S13; child, group and printing to S08) | .10 .11 · BR .9 .10 .16 (.11 part) | Done |
| [STO-001-S05](../slices/STO-001-S05-products-table.md) | Products table: by category, stock per size, Visible switch, filters, categories order and visibility (editor moved to S14, digital flag to S10) | .12 · BR .11 .18 .20 | Done |
| [STO-001-S06](../slices/STO-001-S06-starter-template.md) | Uniforms and supplies starter template: same for every school, skips existing names, offered in assistant step 4 and on an empty Productos page | .14 · BR .20 | Done |
| [STO-001-S07](../slices/STO-001-S07-storefront-browse.md) | Web storefront: catalog with badges and size range, product page (sizes, stock note, quantity), paused store with *Avisarme cuando abra* and the reopen notification, students can't buy, card-payment guard (cart and Mis pedidos moved to S16 on 2026-12-12) | .15 .20 · BR .6 .12 .18 .19 | Done |
| [STO-001-S08](../slices/STO-001-S08-buy-for-a-child.md) | Buy for a child: *Comprando para*, cart by child, *Para mí* for staff and teachers, delivery per child (classroom and pickup switches), one order per child paid at once, classroom ready notice (pickup code shipped in S04; back office moved to S17 on 2026-12-13) | .16 .17 · BR .5 .12 .13 .16 | Done |
| [STO-001-S09](../slices/STO-001-S09-family-account.md) | Charge to the family account: switch in Entrega y pago (off by default), method when every child in the cart has an account, one STORE_ORDER charge per order, payment status follows the charge, cancel rules (replaces FIN-001-S10; Resumen tile and Tarjeta switch moved to S19 on 2026-12-13) | .18 .21 · BR .5 .10 .14 .15 | Done |
| [STO-001-S10](../slices/STO-001-S10-digital-products.md) | Digital products and ticket codes: digital switch, required event date and Única-only seats in the editor, Entrada digital badge and Evento finalizado, its own digital order per child, card or family account only, one code per unit issued on confirmation, order Entregado (after-sale moved to S20 on 2026-12-13); also the Mis pedidos header link and a store design pass | .22 .13 (part) .17 (part) · BR .16 .17 | Done |
| [STO-001-S11](../slices/STO-001-S11-mobile-browse.md) | Mobile: store home, product page, Mis pedidos (read); child chips moved to S12 | .23 (browse) | Done |
| [STO-001-S12](../slices/STO-001-S12-mobile-buy.md) | Mobile: child chips, cart with delivery and payment on one screen, confirmation, cancel and pay an order | .23 (buy) | Done |
| [STO-001-S13](../slices/STO-001-S13-resumen.md) | Resumen: KPIs, oldest open orders with a one-step action, low stock, best sellers; stores land on it (split from S04 on 2026-12-10; built right after S04; family-account amount moves to S09) | .9 · BR .18 | Done |
| [STO-001-S14](../slices/STO-001-S14-product-editor.md) | Product editor: size presets, +/- stock saved as changes, sizes in open orders can't be removed, side panel (total stock, sold this year, in open orders), price rule on edits (photo upload moved to S15; split from S05 on 2026-12-10) | .13 · BR .18 .20 | Done |
| [STO-001-S15](../slices/STO-001-S15-product-photo.md) | Product photo upload: one JPEG/PNG/WebP up to 2 MB per product, signed links in the catalog and back office, placeholder, link field removed, file storage driver for e2e (split from S14 on 2026-12-10) | .13 (photo) | Done |
| [STO-001-S16](../slices/STO-001-S16-cart-and-orders.md) | Web cart, checkout (card and pay at pickup, note), confirmation, Mis pedidos *En curso* / *Anteriores* with pay later and cancel while *Nuevo* (split from S07 on 2026-12-12) | .18 (without child, delivery and family account) .19 · BR .10 .14 | Done |
| [STO-001-S17](../slices/STO-001-S17-board-child-orders.md) | Orders board for child orders: child, group and delivery on cards and panel, delivery and group filters, search by student, group snapshot on every child order, Resumen *"{n} van a salones"* (split from S08 on 2026-12-13; printing moved to S18) | .10 (.9 part) · BR .13 | Done |
| [STO-001-S18](../slices/STO-001-S18-printing.md) | Printing: classroom delivery list of Listo classroom orders, one Letter page per group with a Recibido box, and a half-letter order label from the panel (split from S17 on 2026-12-13) | .10 (print) · BR .16 | Done |
| [STO-001-S19](../slices/STO-001-S19-owed-tile-and-card-switch.md) | *Por cobrar en cuentas familiares* tile on the Resumen (unpaid store charges, admins only, links to Finanzas) and the *Pagos con tarjeta* switch in Entrega y pago (split from S09 on 2026-12-13) | .9 (part) .5 · BR .14 | Done |
| [STO-001-S20](../slices/STO-001-S20-digital-after-sale.md) | After the digital sale: Digital filter on the board listing upcoming-event ticket orders, a manager cancelling a delivered ticket order until the event (codes voided, seats back on sale, card Reembolsado, unpaid charge cancelled, paid charge to saldo a favor), codes email and Entradas anuladas notice (split from S10 on 2026-12-13) | .10 (part) .22 · BR .10 .17 | Done |
