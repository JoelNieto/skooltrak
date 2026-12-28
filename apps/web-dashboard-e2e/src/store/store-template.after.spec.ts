import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S06 — the uniforms and supplies starter template: the admin uses it in step 4 of the assistant of
 * "Colegio E2E Anexo" (a draft with no products), sees the 8 hidden products with their sizes, runs it again and
 * gets the "ya tiene todos" message, and hits BR .20 trying to show one with no price. The same call on "Colegio
 * E2E" (which has Uniformes and Útiles) reuses its categories. Sofía (OPERATE_STORE) doesn't see the button and gets
 * 403. docs/product/slices/STO-001-S06-starter-template.md
 *
 * Runs in its own project after `after-store-photos` (STO-001-S02's spec leaves the annex off and with no products,
 * and its activation test expects no products). Serial. `beforeAll` notes what both stores have and makes the annex a
 * draft; `afterAll` deletes the template products and categories it created on both schools, removes Sofía if it
 * added her, and puts the annex back as it found it.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const { categories } = data.store;
const LIST = {
  Uniformes: ['Polo de diario', 'Pantalón', 'Falda', 'Suéter', 'Uniforme de educación física'],
  Útiles: ['Agenda escolar', 'Lonchera', 'Útiles básicos'],
};
const CLOTHING_SIZES = ['4', '6', '8', '10', '12', '14', 'S', 'M', 'L', 'XL'];
const ALL = [...LIST.Uniformes, ...LIST.Útiles];
const PRICE_FIRST = 'Pon un precio antes de mostrar el producto.';
const ADDED = 'Se agregaron 8 productos de la plantilla.';
const ALREADY = 'Tu tienda ya tiene todos los productos de la plantilla.';
const ADMINS_ONLY = 'Solo la administración puede usar la plantilla.';

type Headers = Record<string, string>;
type Product = {
  id: string;
  name: string;
  price: number | string;
  active: boolean;
  category: { id: string; name: string } | null;
  variants: { label: string; stock: number }[];
};
type Category = { id: string; name: string };
type World = { annexId: string; mainId: string; annexStatus: string; before: Set<string>; sofiaWasManager: boolean };
const world: Partial<World> = {};

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schools(request: APIRequestContext, headers: Headers) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  return (await res.json()) as { schoolId: string; name: string; status: string }[];
}

const productsOf = async (request: APIRequestContext, headers: Headers, schoolId: string) =>
  (await (await request.get(`/api/v1/store/admin/products?schoolId=${schoolId}`, { headers })).json()) as Product[];
const categoriesOf = async (request: APIRequestContext, headers: Headers, schoolId: string) =>
  (await (await request.get(`/api/v1/store/admin/categories?schoolId=${schoolId}`, { headers })).json()) as Category[];

/** Deletes the template products (and, on request, the categories) that were not there when the spec began. */
async function clean(request: APIRequestContext, headers: Headers, schoolId: string, before: Set<string>) {
  for (const p of await productsOf(request, headers, schoolId)) {
    if (ALL.includes(p.name) && !before.has(p.id)) await request.delete(`/api/v1/store/admin/products/${p.id}`, { headers });
  }
  for (const c of await categoriesOf(request, headers, schoolId)) {
    if ([categories.uniformes, categories.utiles].some((n) => n === c.name) && !before.has(c.id)) {
      await request.delete(`/api/v1/store/admin/categories/${c.id}`, { headers });
    }
  }
}

