import { APIRequestContext, Browser, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S05 — Productos: the table of one store by category, the filters, the switch that wants a price first,
 * the Categorías sheet (hide, reorder) and what families can buy. docs/product/slices/STO-001-S05-products-table.md
 *
 * Runs in its own project after `after-store-summary` (see playwright.config.ts). Serial. `beforeAll` makes Sofía a
 * manager and sets Polo E2E M back to the seed's units; `afterAll` restores the categories' order and visibility,
 * hides Medias E2E again and removes Sofía.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const { product, gorra, hidden, unpriced, categories } = data.store;
const PRICE_FIRST = 'Pon un precio antes de mostrar el producto.';

type Headers = Record<string, string>;
type Product = {
  id: string;
  name: string;
  active: boolean;
  hasOrders: boolean;
  visible: boolean;
  variants: { id: string; label: string; stock: number }[];
};
type Category = { id: string; name: string; sortOrder: number; active: boolean };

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

async function categoriesOf(request: APIRequestContext, headers: Headers, schoolId: string): Promise<Category[]> {
  const res = await request.get(`/api/v1/store/admin/categories?schoolId=${schoolId}`, { headers });
  expect(res.status()).toBe(200);
  return (await res.json()) as Category[];
}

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

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  await addSofia(request, admin, schoolId);
  // Other store specs place orders: Polo E2E M goes back to the units the seed gives it.
  const polo = (await productsOf(request, admin, schoolId)).find((p) => p.name === product.name)!;
  // STO-001-S14: stock is saved as a change from what was just read, not as a total.
  const res = await request.patch('/api/v1/store/admin/products', {
    headers: admin,
    data: {
      id: polo.id,
      variants: [
        { id: polo.variants[0].id, label: polo.variants[0].label, stockDelta: product.stock - polo.variants[0].stock },
      ],
    },
  });
  expect(res.ok()).toBeTruthy();
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  const order: string[] = [categories.uniformes, categories.utiles];
  for (const c of await categoriesOf(request, admin, schoolId)) {
    await request.patch('/api/v1/store/admin/categories', {
      headers: admin,
      data: { id: c.id, sortOrder: order.indexOf(c.name), active: true },
    });
  }
  for (const p of (await productsOf(request, admin, schoolId)).filter((x) => x.name === unpriced.name)) {
    await request.patch('/api/v1/store/admin/products', { headers: admin, data: { id: p.id, active: false } });
  }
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
const groupNames = (page: Page) => page.getByTestId('group-name');
const categoryRow = (sheet: Locator, name: string) => sheet.locator(`[data-testid="category-row"][data-name="${name}"]`);

test.describe('The products table of Colegio E2E', () => {
  test('lists each product under its category with price, stock and a switch @FR-STO-001.12', async ({ browser }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await expect(groupNames(page)).toHaveText([categories.uniformes, categories.utiles, 'Sin categoría']);

      const polo = rowOf(page, product.name);
      await expect(polo.getByTestId('product-price')).toContainText(product.price.toFixed(2));
      await expect(polo.getByTestId('stock-chip')).toHaveText(`${product.size} · ${product.stock} · Poco inventario`);
      await expect(polo.getByRole('switch', { name: `Visible: ${product.name}` })).toBeChecked();

      await expect(rowOf(page, gorra.name).getByTestId('stock-chip')).toHaveText(`${gorra.size} · Agotado`);
      await expect(rowOf(page, hidden.name).getByRole('switch')).not.toBeChecked();
      await expect(rowOf(page, unpriced.name).getByTestId('product-price')).toHaveText('Sin precio');
    });
  });

  test('filters by sin inventario and by ocultos, and keeps the filter in the URL @FR-STO-001.12', async ({ browser }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await page.getByTestId('filter-sin-inventario').click();
      await expect(page.getByTestId('product-name')).toHaveText([gorra.name, hidden.name]);

      await page.getByTestId('filter-ocultos').click();
      await expect(page.getByTestId('product-name')).toHaveText([unpriced.name, hidden.name]);
      await expect(page).toHaveURL(/ver=ocultos/);

      await page.reload();
      await expect(page.getByTestId('product-name')).toHaveText([unpriced.name, hidden.name]);
      await page.getByTestId('filter-todos').click();
      await page.getByRole('searchbox', { name: 'Buscar producto' }).fill('GORRA');
      await expect(page.getByTestId('product-name')).toHaveText([gorra.name]);
    });
  });

  test('refuses to show a product with no price, and the switch stays off @FR-STO-001.12 @BR-STO-001.20', async ({ browser }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      const medias = rowOf(page, unpriced.name).getByRole('switch', { name: `Visible: ${unpriced.name}` });
      await expect(medias).not.toBeChecked();
      await expect(medias).toBeEnabled();
      // click, not check(): the app reverts the switch at once, which check() reports as a failed click.
      await medias.click();
      await expect(page.getByText(PRICE_FIRST)).toBeVisible();
      await expect(medias).not.toBeChecked();
    });
  });

  test('a product with orders can be hidden but not deleted @FR-STO-001.12', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = (await productsOf(request, admin, schoolId)).find((p) => p.name === product.name)!;
    expect(polo.hasOrders).toBe(true);

    const res = await request.delete(`/api/v1/store/admin/products/${polo.id}`, { headers: admin });
    expect(res.status()).toBe(409);
    expect(((await res.json()) as { message: string }).message).toBe(
      'Este producto tiene pedidos; ocúltalo en lugar de borrarlo.',
    );

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await page.getByRole('button', { name: `Acciones para ${product.name}` }).click();
      await expect(page.getByRole('menuitem', { name: 'Ocultar' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: `Acciones para ${hidden.name}` }).click();
      await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toBeVisible();
    });
  });
});

