# STO-001-S02 — Activation assistant, open and pause, Configuración, store link

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.4, .5 (steps 1, 2 and 4), .6, .7 (without managers), .20 (pause banner and disabled buying only) · BR-STO-001.4, .5, .6 (without the reopen notification) |
| **Status** | Done |
| **Branch** | `feat/STO-001-S02-activation-assistant` |
| **Estimate** | 3 days |

## User-visible outcome
"As a school admin I switch a store on and a short assistant walks me through its name, link and pickup, then I save it as a draft or open it. From *Configuración* I rename it, change its link, open it, pause it with a message for families and a return date, and resume it. Families see the pause message and can't buy while it lasts."

## Decisions taken in this slice
- **Settings fields.** `StoreSettings` gains `name`, `description?`, `pickupEnabled` (default `true`), `pickupLocation?`, `pickupHours?`, `cardEnabled` (default `true`), `pauseMessage?`, `reopensAt?` and `openedAt?`. Later slices add the rest of FRD §5: `notifyManagers` (S03), `orderSequence` (S04), `useSchoolBranding` (S07), `classroomDeliveryEnabled` (S08) and `chargeToAccountEnabled` (S09). Each field arrives with the behaviour it drives, so nothing on screen is a setting that does nothing yet.
- **Backfill.** Rows that S01 migrated as `OPEN` get `name = 'Tienda ' || shortName` (or the school's name when it has no `shortName`) and `openedAt = createdAt`. A store switched on later starts with the same default name.
- **Delivery and payment in this slice: pickup and card only, and both stay on.** The step *Entrega y pago* asks for the pickup place and hours, and it says families pay by card. It has no switches yet. Classroom delivery arrives with its switch in S08, and the family account in S09. The rule "at least one delivery and one payment method" (BR .5) starts to bite in those slices. Here it always holds.
- **The assistant has three steps for now.** They are *Nombre y enlace*, *Entrega y pago* and *Productos y apertura*. S03 inserts *Encargados* as step 3. In *Productos y apertura* the only start is an empty store. S06 adds the template.
- **BR .5 amended:** a store also needs a link (`School.slug`) to open. The list gains *un enlace para la tienda*, because a school with no slug can be switched on (BR .1) and an open store with no link can't be reached.
- **Pausing in this slice always keeps open orders.** The pause dialog says *"Los pedidos abiertos se siguen entregando."* The choice *Cancelarlos y avisar* (FR .6) needs BR .10's stock return and FR .11's notification, so it ships with S04.
- **The return date is a school day.** `reopensAt` is stored as local midnight of that day in the school's time zone, using `home/home-time.ts`. A date that isn't after today answers `400 La fecha de regreso debe ser posterior a hoy.` The pause message is required (1–280 characters).
- **Lazy reopen (BR .6).** One helper, `effectiveStoreStatus(settings, now, timezone)` in `store-access.ts`, decides the status. Buyer gating, the directory, *Tiendas* and *Configuración* all use it. The next write of a store whose pause has expired stores `OPEN` and clears `pauseMessage` and `reopensAt`. The *Avisarme cuando abra* notification ships with S07.
- **Link editor.** The slug is trimmed and lowercased, then validated against BR .4: `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$`. A reserved link (`RESERVED_SLUGS`, today `manage`) answers like a taken one: `409 Ese enlace ya está en uso.` Store settings is the only place a person edits a slug. `ensureUniqueSlug` keeps generating one silently when a school is created.
- **Routes.** `/store/manage/:schoolId` shows the empty state (FR .4) when the store is `OFF` and redirects to `configuracion` otherwise, until S04 adds *Resumen*. The assistant lives at `/store/manage/:schoolId/activar`. On *Tiendas*, the school name links to `/store/manage/:schoolId`, and switching a store on goes straight to the assistant. The *Abrir* button leaves the row: opening now happens in the assistant or in *Configuración*. *Administrar* (back office) stays.
- **Status endpoint.** `POST …/status` takes `{ status: 'OPEN' | 'PAUSED', pauseMessage?, reopensAt? }` and allows `DRAFT → OPEN` (BR .5), `OPEN → PAUSED` and `PAUSED → OPEN`. Every other change answers `409 Cambio de estado no permitido.` It stays `MANAGE_STORE` only until S03.
- **Storefront, kept minimal (the redesign is S07).** The store header shows the store's name, description and *Retiro en {lugar} · {horario}*. A paused store shows a banner with *"En pausa hasta el {d MMM}"* (or *"En pausa"* with no date) and the message, and *Agregar al carrito* and *Ir a pagar* are disabled. When an admin previews a draft, the banner reads *"Borrador · las familias aún no la ven"*.
- Built as decided, plus these calls taken while building:
  - The migration is `20261222120000_sto001_store_settings_fields`. `name` is `NOT NULL DEFAULT ''` so the backfill can fill it; a blank name reads as the default (*Tienda {shortName}*) everywhere, and the e2e seed row (created without a name) keeps working. The backfill also covers any row left with an empty name, and sets `openedAt` only for `OPEN` rows.
  - `effectiveStoreStatus(settings, now)` takes no time zone: `reopensAt` is already the instant of local midnight in the school's zone, so comparing instants is enough. The zone is used where the date is read (*posterior a hoy*) and written (`localMidnight`).
  - The lazy write of an expired pause happens in the manage writes (`PATCH settings`, `POST status`). Buyer reads and cart adds only read the effective status.
  - Missing items of BR .5 travel as Spanish labels in `missing` on the settings view, so the assistant and Configuración show *Falta: …* without re-deriving them; opening answers `409 Para abrir la tienda falta: a, b y c`.
  - `PATCH settings` on a store that is `OFF` answers `409 La tienda está apagada.`; blank description and pickup texts clear the field; the name is 1–80 characters and the description up to 500.
  - The by-link lookup carries a `store` object (`status`, `name`, `description`, `pickupLocation`, `pickupHours`, `pauseMessage`, `reopensAt`); the pickup place and hours only show while pickup is on.
  - The assistant saves on each *Siguiente* and leaves the link optional (a draft without one is allowed; BR .5 asks for it to open). *Guardar como borrador* goes back to Tiendas; *Abrir ahora* goes to Configuración. Step 3 offers *Agregar productos*, a link to the store's back office.
  - *Apagar tienda* in Configuración reuses S01's dialog title and button, with the open-orders sentence without a count (the settings view doesn't carry it).
  - `reopensAt` is shown as *d MMM* on the device's calendar; the cart's *Proceder al pago* (the *Ir a pagar* of the slice) is the disabled checkout button.
  - The e2e of this slice is `store-activation.after.spec.ts`, so the existing `after` project runs it once `chromium` (with `store-switch.spec.ts`) is done; it restores both stores in `beforeAll` and `afterAll`.

