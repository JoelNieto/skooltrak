# STO-001-S03 — Store managers per school

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.5 (step *Encargados*), .7 (managers list and new-order notification), .8, .11 (new order, in-app only) · BR-STO-001.1 (manager transitions), .8, .18 (sidebar badge) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S03-store-managers` |
| **Estimate** | 3 days |

## User-visible outcome
"As a school admin I choose who runs each store: staff members and teachers, per school. As one of those *encargados* I see *Tienda* in my sidebar with the count of new orders, I run the stores I manage (open, pause, Configuración, products and orders), and I get a notification for each new order. I can't reach the stores I don't manage."

## Decisions taken in this slice
- **New permission `Perm.OPERATE_STORE`**, *"Administrar las tiendas escolares que tienes a cargo: productos, inventario y pedidos"*. It goes in the three copies that must agree: `libs/auth/.../permissions.constants.ts`, the enum in `prisma/scripts/seed-roles-permissions.ts`, and the expectations in `permissions.constants.spec.ts`. It is seeded for `STAFF` and `TEACHER`, and `ORG_ADMIN`/`SYSADMIN` get it through `ALL_PERMISSIONS`. `VIEW_STORE` is added to `STAFF`. Existing organizations get both through the deploy's `db:add-roles-permissions`, as COM-004 did with `COMMUNICATION_INBOX`. No SQL inserts permissions.
- **`StoreManager`** (`schoolId`, `userId`, `addedById?`, `createdAt`, `@@unique([schoolId, userId])`, `@@index([userId])`), with cascade on school and user deletion, shaped like `SchoolInboxHandler`. **`StoreSettings.notifyManagers`** is a `Boolean` that defaults to `true`.
- **Who can be a manager (BR .8, as the FRD says):** a user of the school's organization, not banned, whose role is `STAFF` or `TEACHER`. Anyone else, including a user of another organization, gets `400 Solo personal o docentes pueden ser encargados.` The picker lists only eligible people. It is a plain `<select uiSelect>`, as in `admin/components/school-inbox-handlers.ts`.
- **One access check for every back-office endpoint.** `assertCanOperate(user, schoolId)` in `store-access.ts` passes for `MANAGE_STORE`. With `OPERATE_STORE` it needs a `StoreManager` row for that school, otherwise `403 No eres encargado de esta tienda.` It guards:
  - the settings, link check, status and managers routes in `store-manage.controller.ts`;
  - the products, categories and orders admin routes in `store.controller.ts`. Endpoints that take a product, category or order id resolve its school first.

  Both controllers move from `MANAGE_STORE` to `MANAGE_STORE` **or** `OPERATE_STORE`. `PUT …/enabled` stays `MANAGE_STORE` only. A manager calling it gets `403 Solo la administración puede encender o apagar la tienda.` (BR .1).
- **Manager powers:** a manager opens a draft, pauses, resumes (S02's transitions), edits Configuración (name, link, description, pickup, `notifyManagers`) and runs products, categories and orders. A manager can't turn the store on or off, and can't change the managers list: `POST`/`DELETE …/managers` answer `403 Solo la administración puede cambiar los encargados.`
- **Tiendas for managers.** `GET manage/schools` returns every school of the organization to admins, and to managers only the schools they manage. Each row gains `managers` (names). Managers see no on/off switch, and the page title stays *Tiendas*. A manager of exactly one store who opens `/store/manage` lands on that store's `configuracion`. S04 changes this landing to *Resumen*.
- **Sidebar (BR .18).** A new `GET manage/badge` answers `{ schools, newOrders }`. `schools` counts the stores the caller manages (all of the organization's for admins). `newOrders` counts orders in those schools whose status is `PENDING` or `CONFIRMED` (*Nuevo*, BR .9). The admin's *Tienda* item uses the same endpoint, polled every 120 s like the cart count. Logic in `nav-pages.ts`:
  - `MANAGE_STORE`, or `OPERATE_STORE` with `schools > 0`: *Tienda* goes to `/store/manage` with the `newOrders` count;
  - otherwise the buyer item, as today (OPEN/PAUSED store, cart count).
  - A manager who also buys reaches the storefront from the store's row (*Ver tienda*).
- **Front-end guards.** `manageStoreGuard` also lets `OPERATE_STORE` in. The server decides per school. A `403` on a back-office page shows *"No tienes acceso a esta tienda."* (FRD §7). In the storefront header, *Más acciones → Administrar tienda* shows to admins and to managers of that school. The by-link lookup gains `canOperate`.
- **Assistant and Configuración.** Step 3 of the assistant is now *Encargados*, between *Entrega y pago* and *Productos y apertura*. It has the picker, the list with *Quitar*, and the switch *"Avisar a los encargados de cada pedido nuevo"*. Configuración gets an *Encargados* section: admins edit it, and managers see the list read-only plus the notification switch. *Apagar tienda* stays admin-only.
- **New-order notification (FR .11, part).** After the checkout transaction, if `notifyManagers` is on, each manager of that school gets one `Notification`:
  - type `STORE_ORDER_NEW`, title *"Pedido nuevo en {tienda}"*, message *"{n} artículo(s) · {total}"*. No child's name (FRD §8);
  - push through `PushService.sendToUser` when it is available, as in `inbox.service.ts`;
  - it follows `change-request-notifications.ts`: a helper wrapped in try/catch, so a failed notification never fails a checkout.

  Admins aren't notified (they have the badge). Email arrives with S04's ready/cancelled notifications, so the store's email layout is built once.

Built as decided, plus these calls taken while building:
- **Migration `20261223120000_sto001_store_managers`**: adds `store_settings.notifyManagers` (default `true`) and `store_managers` with its two indexes and three foreign keys. Not applied to `skooltrak-dev`.
- **`assertCanOperate` lives in `store-access.ts`** next to `canPreviewStore` and takes the caller's `userId`. It checks the school's organization first (403 `Escuela no encontrada o sin acceso.`), so an admin of another organization is refused before any role logic. `isStoreAdmin` is `canPreviewStore` (admin role or `MANAGE_STORE`).
- **`PermissionsGuard` is any-of**, so `@RequirePermissions(MANAGE_STORE, OPERATE_STORE)` lets both in at the door and the service decides per school. `enabled` and the managers writes use the same decorator and refuse in the service with the specific messages. `GET …/managers/candidates` is admin-only as well.
- **Managers `GET` hides emails** from managers (`email: null`); admins get them. Names come with the role (*Docente* / *Personal de la escuela*) in the picker.
- **A manager previews a draft store** (BR .2 and .3): `assertStoreAvailable`, the by-link lookup and the store directory let the school's managers through while the store is `DRAFT`. Without it *Ver como familia* and *Ver tienda* would be dead ends for the people who open it.
- **`GET manage/schools` answers `200 []` to a teacher who manages nothing** (it is scoped, not per school), while settings, status, managers, products, categories and orders answer `403`.
- **The new-order notification is `notifications/store-notifications.ts`** (`STORE_ORDER_NEW`), called from `checkout` after the transaction through a try/catch. It links to `/store/manage`. The push uses `routine` urgency and carries the same title and body; `PushService.sendToUser` only delivers to guardians today (MOB-002), so for managers it is a no-op until push opens to staff. It doesn't skip a manager who is also the buyer.
- **Sidebar**: `storeNavItem` (exported from `nav-pages.ts`) holds the BR .18 logic and is unit tested; the badge request runs only for callers with `MANAGE_STORE` or `OPERATE_STORE`. Admins now also see the new-orders count on *Tienda*.
- **A back-office `403` shows *"No tienes acceso a esta tienda."*** in Configuración, in the store entry page and in the `/store/:slug/admin` shell (which probes the managers list).
- **e2e**: `store-managers.after.spec.ts` runs in its own project `after-store-managers` (depends on `after`, excluded from it), because `store-activation.after.spec.ts` lives in `after`. The activation spec gained the *Encargados* step. The spec sets the store name and `notifyManagers` itself and restores `Tienda {shortName}` at the end.

## Acceptance criteria
```gherkin
@FR-STO-001.8
Given I am the admin
When I add "Sofía Secretaría" as encargada in the Configuración of "Colegio E2E"
Then she is listed under Encargados
And the picker doesn't offer the parent or the student
And Tiendas shows "Sofía Secretaría" in the row of "Colegio E2E"

