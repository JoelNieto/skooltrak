# STO-001-S07 — Web storefront: catalog, product page and paused store

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.15 · FR-STO-001.20 (with *Avisarme cuando abra*) · BR-STO-001.6 (the reopen notification) · BR .12 (students can't buy) · BR .18 (badges) · BR .19 |
| **Status** | In review |
| **Branch** | `feat/STO-001-S07-storefront-browse` |
| **Estimate** | 3 days |

## User-visible outcome
"As a parent, teacher or staff member I open my school's store and see what it sells at a glance:
- a header that says how I get my order and how I pay;
- products by category, with price, sizes and *Agotado*, *Pocas unidades* or *Nuevo*;
- a product page where I pick a size and a quantity and see when few are left.

When the store is paused, I can still browse. I press *Avisarme cuando abra* and get one notice when it opens again."

## Decisions taken in this slice
- **S07 split (decided 2026-12-12).** S07 as planned (catalog, product, cart, Mis pedidos, paused store) was well over 3 days.
  - **S07** keeps browsing, the paused store and *Avisarme cuando abra*.
  - **New S16** takes the cart, the checkout shell (payment choice and note), the confirmation, and *Mis pedidos* with *En curso*, *Anteriores* and cancelling while *Nuevo*.
  - S08 (buying for a child and delivery per child) keeps its scope: no `studentId` arrives here, and the cart stays per user.
- **Catalog payload (public catalog and product).** Each product also carries:
  - `totalStock`;
  - `soldOut`: every size has 0;
  - `lowStock`: not sold out, and 1–5 units in total;
  - `isNew`: visible for the first time less than 14 days ago (`firstVisibleAt`, BR .18);
  - `sizeRange`.

  Each size carries its `stock`, as today.
  - `sizeRange` is the product's sizes in their order. One size shows its label (*Única*); several show *"{first}–{last}"* (*4–XL*, *S–XL*).
  - **Bug fixed:** every card shows *Agotado* today. `catalog.ts` reads a `totalStock` that the public catalog never sends. `hasOutOfStockVariant` is gone too.
- **Catalog cards.**
  - Each card shows the photo tile (S15), name, price in the school's currency, *Tallas {sizeRange}* and at most one badge, in this order of priority:
    1. *Agotado*: neutral tone.
    2. *Pocas unidades*: warning tone.
    3. *Nuevo*: info tone.
  - A sold-out product stays listed and links to its page.
  - The category chips and the search stay.
  - *"No hay productos."* becomes an empty state: *"Aún no hay productos en esta tienda."*
- **Header (FR .15).**
  - It shows the store name and the school's logo (when `useSchoolBranding` is on), plus the description.
  - It also shows one line on how it works:
    - *"Retiro en {lugar} · {horario}"* when pickup is on;
    - *"Pago con tarjeta"* when card is on.
  - The lines for classroom delivery (S08) and the family account (S09) arrive with those slices.
  - **New setting `useSchoolBranding`** (default on; S02 left it to S07): a *Usar el logo y el color de la escuela* switch in step 1 of the assistant and in *Configuración*. Off: the header shows the `store` icon instead of the logo, and neutral accents instead of the school's colour.
- **Product page (FR .15).**
  - **Sizes** become chips (a radio group). A sold-out size shows crossed out and disabled. The first size with stock is preselected.
  - **Stock note (decided 2026-12-12):** *"Quedan {n} en talla {t}."* shows **only when the chosen size has 1–5 units** (BR .18). A size with more shows nothing.
  - **Quantity** stepper: from 1 up to the chosen size's stock. *Agregar al carrito* sends that quantity.
  - Stock errors show the API's message (*"Stock insuficiente para: Polo (10)"*, BR .11) in place of today's fixed *"Stock insuficiente"*.
  - Sold out in every size: the button reads *Agotado* and is disabled.
- **Paused store (FR .20, BR .2).**
  - The catalog and product pages stay readable. The banner (S02) keeps *"En pausa hasta el {d MMM}"* and the message.
  - Adding to the cart and every checkout entry are disabled: the product page, the cart's *Proceder al pago*, and the checkout page itself, which now redirects to the cart while paused.
  - The API already answers `409 La tienda está en pausa.`
- ***Avisarme cuando abra* (decided 2026-12-12).**
  - A button in the paused banner for **anyone who can buy**: guardians, teachers and staff. Students don't see it.
  - Pressing it subscribes the user (`POST /api/v1/store/schools/:schoolId/reopen-subscription`, `VIEW_STORE`). The button becomes *"Te avisaremos cuando abra"* with *Cancelar aviso* (`DELETE`). The banner knows whether the user is subscribed through the by-link lookup (`store.reopenSubscribed`).
  - It works only while the store is paused (`409 La tienda no está en pausa.`) and only for someone who can buy (students `403`, as below).
  - Subscribing twice keeps one subscription.
- **Reopen notification (BR .6, decided 2026-12-12: in-app, push and email).** It is sent once per subscriber when the store opens again, and the subscriptions are then deleted.
  - **Two triggers:**
    1. A manager or admin resumes it (`POST …/status` to `OPEN`).
    2. Its return date passes. An hourly job, like the existing `@Cron(EVERY_HOUR)` services, finds paused stores whose `reopensAt` has passed. It stores them `OPEN` and clears the pause, as the "next write" of BR .6 does, then notifies.
  - **Copy:**
    - in-app and push: title *"La tienda {nombre} ya abrió"*, message *"Ya puedes hacer tu pedido."*, linking to the store;
    - email: subject *"La tienda {nombre} ya abrió"*, sent like the S04 order emails (`store-notifications.ts`; push and email each fail on their own and never undo the in-app notification).
  - A new notification type `STORE_REOPENED` is added.
  - Pausing again later needs a new subscription.
- **Who can buy (BR .12, students).**
  - A user whose only role in the organization is student gets `403 Los estudiantes no pueden comprar en la tienda.` on:
    - adding to and changing the cart;
    - checkout;
    - card payment;
    - the reopen subscription.
  - The storefront hides *Agregar al carrito*, the cart button and *Avisarme cuando abra* for them. Their catalog and product pages stay readable.
  - The guardian ↔ child rule of BR .12 stays in S08.
- **Card payment guard (BR .19).** `POST /v1/store/payments/process` pays only the caller's own order whose method is `CARD`, still unpaid and not cancelled. Anything else answers `409 Este pedido no se puede pagar.` Today it would pay a paid, delivered or non-card order again. Another user's order keeps `403`.
- **Data.** Migration `…_sto001_storefront`:
  - `StoreReopenSubscription` (`schoolId`, `userId`, `createdAt`, `@@unique([schoolId, userId])`, cascade on both);
  - `NotificationType.STORE_REOPENED`;
  - `StoreSettings.useSchoolBranding Boolean @default(true)`.

## Acceptance criteria
```gherkin
@FR-STO-001.15
Given "Colegio E2E" is open
When the parent opens its store
Then the header shows "Retiro en {lugar} · {horario}" and "Pago con tarjeta"
And "Gorra E2E" shows "Agotado" and "Polo E2E" (3 units) shows "Pocas unidades"
And no other product shows "Agotado"
And "Polo E2E" shows "Tallas M"

@FR-STO-001.15 @BR-STO-001.18
When the parent opens "Polo E2E"
Then size "M" is chosen and the page says "Quedan 3 en talla M."
And the quantity can't go above 3
When they add 2 to the cart
Then the cart count shows 2

@FR-STO-001.20
Given the admin pauses "Colegio E2E" until a later date with the message "Inventario"
When the parent opens the store
Then they see "En pausa hasta el {d MMM}" and "Inventario"
And they can open "Polo E2E" but "Agregar al carrito" is disabled
And the checkout page sends them back to the cart
When they press "Avisarme cuando abra"
Then they see "Te avisaremos cuando abra"

@FR-STO-001.20 @BR-STO-001.6
When the admin opens the store again
Then the parent gets one notification "La tienda Colegio E2E ya abrió" in the app, by push and by email
And opening and pausing it again doesn't notify them a second time

@BR-STO-001.12
Given a student of "Colegio E2E"
Then they see the catalog without "Agregar al carrito" or the cart
And adding to the cart answers 403 "Los estudiantes no pueden comprar en la tienda."

@BR-STO-001.19
Given the parent's order T-0001, which is not paid by card
Then paying it by card answers 409 "Este pedido no se puede pagar."
```

Unit tests cover the rest:
- **Catalog flags:** `soldOut`, `lowStock` at 1, 5 and 6 units, `isNew` at 13 and 14 days, and `sizeRange` for one size and for several.
- **Subscriptions:**
  - subscribing twice keeps one, and unsubscribing works;
  - `409` when the store isn't paused, `403` for a student;
  - a school outside the organization gives `404`.
- **Reopen:**
  - a resume notifies each subscriber once and deletes the subscriptions;
  - the hourly job reopens only paused stores past their return date, stores `OPEN`, clears the pause and notifies;
  - a failing push or email doesn't stop the others.
- **BR .12:** a student gets `403` on cart add, cart update, checkout, payment and subscription; a guardian, teacher or staff member is unaffected.
- **BR .19:** a paid order, a delivered order, a cancelled order, a non-card order and another user's order are each refused with their status.
- **`useSchoolBranding`:** reads and writes through settings.

## Layers touched
- [x] Prisma migration `…_sto001_storefront`: `StoreReopenSubscription`, `NotificationType.STORE_REOPENED`, `StoreSettings.useSchoolBranding`.
- [x] Nest `store`:
  - catalog flags in `store-public.service.ts`;
  - the by-link lookup carries `reopenSubscribed`, `cardEnabled` and `useSchoolBranding`;
  - reopen-subscription endpoints, the notifier on resume, and the hourly reopen job;
  - the BR .12 student guard on buyer writes and the BR .19 guard in `processPayment`;
  - `useSchoolBranding` in settings.
- [x] Notifications: a `STORE_REOPENED` composer and email template, next to the S04 order ones.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular (`store/pages`, `store-layout.ts`):
  - the header line and branding;
  - catalog cards with one badge, the size range and the empty state;
  - the product page with size chips, the stock note, the quantity and API errors;
  - the paused guards on the product page and the checkout redirect;
  - *Avisarme cuando abra* and its cancel;
  - buying hidden for students;
  - the branding switch in assistant step 1 and in *Configuración*;
  - specs.
- [x] e2e: new `store-storefront.after.spec.ts` in a project `after-store-storefront` that depends on `after-store-template`, with `storefront` added to the `after` project's ignore list.
  - It pauses and resumes "Colegio E2E", and its `afterAll` leaves it open.
  - It reads the in-app notification through the API and the push and email through their e2e files.
  - It empties the parent's cart afterwards.
- [x] Tests: Nest unit (above), Angular specs (badges, stock note, quantity cap, paused state, *Avisarme*, student view), and Playwright tagged `@FR-STO-001.15`, `@FR-STO-001.20`, `@BR-STO-001.12` and `@BR-STO-001.19`.


### Built as decided, plus these calls taken while building:
- **`NotificationType` is not an enum.** `Notification.type` is a plain string column, so `STORE_REOPENED` is a constant in `store-notifications.ts` and the migration has no `ALTER TYPE`.
- **Migration** `20261227120000_sto001_storefront` is hand-written and not applied to any database. The relation on `User` is `StoreReopenSubscription` / on `School` `storeReopens`.
- **`canBuy` on the by-link lookup.** The storefront learns that the caller is a student from a top-level `canBuy` (false for role `STUDENT`), next to `canOperate`. The by-link `store` object also carries `pickupEnabled`, `cardEnabled`, `useSchoolBranding` and `reopenSubscribed`.
- **Subscription endpoints return `{ subscribed }`** (`StoreReopenState`). A school of another organization answers `404 Escuela no encontrada o sin acceso.`; a store that is off or in draft answers `404` for callers who can't preview it.
- **Hourly job** (`StoreReopenService`): it stores `OPEN` the paused stores past `reopensAt` and also notifies subscribers of stores that are already `OPEN` (a write may have reopened them first, BR .6), so no subscriber is left waiting. Subscriptions are deleted before the notices go out, so a failure never sends a second one.
- **Store name in the notice** is what families see: the store name, or the school name when it has none.
- **BR .19 refuses** an order that is not `CARD`, is paid or refunded (`PENDING` and `FAILED` can still be paid), is cancelled or is delivered, all with `409 Este pedido no se puede pagar.` (the cancelled case used to answer `Cambio de estado no permitido.`).
- **Neutral accents** (`useSchoolBranding` off): the storefront wrapper gets `data-store-brand="off"`, and `styles.css` puts the platform's default action colour back inside it.
- **Header line** is two spans on one row (pickup, card) with a gap instead of a separator, so *"Retiro en {lugar} · {horario}"* stays one text. Pickup on with no place or hours reads *"Retiro en la escuela"*.
- **Catalog empty state** uses the empty-state component for a store without products; a search or category with no match keeps a plain *"No hay productos que coincidan."*
- **Price** on the catalog and product page now goes through `formatMoney` (school currency).
- **The student's cart page** is not blocked: only the cart button, *Agregar al carrito* and *Avisarme cuando abra* are hidden; the API refuses their writes.
- **Pre-existing bug fixed here: the parent's sidebar lost *Tienda*.** `Store.currentSchool` was never cleared, so after signing out and in as another user in the same tab the new user kept the previous user's school, and its `storeStatus` was a snapshot that never refreshed. Now `Store` clears the school when the user signs out or changes, the sidebar's school list is keyed on the user id (a school missing from the new list falls back to its first), a reload keeps the selection and refreshes `storeStatus`, and the list reloads when the tab becomes visible again (`visibilitychange`).
- **e2e BR .19** pays the parent's T-0005 (delivered, paid) and T-0006 (cancelled) instead of T-0001: the seed creates T-0001 as an unpaid card order, which is payable. The e2e reads Polo E2E's stock first, gives "Colegio E2E" a pickup place (the seed has none) and restores it.
- **The sidebar's school list comes from `GET /api/v1/me/schools`** (any signed-in user; id, name, shortName, slug, city, logo, logoUrl, primaryColor, storeStatus; own organization only), because parents lack `VIEW_SCHOOLS`, got a 403 on `/api/v1/schools` and never saw *Tienda* (pre-existing since S01).

## Out of scope for this slice
- **S16:** the cart redesign, the checkout shell (payment choice and note), the confirmation, and *Mis pedidos* (*En curso* / *Anteriores*, cancelling while *Nuevo*).
- **S08:** buying for a child, delivery per child, the classroom delivery line in the header, and the guardian ↔ child rule.
- **S09 and S10:** the family-account line in the header, and digital items.
- The mobile store (S11–S12).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
