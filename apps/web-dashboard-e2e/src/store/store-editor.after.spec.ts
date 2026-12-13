import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S14 — The product editor: create a product with a preset, add sizes to an existing one, change stock
 * without erasing a sale, keep a size that open orders need, ask for a price before showing, the side panel and
 * access. docs/product/slices/STO-001-S14-product-editor.md
 *
 * Runs in its own project after `after-store-products` (see playwright.config.ts). Serial. `beforeAll` makes Sofía a
 * manager and puts Polo E2E back to the seed (one size, M with 3 units, $12.50); `afterAll` deletes the product it
 * created, removes the sizes it added to Polo and puts Polo's price and M stock back, and removes Sofía.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const { product, categories } = data.store;
const PRICE_FIRST = 'Pon un precio antes de mostrar el producto.';
const camiseta = { name: 'Camiseta deportiva E2E', price: 9 };

type Headers = Record<string, string>;
type Variant = { id: string; label: string; stock: number; sortOrder: number };
type Product = { id: string; name: string; price: string | number; active: boolean; variants: Variant[] };
type Stats = { totalStock: number; soldThisYear: number; inOpenOrders: number; openBySize: Record<string, number> };

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schoolIdOf(request: APIRequestContext, headers: Headers, name: string) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  return ((await res.json()) as { schoolId: string; name: string }[]).find((r) => r.name === name)!.schoolId;
}

async function productsOf(request: APIRequestContext, headers: Headers, schoolId: string): Promise<Product[]> {
  const res = await request.get(`/api/v1/store/admin/products?schoolId=${schoolId}`, { headers });
  expect(res.status()).toBe(200);
  return (await res.json()) as Product[];
}

const poloOf = async (request: APIRequestContext, headers: Headers, schoolId: string) =>
  (await productsOf(request, headers, schoolId)).find((p) => p.name === product.name)!;
const sizeOf = (p: Product, label: string) => p.variants.find((v) => v.label === label)!;

async function addSofia(request: APIRequestContext, admin: Headers, schoolId: string) {
  const base = `/api/v1/store/manage/schools/${schoolId}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { name: string }[];
  if (current.some((m) => m.name === sofia)) return;
  const candidates = (await (await request.get(`${base}/candidates`, { headers: admin })).json()) as {
    userId: string;
    name: string;
  }[];
  const res = await request.post(base, { headers: admin, data: { userId: candidates.find((c) => c.name === sofia)!.userId } });
  expect(res.ok()).toBeTruthy();
}

/** Puts Polo E2E back to the seed: only M, the seed's units and price. Stock moves as a change from what is read. */
async function restorePolo(request: APIRequestContext, admin: Headers, schoolId: string) {
  const polo = await poloOf(request, admin, schoolId);
  const m = sizeOf(polo, product.size);
  const res = await request.patch('/api/v1/store/admin/products', {
    headers: admin,
    data: {
      id: polo.id,
      price: product.price,
      active: true,
      variants: [{ id: m.id, label: m.label, sortOrder: 0, stockDelta: product.stock - m.stock }],
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function dropCamiseta(request: APIRequestContext, admin: Headers, schoolId: string) {
  for (const p of (await productsOf(request, admin, schoolId)).filter((x) => x.name === camiseta.name)) {
    await request.delete(`/api/v1/store/admin/products/${p.id}`, { headers: admin });
  }
}

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  await addSofia(request, admin, schoolId);
  await dropCamiseta(request, admin, schoolId);
  await restorePolo(request, admin, schoolId);
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  await dropCamiseta(request, admin, schoolId);
  await restorePolo(request, admin, schoolId);
  const base = `/api/v1/store/manage/schools/${schoolId}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { userId: string; name: string }[];
  for (const m of current.filter((x) => x.name === sofia)) await request.delete(`${base}/${m.userId}`, { headers: admin });
  await request.dispose();
});

async function asSofia(browser: Browser, use: (page: Page, schoolId: string) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('staff') });
  try {
    const page = await context.newPage();
    const admin = await bearerFor(context.request, personas.admin.email);
    await use(page, await schoolIdOf(context.request, admin, main));
  } finally {
    await context.close();
  }
}

const rowOf = (page: Page, name: string) => page.getByTestId('product-row').filter({ has: page.getByText(name, { exact: true }) });
const sizeRow = (page: Page, label: string) => page.locator(`[data-testid="size-row"][data-label="${label}"]`);
const sizeLabels = (page: Page) => page.getByTestId('size-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-label')));

