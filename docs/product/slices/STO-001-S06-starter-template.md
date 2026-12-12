# STO-001-S06 — Uniforms and supplies starter template

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.14 · BR-STO-001.20 (template products start hidden with no price) |
| **Status** | In review |
| **Branch** | `feat/STO-001-S06-starter-template` |
| **Estimate** | 2–3 days |

## User-visible outcome
"As a school admin setting up a store, I press *Usar la plantilla de uniformes y útiles* and get the usual products of a school store already created, hidden, with their sizes. I only add prices, stock and photos, then show them."

## Decisions taken in this slice
- **Q4: the same template for every school (decided 2026-12-12).** The list is a constant in code. Per-organization templates, edited by the platform admin, would be a later slice if a school group asks for it. They need an admin page and a migration that don't exist today.
- **The template (FR .14, fixed list).**

  | Category | Product | Sizes |
  |---|---|---|
  | *Uniformes* | *Polo de diario*, *Pantalón*, *Falda*, *Suéter*, *Uniforme de educación física* | 4, 6, 8, 10, 12, 14, S, M, L, XL (decided 2026-12-12) |
  | *Útiles* | *Agenda escolar*, *Lonchera*, *Útiles básicos* | Única |

  - Every product is created **hidden** (`active: false`) with price 0, no description, no photo and 0 units per size. BR .20 then keeps it hidden until a price is set (`400 Pon un precio antes de mostrar el producto.`).
  - Products keep the template's order within their category. New categories go after the store's existing ones, *Uniformes* before *Útiles*.
  - The size labels come from one shared list that the S14 editor's presets and the template both use. Moving the presets out of the frontend is part of this slice.
  - The S14 *Tallas de uniforme* preset stays 4–16. The template's own clothing list is 4–14 plus S·M·L·XL.
- **Running it again skips existing names (decided 2026-12-12).** Names are compared trimmed and ignoring case and accents, so *utiles* matches *Útiles*.
  - An existing *Uniformes* or *Útiles* category is reused as it is, keeping its visibility and order.
  - A product whose name already exists in the store, in any category or hidden, is not created again and is left untouched.
  - Everything is created in one transaction.
  - The answer is `201 {created, skipped}`. The page shows the toast *"Se agregaron {created} productos de la plantilla."*, plus *" {skipped} ya existían."* when some were skipped. When everything already existed: *"Tu tienda ya tiene todos los productos de la plantilla."*
  - Running it twice adds nothing.
- **Who and where.**
  - Endpoint: `POST /api/v1/store/manage/schools/:schoolId/template`. Only an admin with `MANAGE_STORE` in the school's organization may use it (`isStoreAdmin`, as the store switch does). A store manager with `OPERATE_STORE` only gets `403 Solo la administración puede usar la plantilla.`
  - A school outside the organization gets `404`, as the other `manage/schools/:schoolId` routes do.
  - It works in any store status (off, draft, open or paused). Products are hidden, so an open store doesn't change for families.
- **Offered in two places (decided 2026-12-12).**
  1. **Assistant step 4** (*Productos y apertura*):
     - Next to *Agregar productos*, a card offers *Empieza con la plantilla de uniformes y útiles*. It lists the 8 products and says they are created hidden, without price.
     - It has a *Usar la plantilla* button and shows only to admins.
     - After it's used, the step reloads its settings so *Falta: …* stays correct. It still needs a visible product with stock to open.
  2. **The empty *Productos* page** (*Aún no hay productos*): a secondary *Usar la plantilla* button shows when the user is an admin. Afterwards the table reloads and shows the new hidden products under *Uniformes* and *Útiles*.
  - Both buttons are disabled while the request runs. Errors show as toasts with the API's message.
- **Nothing else changes.** No new permission, no migration, and the Prisma schema is untouched.

## Acceptance criteria
```gherkin
@FR-STO-001.14
Given "Colegio E2E Anexo" has a store in draft with no products
When the admin chooses "Usar la plantilla" in step 4 of its assistant
Then they see "Se agregaron 8 productos de la plantilla."
And Productos shows "Polo de diario", "Pantalón", "Falda", "Suéter" and "Uniforme de educación física" under "Uniformes"
And "Agenda escolar", "Lonchera" and "Útiles básicos" under "Útiles"
And every one of them is hidden, with price 0 and 0 units
And "Polo de diario" has the sizes 4, 6, 8, 10, 12, 14, S, M, L and XL
And "Lonchera" has the size "Única"
And step 4 still says "Falta: un producto visible con inventario"

@FR-STO-001.14
When the admin uses the template again
Then they see "Tu tienda ya tiene todos los productos de la plantilla."
And the store still has 8 products and 2 categories

@FR-STO-001.14
Given "Colegio E2E" already has "Uniformes", "Útiles" and its own products
When the admin uses the template from the API
Then 8 products are created in the existing categories and no category is added

@FR-STO-001.14 @BR-STO-001.20
When the admin tries to show "Polo de diario" without a price
Then they see "Pon un precio antes de mostrar el producto."

@FR-STO-001.14
Given "Sofía Secretaría" manages "Colegio E2E Anexo" with OPERATE_STORE only
Then she doesn't see "Usar la plantilla"
And the template endpoint answers 403 for her
```