test.describe('Categories', () => {
  test('hiding a category takes its products out of the store and out of the cart (409), showing it brings them back @FR-STO-001.12 @BR-STO-001.11', async ({
    browser,
    request,
  }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const poloVariant = (await productsOf(request, admin, schoolId)).find((p) => p.name === product.name)!.variants[0].id;
    const catalog = async () =>
      ((await (await request.get(`/api/v1/store/public/products?schoolId=${schoolId}`, { headers: parent })).json()) as {
        name: string;
      }[]).map((p) => p.name);
    expect(await catalog()).toContain(product.name);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await page.getByTestId('open-categories').click();
      const sheet = page.getByTestId('categories-sheet');
      const uniformes = sheet.getByRole('switch', { name: `Visible: ${categories.uniformes}` });
      await uniformes.uncheck();
      await expect(categoryRow(sheet, categories.uniformes)).toContainText('Oculta');
      await page.getByRole('button', { name: 'Cerrar' }).click();

      await expect(page.getByTestId('product-group').filter({ hasText: categories.uniformes }).getByTestId('group-hidden')).toBeVisible();
      await expect(rowOf(page, product.name)).toContainText('No se ve: la categoría está oculta');
    });

    expect(await catalog()).not.toContain(product.name);
    const refused = await request.post('/api/v1/store/cart/items', {
      headers: parent,
      data: { variantId: poloVariant, quantity: 1 },
    });
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toBe('Producto no disponible.');

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos?categorias=1`);
      const sheet = page.getByTestId('categories-sheet');
      await sheet.getByRole('switch', { name: `Visible: ${categories.uniformes}` }).check();
      await expect(categoryRow(sheet, categories.uniformes)).not.toContainText('Oculta');
    });
    expect(await catalog()).toContain(product.name);
  });

  test('moving Útiles above Uniformes puts it first in the table @FR-STO-001.12', async ({ browser }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos`);
      await expect(groupNames(page).first()).toHaveText(categories.uniformes);
      await page.getByTestId('open-categories').click();
      const sheet = page.getByTestId('categories-sheet');
      await sheet.getByRole('button', { name: `Subir ${categories.utiles}` }).click();
      await expect(sheet.getByTestId('category-row').first()).toHaveAttribute('data-name', categories.utiles);
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await expect(groupNames(page)).toHaveText([categories.utiles, categories.uniformes, 'Sin categoría']);
    });
  });

  test('the old categories link opens the sheet @FR-STO-001.12', async ({ browser }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos?categorias=1`);
      await expect(page.getByTestId('categories-sheet')).toBeVisible();
      await expect(page).not.toHaveURL(/categorias/);
    });
  });
});

test.describe('Access', () => {
  test('a manager of Colegio E2E gets 403 on the products and categories of the annex @FR-STO-001.12', async ({ request, browser }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexId = await schoolIdOf(request, admin, annex);
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    for (const url of [
      `/api/v1/store/admin/products?schoolId=${annexId}`,
      `/api/v1/store/admin/categories?schoolId=${annexId}`,
    ]) {
      expect((await request.get(url, { headers: sofiaHeaders })).status(), url).toBe(403);
    }
    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${annexId}/productos`);
      await expect(page.getByTestId('store-denied')).toContainText('No tienes acceso a esta tienda.');
    });
  });
});