## Acceptance criteria
```gherkin
@FR-STO-001.4
Given the store of "Colegio E2E Anexo" is Apagada
When I open "Colegio E2E Anexo" from Tiendas
Then I see "Abre la tienda de Colegio E2E Anexo" and "Activar tienda"

@FR-STO-001.5
When I choose "Activar tienda"
Then I am on the step "Nombre y enlace"
When I type the link "colegio-e2e"
Then I see "Ese enlace ya está en uso."
When I type the link "tienda-anexo"
Then I see "Disponible"
And on "Entrega y pago" I enter "Kiosco del patio" and "7:00 a 12:00"
And on "Productos y apertura" "Abrir ahora" is disabled with "Falta: un producto visible con inventario"
When I choose "Guardar como borrador"
Then Tiendas shows "Colegio E2E Anexo" as "Borrador" with the link "tienda-anexo"
And the parent opening /store/colegio-e2e-anexo sees "Esta tienda no está disponible."

@FR-STO-001.5
Given the store of "Colegio E2E Anexo" is Borrador
When I choose "Ver como familia" in its Configuración
Then I see its catalog with "Borrador · las familias aún no la ven"

@FR-STO-001.6
Given the store of "Colegio E2E" was switched off and on again (Borrador, "Polo E2E" kept)
When I choose "Abrir tienda" in its Configuración
Then it shows as "Abierta"

@FR-STO-001.6 @FR-STO-001.20
When I pause the store of "Colegio E2E" with "Volvemos después de vacaciones" until a date next month
Then Tiendas shows it as "En pausa" with that date
And the parent on /store/colegio-e2e sees "Volvemos después de vacaciones" and "En pausa hasta el …"
And "Agregar al carrito" is disabled
When I choose "Reanudar"
Then it shows as "Abierta" and the parent can add "Polo E2E" to the cart

@FR-STO-001.7
When I rename the store of "Colegio E2E" to "Tienda del Colegio E2E" in Configuración
Then the parent sees "Tienda del Colegio E2E" in the store header
When I change its link to "tienda-anexo"
Then I see "Ese enlace ya está en uso." and the link is unchanged

@FR-STO-001.7
Given I am the staff member or a teacher
Then reading or saving store settings, checking a link and changing a store's status answer 403
```

