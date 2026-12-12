# STO-001-S15 — Product photo upload

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.13 (the photo) · FRD §7 (*"Product photos keep the single imageUrl upload"*: one photo per product) |
| **Status** | Ready |
| **Branch** | `feat/STO-001-S15-product-photo` |
| **Estimate** | 3 days |

## User-visible outcome
"As a store manager or admin I upload one photo for each product from its editor, change it or remove it. Families see it in the catalog and on the product page. A product without a photo shows a clean placeholder instead of a broken image."

## Decisions taken in this slice
- **Origin.** Split from S14 on 2026-12-10 (see [S14](STO-001-S14-product-editor.md)). It is built right after S14.
- **The link field goes, old links keep working (decided 2026-12-12).**
  - The editor's *URL de la imagen* field is removed. The editor offers only *Subir foto*, *Cambiar foto* and *Quitar foto*.
  - `imageUrl` is no longer accepted by `POST`/`PATCH admin/products` (dropped from the DTOs).
  - A product that already has a pasted `imageUrl` keeps showing it (`http`/`https` only) until someone uploads a photo, which replaces it and clears the link. *Quitar foto* clears both.
- **A file storage driver for e2e (decided 2026-12-12).** The local `.env` has real Cloudflare R2 keys and the e2e API reads it, so an e2e upload would write to the real bucket. The course-cover e2e skips its success path for that reason.
  - S15 adds `STORAGE_DRIVER=file` with `STORAGE_FILE_PATH`, like `PUSH_SENDER=file` and `EMAIL_SENDER=file`:
    - photos are written under that folder;
    - their links point to `GET /api/v1/store/product-photos/*key`, a signed-in route that serves the file. It only exists when the file driver is on, and refuses any key outside `store-products/` or containing `..`.
  - `playwright.config.ts` sets `STORAGE_DRIVER=file` and `STORAGE_FILE_PATH=dist/.playwright/e2e-storage` for the e2e API, so e2e proves the whole flow.
  - Without the flag, nothing changes: R2 as today. With neither R2 keys nor the flag, an upload answers `503 El almacenamiento de fotos no está configurado.`
  - The driver serves store product photos in S15. Course covers can switch to it later; they are not part of this slice.
- **Storage.** `StoreProductPhotoStorage` (store module) follows `courses/course-cover-storage.ts`:
  - `put` and `remove` (best effort), and `url` giving a presigned GET valid for 1 hour (R2) or the served path (file driver);
  - one bucket, key `store-products/{productId}/{uuid}.{ext}`;
  - the R2 client setup is copied, as every storage class in the repo does today. A shared helper is out of scope.
- **Data.** Migration `…_sto001_product_photo`: `StoreProduct.imageKey String?`. `imageUrl` stays as the legacy link. No data moves.
- **Upload endpoints.**
  - `POST admin/products/:id/photo` (multipart, field `file`; `FileInterceptor` with a 10 MB transport limit as covers use) and `DELETE admin/products/:id/photo`.
  - Both are behind `MANAGE_STORE` or `OPERATE_STORE` plus `assertCanOperate` on the product's school (`403`), and `404 Producto no encontrado.` for an unknown product.
  - The photo must be JPEG, PNG or WebP by declared type **and** by its first bytes (`FF D8 FF`, `89 50 4E 47`, `RIFF….WEBP`), so a renamed file is refused. This is new: covers trust the declared type. Otherwise: `400 Sube una foto JPG, PNG o WebP.`
  - It can weigh at most 2 MB: `400 La foto pesa más de 2 MB.`
  - Uploading stores the new object, sets `imageKey`, clears `imageUrl`, then removes the previous object (best effort), as `uploadCover` does. It returns the product with its new photo link.
  - Deleting a product (S05 allows it without orders) also removes its object, best effort.
- **One photo link for every read.** Responses keep the field name `imageUrl`, now meaning *the link to show*:
  - the signed link of `imageKey` when there is one;
  - else the legacy `imageUrl` if it starts with `http://` or `https://`;
  - else `null`.

  One mapper in the store module applies it to every read that returns a product:
  - the buyer catalog and product (`store.service.ts`, `store-public.service.ts`);
  - the admin list and the editor;
  - the cart;
  - the orders' items.

  Responses also carry `hasPhoto` so the editor knows whether to offer *Quitar foto*. With R2 unconfigured, a stored key reads as `null`.