const managersUrl = (schoolId: string) => `/api/v1/store/manage/schools/${schoolId}/managers`;

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const rows = await schools(request, admin);
  const annexRow = rows.find((r) => r.name === annex)!;
  const mainRow = rows.find((r) => r.name === main)!;
  Object.assign(world, { annexId: annexRow.schoolId, mainId: mainRow.schoolId, annexStatus: annexRow.status });

  // What each school has now, so `afterAll` removes only what this spec creates.
  const before = new Set<string>();
  for (const id of [world.annexId!, world.mainId!]) {
    for (const p of await productsOf(request, admin, id)) before.add(p.id);
    for (const c of await categoriesOf(request, admin, id)) before.add(c.id);
  }
  world.before = before;

  // The annex must be a draft with no template products, and Sofía manages it.
  if (annexRow.status === 'OFF') {
    const res = await request.put(`/api/v1/store/manage/schools/${annexRow.schoolId}/enabled`, {
      headers: admin,
      data: { enabled: true },
    });
    expect(res.ok()).toBeTruthy();
  }
  const current = (await (await request.get(managersUrl(world.annexId!), { headers: admin })).json()) as { name: string }[];
  world.sofiaWasManager = current.some((m) => m.name === sofia);
  if (!world.sofiaWasManager) {
    const candidates = (await (await request.get(`${managersUrl(world.annexId!)}/candidates`, { headers: admin })).json()) as {
      userId: string;
      name: string;
    }[];
    const res = await request.post(managersUrl(world.annexId!), {
      headers: admin,
      data: { userId: candidates.find((c) => c.name === sofia)!.userId },
    });
    expect(res.ok()).toBeTruthy();
  }
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const before = world.before ?? new Set<string>();
  if (world.annexId) await clean(request, admin, world.annexId, before);
  if (world.mainId) await clean(request, admin, world.mainId, before);
  if (world.annexId && !world.sofiaWasManager) {
    const current = (await (await request.get(managersUrl(world.annexId), { headers: admin })).json()) as {
      userId: string;
      name: string;
    }[];
    for (const m of current.filter((x) => x.name === sofia)) {
      await request.delete(`${managersUrl(world.annexId)}/${m.userId}`, { headers: admin });
    }
  }
  if (world.annexId && world.annexStatus === 'OFF') {
    await request.put(`/api/v1/store/manage/schools/${world.annexId}/enabled`, { headers: admin, data: { enabled: false } });
  }
  await request.dispose();
});

/** Walks the assistant of the annex to step 4 (each Siguiente saves what the step asked). */
async function toStep4(page: Page) {
  await page.goto(`/store/manage/${world.annexId}/activar`);
  for (const title of ['Nombre y enlace', 'Entrega y pago', 'Encargados']) {
    await expect(page.getByTestId('step-title')).toHaveText(title);
    const next = page.getByRole('button', { name: 'Siguiente' });
    await expect(next).toBeEnabled();
    await next.click();
  }
  await expect(page.getByTestId('step-title')).toHaveText('Productos y apertura');
}

async function asSofia(browser: Browser, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('staff') });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const rowOf = (page: Page, name: string) =>
  page.getByTestId('product-row').filter({ has: page.getByTestId('product-name').filter({ hasText: new RegExp(`^${name}$`) }) });
const groupOf = (page: Page, name: string) => page.getByTestId('product-group').filter({ hasText: name }).first();