Unit tests cover the rest:
- **Creation:** the 8 products with their categories, order and sizes, hidden, price 0, stock 0; new categories go after the existing ones.
- **Re-runs:**
  - name matching ignores case, accents and spaces;
  - an existing category is reused without changing its visibility or order;
  - a partial store gets only the missing products, and `{created, skipped}` is right;
  - a full store gets `{created: 0, skipped: 8}`.
- **Transaction:** a failure creates nothing.
- **Access:** an `OPERATE_STORE`-only manager gets `403`, a school of another organization `404`, and a teacher or parent `403`.
- **Shared list:** the template's size lists and the editor presets come from it.

## Layers touched
- [x] Shared constant in `libs/shared` (or the closest shared lib the frontend and backend both import): the size presets and the template list. The S14 editor (`store-product-sizes.ts`) reads its presets from it.
- [x] Nest `store`: `POST manage/schools/:schoolId/template` in `store-manage.controller.ts` and the service method (admin-only, name matching, one `$transaction`, `{created, skipped}`).
- [x] OpenAPI: `bun run openapi`.
- [x] Angular:
  - the template card in assistant step 4 (`store-activation-page.ts`), with its settings reload;
  - the *Usar la plantilla* button on the empty *Productos* page (`store-products-page.ts`), shown to admins only;
  - the `store-api.service.ts` method;
  - the specs.
- [x] e2e: new `store-template.after.spec.ts` in a project `after-store-template` that depends on `after-store-photos`, with `store-template` added to the `after` project's ignore list.
  - It uses "Colegio E2E Anexo".
  - Its `afterAll` deletes the template products and categories it created there and puts the annex store back as it found it, so a rerun of the activation spec still finds it empty.
  - The "Colegio E2E" check goes through the API and deletes what it created afterwards.
- [x] Tests: Nest unit (above), Angular specs for both entry points and for admin-only visibility, and Playwright tagged `@FR-STO-001.14`.

Built as decided, plus these calls taken while building:
- **Shared list in `libs/shared/src/lib/store-template.ts`.** It holds `SIZE_PRESETS`, `STORE_TEMPLATE` (categories, product names and sizes) and `templateKey` (trim, case and accent folding). `store-product-sizes.ts` re-exports `SIZE_PRESETS` from `#/shared`, so the editor and the template read the same labels.
- **404 for a school of another organization.** `ensureSchoolInOrg` answers 403 (`STORE_SCHOOL_DENIED`), so the template checks the school itself and throws `404` with the same text, as the slice decides. The check runs before the admin check, so a manager of another organization also gets 404.
- **Categories are created only when needed.** If every product of *Uniformes* or *Útiles* already exists, that category is not created empty. When two existing categories match a name, the first by order is used.
- **Product order is creation order.** Products have no `sortOrder`, so the template creates them one after another in its order; the admin table lists each category by name.
- **Admin on the frontend** is `Auth.hasPermission('MANAGE_STORE')`, as Tiendas and Configuración do. `templateToast` (in `store-format.ts`) builds the three toast texts for both entry points.
- **Empty *Productos* button** sits under the empty state in its own row, because `lib-empty-state` has one action without a disabled state and `libs/ui` was left untouched.
- **Step 4** replaces its settings from a fresh `GET settings` after the template call, and the button stays disabled until that answers.
- **e2e:** Sofía is added to the annex by the spec and removed in `afterAll` unless she already managed it. The spec deletes by id only what was not there at `beforeAll`.
- **No new migration, permission or schema change.** `bun run openapi` regenerated `libs/api-client-dashboard`.

## Out of scope for this slice
- Per-organization templates and a platform-admin editor (Q4 option b).
- Several templates, choosing products from the list, or default prices.
- Photos or descriptions for the template products.
- Splitting *Útiles básicos* into individual supplies. Schools can rename it or add their own.

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