Unit tests cover the rest:
- **BR .4:** too short, too long, uppercase input normalized, leading or trailing `-`, invalid characters (`400 Enlace no válido.`), taken and reserved (`409`), and the school's own current link counting as available.
- **BR .5:** each missing item listed alone and together. A product that is inactive, in an inactive category, or with zero stock in every variant doesn't count.
- **BR .6:** a `PAUSED` store with `reopensAt` in the past reads as `OPEN` (directory, catalog, cart add) and is stored `OPEN` on its next write.
- **Transitions:** `OPEN → DRAFT`, `PAUSED → PAUSED` and `OFF → OPEN` answer `409`. Pausing without a message, or with a date that isn't after today in the school's time zone, answers `400`.
- **Cross-tenant:** an admin of another organization gets `403` on settings, status and the link check for "Colegio E2E".

## Layers touched
- [x] Prisma migration: the `StoreSettings` columns above, plus the backfill of `name` and `openedAt`. `setEnabled` creates the row with the default name.
- [x] Nest `store`: `GET`/`PATCH manage/schools/:schoolId/settings` (name, description, pickup place and hours, slug), `GET manage/slug-availability?slug=&schoolId=` → `{ available, reason?: 'INVALID' | 'TAKEN' }`, and `POST manage/schools/:schoolId/status` extended (open with BR .5, pause, resume). `effectiveStoreStatus` used everywhere status is read. `GET manage/schools` gains `reopensAt` and the effective status. Store-status data on the by-link lookup (status, name, description, pickup, pause message, return date) for the storefront. All behind `@RequirePermissions(MANAGE_STORE)` with the organization filter.
- [x] OpenAPI → `bun run openapi`.
- [x] Angular: `/store/manage/:schoolId` (empty state, or redirect), `/store/manage/:schoolId/activar` (three-step assistant, saved on each *Siguiente*, shaped like `onboarding/setup-wizard.ts`), and `/store/manage/:schoolId/configuracion` (sections *Nombre y enlace*, *Entrega y pago*, *Estado* with *Abrir tienda* / *Pausar* / *Reanudar*, *Ver como familia*, *Apagar tienda* with S01's confirmation). The pause dialog (`Modal`) holds the message, an optional date and the open-orders note. Live link check, debounced, showing *Disponible* / *Ese enlace ya está en uso.* / *Enlace no válido.* Tiendas row: the name becomes a link, *Abrir* goes, *En pausa · hasta {d MMM}*. Storefront: header text, pause and draft banners, buying disabled while paused. `libs/ui` only (no stepper exists: use the setup wizard's progress pattern).
- [x] e2e: update S01's `store-switch.spec.ts` @FR-STO-001.2 test, since *Abrir* is gone from the row and "Colegio E2E Anexo" has no product to open with. Switching on now lands in the assistant. Add `store-activation.spec.ts`. Both mutate "Colegio E2E" and "Colegio E2E Anexo", so chain them, either in one serial file or with the second as an `after` project, so they never run interleaved. No new fixture data.
- [x] Tests: Nest unit (BR .4–.6, transitions, cross-tenant refusal), Angular specs for the assistant and Configuración, Playwright tagged `@FR-STO-001.4`–`.7` and `.20`.

## Out of scope for this slice
- *Encargados* in the assistant and Configuración, the new-order notification (S03).
- *Cancelarlos y avisar* when pausing (S04).
- The uniforms and supplies template (S06).
- The school's logo and colour on the store, the storefront redesign, *Avisarme cuando abra* and its reopen notification (S07).
- Classroom delivery (S08) and the family account (S09), with their switches.

## Done checklist
- [x] Acceptance criteria pass (`store-activation.after.spec.ts`, 7/7 in #255 and passing in #257)
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