test.describe('A store manager cannot use the template', () => {
  test('Sofía sees no template button, in step 4 or on the empty Productos page, and the API says 403 @FR-STO-001.14', async ({
    browser,
    request,
  }) => {
    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${world.annexId}/productos`);
      await expect(page.getByTestId('products-empty')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Usar la plantilla' })).toHaveCount(0);

      await toStep4(page);
      await expect(page.getByRole('link', { name: 'Agregar productos' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Usar la plantilla' })).toHaveCount(0);
    });

    const headers = await bearerFor(request, personas.staff.email);
    const res = await request.post(`/api/v1/store/manage/schools/${world.annexId}/template`, { headers });
    expect(res.status()).toBe(403);
    expect(((await res.json()) as { message: string }).message).toBe(ADMINS_ONLY);
    const admin = await bearerFor(request, personas.admin.email);
    expect(await productsOf(request, admin, world.annexId!)).toHaveLength(0);
  });
});

test.describe('The admin uses the template', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('step 4 creates the 8 products hidden, and the store still lacks a visible product @FR-STO-001.14', async ({
    page,
    request,
  }) => {
    await toStep4(page);
    await expect(page.getByTestId('template-card')).toContainText('Empieza con la plantilla de uniformes y útiles');
    await page.getByRole('button', { name: 'Usar la plantilla' }).click();
    await expect(page.getByText(ADDED)).toBeVisible();
    await expect(page.getByTestId('open-missing')).toContainText('Falta: un producto visible con inventario');
    await expect(page.getByRole('button', { name: 'Abrir ahora' })).toBeDisabled();

    await page.goto(`/store/manage/${world.annexId}/productos`);
    for (const [category, names] of Object.entries(LIST)) {
      const group = groupOf(page, category);
      await expect(group.getByTestId('group-name')).toHaveText(category);
      // The table lists each group by name, not in the order the template created them.
      await expect(group.getByTestId('product-name')).toHaveCount(names.length);
      const shown = (await group.getByTestId('product-name').allTextContents()).map((n) => n.trim());
      expect([...shown].sort()).toEqual([...names].sort());
    }
    for (const name of ALL) await expect(rowOf(page, name).getByTestId('product-visible')).not.toBeChecked();

    const admin = await bearerFor(request, personas.admin.email);
    const products = await productsOf(request, admin, world.annexId!);
    expect(products).toHaveLength(8);
    for (const p of products) {
      expect(p.active).toBe(false);
      expect(Number(p.price)).toBe(0);
      expect(p.variants.every((v) => v.stock === 0)).toBe(true);
    }
    const byName = (name: string) => products.find((p) => p.name === name)!;
    expect(byName('Polo de diario').variants.map((v) => v.label)).toEqual(CLOTHING_SIZES);
    expect(byName('Lonchera').variants.map((v) => v.label)).toEqual(['Única']);
    expect(byName('Lonchera').category?.name).toBe(categories.utiles);
    expect((await categoriesOf(request, admin, world.annexId!)).map((c) => c.name).sort()).toEqual(
      [categories.uniformes, categories.utiles].sort(),
    );
  });

  test('a product with no price cannot be shown @FR-STO-001.14 @BR-STO-001.20', async ({ page }) => {
    await page.goto(`/store/manage/${world.annexId}/productos`);
    const polo = rowOf(page, 'Polo de diario').getByRole('switch', { name: 'Visible: Polo de diario' });
    await expect(polo).not.toBeChecked();
    await expect(polo).toBeEnabled();
    // click, not check(): the app reverts the switch at once, which check() reports as a failed click.
    await polo.click();
    await expect(page.getByText(PRICE_FIRST)).toBeVisible();
    await expect(polo).not.toBeChecked();
  });

  test('using it again adds nothing and says so @FR-STO-001.14', async ({ page, request }) => {
    await toStep4(page);
    await page.getByRole('button', { name: 'Usar la plantilla' }).click();
    await expect(page.getByText(ALREADY)).toBeVisible();
    const admin = await bearerFor(request, personas.admin.email);
    expect(await productsOf(request, admin, world.annexId!)).toHaveLength(8);
    expect(await categoriesOf(request, admin, world.annexId!)).toHaveLength(2);
  });

  test('on "Colegio E2E" it creates 8 products in the existing categories and adds no category @FR-STO-001.14', async ({
    request,
  }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const beforeCategories = await categoriesOf(request, admin, world.mainId!);
    const beforeProducts = await productsOf(request, admin, world.mainId!);
    const res = await request.post(`/api/v1/store/manage/schools/${world.mainId}/template`, { headers: admin });
    expect(res.status()).toBe(201);
    expect(await res.json()).toEqual({ created: 8, skipped: 0 });

    const after = await productsOf(request, admin, world.mainId!);
    const added = after.filter((p) => !beforeProducts.some((b) => b.id === p.id));
    expect(added.map((p) => p.name).sort()).toEqual([...ALL].sort());
    expect(added.every((p) => !p.active)).toBe(true);
    const afterCategories = await categoriesOf(request, admin, world.mainId!);
    expect(afterCategories.map((c) => c.id).sort()).toEqual(beforeCategories.map((c) => c.id).sort());
    for (const p of added) {
      const expected = LIST.Uniformes.includes(p.name) ? categories.uniformes : categories.utiles;
      expect(p.category?.name).toBe(expected);
    }
  });
});