@FR-STO-001.8
Given "Sofía Secretaría" manages "Colegio E2E"
When she signs in
Then the sidebar shows "Tienda" with the count of new orders
And Tienda opens the Configuración of "Colegio E2E", with no "Apagar tienda" and the Encargados list read-only
And in its back office she sees the parent's open order under Pedidos
And she can pause the store and resume it

@FR-STO-001.8
Given "Sofía Secretaría" manages only "Colegio E2E"
When she opens the back office of "Colegio E2E Anexo"
Then she sees "No tienes acceso a esta tienda."

@FR-STO-001.11
Given "Sofía Secretaría" manages "Colegio E2E" and the new-order notification is on
When the parent places an order there
Then she has a notification "Pedido nuevo en Tienda del Colegio E2E"

@FR-STO-001.8
When the admin removes "Sofía Secretaría" from Encargados
Then her sidebar shows the buyer "Tienda" again and the back office of "Colegio E2E" refuses her

@FR-STO-001.8
Given I am the teacher, who manages no store
Then the Tiendas, settings, status, products and orders admin endpoints answer 403 for "Colegio E2E"
And a manager turning a store off or adding a manager gets 403
```

Unit tests cover the rest:
- **BR .8:** a manager of school A gets `403 No eres encargado de esta tienda.` on every back-office endpoint of school B, including products, categories and orders resolved by id. Adding a parent, a student, an admin or a user of another organization answers `400`. Adding the same person twice is idempotent. An admin of another organization gets `403`.
- **BR .1:** a manager can open, pause and resume, and gets `403` on `enabled`.
- **The badge:** it counts only `PENDING` and `CONFIRMED` orders of the caller's stores.
- **The notification:** one row per manager when `notifyManagers` is on, none when it's off, and a failure doesn't fail the checkout.
- **Permissions:** `permissions.constants.spec.ts` covers `OPERATE_STORE` on `STAFF` and `TEACHER`, and `VIEW_STORE` on `STAFF`. `MANAGE_STORE` stays off `STAFF`.

## Layers touched
- [x] Prisma migration: `store_managers`, `store_settings.notifyManagers`.
- [x] Permissions: `OPERATE_STORE` in the constants, the seed and its spec. `VIEW_STORE` on `STAFF`.
- [x] Nest `store`:
  - `GET/POST/DELETE manage/schools/:schoolId/managers` (+ `…/managers/candidates`) and `GET manage/badge`;
  - `assertCanOperate` on every back-office route; `MANAGE_STORE`-only on `enabled` and on managers writes;
  - `GET manage/schools` scoped to managers, with `managers`;
  - `notifyManagers` in settings, `canOperate` on the by-link lookup;
  - the new-order notification after checkout.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular:
  - the assistant's step *Encargados*, the Configuración section *Encargados*, the managers column on Tiendas, and read-only views for managers;
  - `nav-pages.ts` badge and manager *Tienda*, `manageStoreGuard` (`OPERATE_STORE`), the storefront *Administrar tienda* for managers;
  - *"No tienes acceso a esta tienda."* on a back-office `403`.
- [x] e2e: `store-managers.after.spec.ts`, chained after `store-activation.after.spec.ts` so the store specs never interleave. It uses the `staff` and `teacher` personas, with no new fixture data. Managers are added through the UI or API in the spec, and removed in `afterAll`.
- [x] Tests: Nest unit (BR .1, .8, badge, notification, cross-tenant), the permissions spec, Angular specs for the Encargados pieces and the nav logic, and Playwright tagged `@FR-STO-001.8` and `.11`.

## Out of scope for this slice
- *Resumen* as the managers' landing page, and email for store notifications (S04).
- The orders board, status rules and order notifications other than *new order* (S04).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