test.describe('The product editor of Colegio E2E', () => {
  test('creates a product with a preset, sets M to 4 with + and lists it in Productos @FR-STO-001.13', async ({ browser, request }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await page.getByTestId('new-product').click();
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos/nuevo$`));
      await expect(page.getByTestId('product-panel')).toHaveCount(0);

      await page.getByTestId('product-name-input').fill(camiseta.name);
      await page.getByTestId('product-category-input').selectOption({ label: categories.uniformes });
      await page.getByTestId('product-price-input').fill(String(camiseta.price));
      await page.getByTestId('preset-slml').click();
      await expect.poll(() => sizeLabels(page)).toEqual(['S', 'M', 'L', 'XL']);
      const plus = sizeRow(page, 'M').getByRole('button', { name: 'Sumar uno a la talla M' });
      for (let i = 0; i < 4; i++) await plus.click();
      await expect(sizeRow(page, 'M').getByTestId('size-stock')).toHaveValue('4');
      await expect(sizeRow(page, 'M').getByTestId('size-word')).toHaveText('Poco inventario');
      await expect(sizeRow(page, 'S').getByTestId('size-word')).toHaveText('Agotado');
      await page.getByTestId('save-product').click();

      await expect(page.getByText('Producto guardado')).toBeVisible();
      // STO-001-S15: a new product opens on its own page so its photo can be added.
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos/[^/]+$`));
      await expect(page).not.toHaveURL(/\/nuevo$/);
      await page.goto(`/store/manage/${schoolId}/productos`);
      const chips = rowOf(page, camiseta.name).getByTestId('stock-chip');
      await expect(chips).toHaveText(['S · Agotado', 'M · 4 · Poco inventario', 'L · Agotado', 'XL · Agotado']);
    });
    const admin = await bearerFor(request, personas.admin.email);
    const created = (await productsOf(request, admin, await schoolIdOf(request, admin, main))).find((p) => p.name === camiseta.name)!;
    expect(created.active).toBe(true);
  });

  test('the uniform preset adds 4 to 16 to Polo E2E and keeps M once @FR-STO-001.13', async ({ browser, request }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await page.getByRole('button', { name: `Acciones para ${product.name}` }).click();
      await page.getByRole('menuitem', { name: 'Editar' }).click();
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos/[^/]+$`));
      await expect(page.getByTestId('product-name-input')).toHaveValue(product.name);
      await expect(page.getByTestId('size-row')).toHaveCount(1);

      await page.getByTestId('preset-uniforme').click();
      await expect.poll(() => sizeLabels(page)).toEqual(['M', '4', '6', '8', '10', '12', '14', '16']);
      await page.getByTestId('preset-uniforme').click();
      await expect(page.getByTestId('size-row')).toHaveCount(8);
      await page.getByTestId('save-product').click();
      await expect(page.getByText('Producto guardado')).toBeVisible();
    });
    const admin = await bearerFor(request, personas.admin.email);
    const polo = await poloOf(request, admin, await schoolIdOf(request, admin, main));
    expect(polo.variants.map((v) => v.label)).toEqual(['M', '4', '6', '8', '10', '12', '14', '16']);
    expect(sizeOf(polo, 'M').stock).toBe(product.stock);
  });

  test('a sale made while the editor is open is not erased by the save @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    const m = sizeOf(polo, 'M');
    expect(m.stock).toBe(product.stock);
    let orderId: string | null = null;
    try {
      await asSofia(browser, async (page) => {
        await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
        await expect(sizeRow(page, 'M').getByTestId('size-stock')).toHaveValue(String(product.stock));

        // Meanwhile the parent buys 1.
        expect((await request.post('/api/v1/store/cart/items', { headers: parent, data: { variantId: m.id, quantity: 1 } })).ok()).toBeTruthy();
        const placed = await request.post('/api/v1/store/checkout', { headers: parent, data: { schoolId, paymentMethod: 'CARD' } });
        expect(placed.ok()).toBeTruthy();
        orderId = ((await placed.json()) as { id: string }).id;

        const plus = sizeRow(page, 'M').getByRole('button', { name: 'Sumar uno a la talla M' });
        await plus.click();
        await plus.click();
        await expect(sizeRow(page, 'M').getByTestId('size-change')).toHaveText('+2');
        await page.getByTestId('save-product').click();
        await expect(page.getByText('Producto guardado')).toBeVisible();
      });
      expect(sizeOf(await poloOf(request, admin, schoolId), 'M').stock).toBe(product.stock - 1 + 2);
    } finally {
      if (orderId) {
        await request.patch('/api/v1/store/admin/orders/status', {
          headers: admin,
          data: { orderId, status: 'CANCELLED', reason: 'Pedido de otra prueba' },
        });
      }
    }
  });

  test('a size in open orders cannot be removed: the editor disables it and the API answers 409 @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    const m = sizeOf(polo, 'M');

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      const row = sizeRow(page, 'M');
      await expect(row.getByTestId('size-open')).toContainText('en pedidos abiertos');
      await expect(row.getByTestId('size-remove')).toBeDisabled();
      await expect(row.getByTestId('size-remove')).toHaveAccessibleName(/^No se puede quitar la talla M: \d+ en pedidos abiertos$/);
      await expect(sizeRow(page, '16').getByTestId('size-remove')).toBeEnabled();
    });

    const rest = polo.variants.filter((v) => v.id !== m.id).map((v, i) => ({ id: v.id, label: v.label, sortOrder: i, stockDelta: 0 }));
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    const res = await request.patch('/api/v1/store/admin/products', { headers: sofiaHeaders, data: { id: polo.id, variants: rest } });
    expect(res.status()).toBe(409);
    expect(((await res.json()) as { message: string }).message).toMatch(
      /^La talla M está en \d+ pedidos abiertos; entrégalos o cancélalos antes de quitarla\.$/,
    );
    expect(sizeOf(await poloOf(request, admin, schoolId), 'M')).toBeTruthy();
  });

  test('a price of 0 on a visible product is refused with the reason and nothing changes @FR-STO-001.13 @BR-STO-001.20', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      await expect(page.getByTestId('product-visible')).toBeChecked();
      await page.getByTestId('product-price-input').fill('0');
      await page.getByTestId('save-product').click();
      await expect(page.getByText(PRICE_FIRST)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/productos/${polo.id}$`));
    });
    expect(Number((await poloOf(request, admin, schoolId)).price)).toBe(product.price);
  });

  test('Cancelar asks to discard changes, and leaves at once when there are none @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    const before = sizeOf(polo, 'M').stock;
    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      await sizeRow(page, 'M').getByRole('button', { name: 'Sumar uno a la talla M' }).click();
      await page.getByTestId('cancel-product').click();
      const dialog = page.getByRole('dialog').filter({ hasText: '¿Descartar los cambios?' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Seguir editando' }).click();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/productos/${polo.id}$`));

      await page.getByTestId('cancel-product').click();
      await page.getByRole('dialog').filter({ hasText: '¿Descartar los cambios?' }).getByRole('button', { name: 'Descartar' }).click();
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos$`));

      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      await expect(sizeRow(page, 'M').getByTestId('size-stock')).toHaveValue(String(before));
      await page.getByTestId('cancel-product').click();
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos$`));
    });
    expect(sizeOf(await poloOf(request, admin, schoolId), 'M').stock).toBe(before);
  });

  test('the side panel shows the total stock, the units sold this year and those in open orders @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    const res = await request.get(`/api/v1/store/admin/products/${polo.id}/stats`, { headers: admin });
    expect(res.status()).toBe(200);
    const stats = (await res.json()) as Stats;
    // The seed's orders all hold Polo E2E M: the open ones (T-0001 to T-0004) and the delivered T-0005 count this year.
    expect(stats.totalStock).toBe(polo.variants.reduce((n, v) => n + v.stock, 0));
    expect(stats.inOpenOrders).toBeGreaterThanOrEqual(2);
    expect(stats.soldThisYear).toBeGreaterThanOrEqual(stats.inOpenOrders);
    expect(stats.openBySize[sizeOf(polo, 'M').id]).toBe(stats.inOpenOrders);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      const panel = page.getByTestId('product-panel');
      await expect(panel.getByTestId('panel-total')).toHaveText(String(stats.totalStock));
      await expect(panel.getByTestId('panel-sold')).toHaveText(String(stats.soldThisYear));
      await expect(panel.getByTestId('panel-open')).toHaveText(String(stats.inOpenOrders));
    });
  });

  test('the old editor links redirect to the back office @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    await asSofia(browser, async (page) => {
      await page.goto(`/store/${data.store.slug}/admin/products/new`);
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos/nuevo$`));
      await page.goto(`/store/${data.store.slug}/admin/products/${polo.id}/edit`);
      await expect(page).toHaveURL(new RegExp(`/store/manage/${schoolId}/productos/${polo.id}$`));
      await expect(page.getByTestId('product-name-input')).toHaveValue(product.name);
    });
  });
});

test.describe('Access', () => {
  test('a manager of Colegio E2E gets 403 on the stats and the update of a product of the annex @FR-STO-001.13', async ({ request, browser }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexId = await schoolIdOf(request, admin, annex);
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    const created = await request.post('/api/v1/store/admin/products', {
      headers: admin,
      data: { schoolId: annexId, name: 'Producto del anexo E2E', price: 1, active: false, variants: [{ label: 'Única', stock: 1 }] },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    const { id } = (await created.json()) as { id: string };
    try {
      expect((await request.get(`/api/v1/store/admin/products/${id}/stats`, { headers: sofiaHeaders })).status()).toBe(403);
      expect((await request.patch('/api/v1/store/admin/products', { headers: sofiaHeaders, data: { id, name: 'Otro' } })).status()).toBe(403);
      expect((await request.get(`/api/v1/store/admin/products/nope/stats`, { headers: admin })).status()).toBe(404);
      await asSofia(browser, async (page) => {
        await page.goto(`/store/manage/${annexId}/productos/${id}`);
        await expect(page.getByTestId('store-denied')).toContainText('No tienes acceso a esta tienda.');
      });
    } finally {
      await request.delete(`/api/v1/store/admin/products/${id}`, { headers: admin });
    }
  });
});