- **The editor.** A *Foto* section replaces the link field.
  - It shows a 4:3 preview, or the placeholder, with *Subir foto* (or *Cambiar foto*) and *Quitar foto*. The file input has `accept="image/jpeg,image/png,image/webp"` and checks type and size in the browser first, with the same messages.
  - While uploading, the buttons are disabled and the preview shows a spinner. Errors appear as toasts with the API's message.
  - A new product has no id yet, so the section says *"Guarda el producto para subir una foto."* until its first save. After saving, the page stays on the product so the photo can be added.
- **No photo, or an expired link.** Wherever a product photo shows, a tile with the `shopping-bag` icon on a neutral surface stands in when the link is `null`. It also stands in when the image fails to load (`(error)`), for example a link that expired after an hour on a page left open. That covers the catalog card, the product page, the Productos table thumbnail and the editor preview.
- **What's not done.** No cropping, resizing or pixel limits; course covers have none either. The 2 MB cap keeps pages light.

## Acceptance criteria
```gherkin
@FR-STO-001.13
Given "Sofía Secretaría" manages "Colegio E2E"
When she uploads "polo.jpg" to "Polo E2E" in its editor
Then the editor shows the photo
And Productos shows it as the thumbnail of "Polo E2E"
And the parent sees it on "Polo E2E" in the store and on its product page

@FR-STO-001.13
When she uploads "polo-2.png" with "Cambiar foto"
Then the new photo shows and the old file is gone from storage

@FR-STO-001.13
When she chooses "Quitar foto"
Then the parent sees the placeholder on "Polo E2E"

@FR-STO-001.13
When she uploads "notas.txt" renamed to "foto.jpg"
Then she sees "Sube una foto JPG, PNG o WebP."
When she uploads a 3 MB JPEG
Then she sees "La foto pesa más de 2 MB."

@FR-STO-001.13
Given a new product not saved yet
Then the editor says "Guarda el producto para subir una foto."

@FR-STO-001.13
Given "Sofía Secretaría" manages only "Colegio E2E"
Then uploading or removing the photo of a product of "Colegio E2E Anexo" answers 403 for her
```

Unit tests cover the rest:
- **Validation:**
  - JPEG, PNG and WebP accepted by type and first bytes;
  - a mismatch between declared type and bytes, or another type, gives `400`;
  - over 2 MB gives `400`.
- **Storage:**
  - no R2 and no file driver gives `503` on upload and a `null` link on read;
  - upload sets `imageKey`, clears `imageUrl` and removes the old object;
  - a failing remove doesn't fail the upload;
  - product delete removes the object.
- **Link rule:**
  - a key gives the signed link; a legacy `https` link passes through;
  - `javascript:` and other schemes give `null`;
  - every read path listed above goes through the mapper.
- **File driver:**
  - writes under `STORAGE_FILE_PATH`;
  - the serve route refuses `..` and keys outside `store-products/`;
  - the route doesn't exist without the flag.
- **Access:** a manager of school A gets `403` on school B's photo endpoints; an admin of another organization gets `403`; an unknown product gives `404`.

## Layers touched
- [ ] Prisma migration `…_sto001_product_photo`: `StoreProduct.imageKey`.
- [ ] Nest `store`:
  - `StoreProductPhotoStorage` (R2 and file drivers), the upload and delete endpoints with type, bytes and size checks;
  - the photo-link mapper on every product read, `hasPhoto`, cleanup on product delete;
  - the file-driver serve route;
  - `imageUrl` removed from the create and update DTOs.
- [ ] OpenAPI → `bun run openapi`.
- [ ] Angular:
  - the editor's *Foto* section (upload, change, remove, browser checks, the not-saved-yet note, staying on the product after its first save);
  - the placeholder tile with an `(error)` fallback in the catalog, product page, Productos thumbnail and editor.
- [ ] e2e:
  - `playwright.config.ts` sets `STORAGE_DRIVER=file` and `STORAGE_FILE_PATH` for the e2e API;
  - small fixture images (`polo.jpg`, `polo-2.png`, a renamed text file, a 3 MB JPEG generated in the spec) under `apps/web-dashboard-e2e/src/support/files/`;
  - new `store-photos.after.spec.ts` in a project `after-store-photos` that depends on `after-store-editor`. Its `afterAll` removes the photo from *Polo E2E*.
- [ ] Tests: Nest unit (above), Angular specs for the *Foto* section and the placeholder fallback, and Playwright tagged `@FR-STO-001.13`.

## Out of scope for this slice
- Cropping, resizing, pixel limits and several photos per product (FRD §9).
- Moving course covers, logos or profile photos to the file driver or a shared storage helper.
- Photos in the cart, Mis pedidos or the orders board (they show none today).
- The mobile store (S11–S12) will use the same `imageUrl` link.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
