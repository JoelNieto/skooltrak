import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S03 — store managers per school: the admin chooses them, they get the store in their sidebar with the
 * count of new orders, run only their stores and are notified of each new order.
 * docs/product/slices/STO-001-S03-store-managers.md
 *
 * Runs in its own project after `after` (see playwright.config.ts), so it never interleaves with
 * `store-switch.spec.ts` or `store-activation.after.spec.ts`, which mutate the same stores. Serial; `afterAll`
 * removes every manager it adds and puts the main store back open with the name it had.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const storeName = 'Tienda del Colegio E2E';
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;

type SchoolRow = { schoolId: string; name: string; shortName: string; status: string; managers: string[] };
type Person = { userId: string; name: string };

async function bearerFor(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schoolRow(request: APIRequestContext, headers: Record<string, string>, name: string) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  expect(res.status()).toBe(200);
  return ((await res.json()) as SchoolRow[]).find((r) => r.name === name)!;
}

/** The managers of the school as the admin sees them, and the people who could be added. */
async function managersOf(request: APIRequestContext, headers: Record<string, string>, schoolId: string) {
  const res = await request.get(`/api/v1/store/manage/schools/${schoolId}/managers`, { headers });
  expect(res.status()).toBe(200);
  return (await res.json()) as Person[];
}

/** Puts the store as the specs expect it: no managers, open, named, notifying. */
async function reset(request: APIRequestContext) {
  const admin = await bearerFor(request, personas.admin.email);
  const row = await schoolRow(request, admin, main);
  const base = `/api/v1/store/manage/schools/${row.schoolId}`;
  for (const m of await managersOf(request, admin, row.schoolId)) {
    await request.delete(`${base}/managers/${m.userId}`, { headers: admin });
  }
  if (row.status === 'PAUSED') await request.post(`${base}/status`, { headers: admin, data: { status: 'OPEN' } });
  await request.patch(`${base}/settings`, { headers: admin, data: { name: storeName, notifyManagers: true } });
  return { admin, schoolId: row.schoolId, base };
}

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  await reset(request);
  await request.dispose();
});
test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const { admin, schoolId } = await reset(request);
  // Back to the fixtures' name (activation's `afterAll` leaves "Tienda {shortName}").
  const row = await schoolRow(request, admin, main);
  await request.patch(`/api/v1/store/manage/schools/${schoolId}/settings`, {
    headers: admin,
    data: { name: `Tienda ${row.shortName}` },
  });
  await request.dispose();
});

async function asPersona(browser: Browser, persona: 'staff' | 'teacher', use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const storeLink = (page: Page) => page.getByRole('navigation').getByRole('link', { name: /^Tienda/ });

test.describe('The admin chooses the managers', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('adds Sofía in Configuración; the picker offers neither the parent nor the student @FR-STO-001.8', async ({
    page,
    request,
  }) => {
    const row = await schoolRow(request, await bearerFor(request, personas.admin.email), main);
    await page.goto(`/store/manage/${row.schoolId}/configuracion`);
    await expect(page.getByRole('heading', { name: 'Encargados' })).toBeVisible();

    const picker = page.getByTestId('store-manager-select');
    const offered = (await picker.locator('option').allTextContents()).join('|');
    expect(offered).toContain(sofia);
    expect(offered).not.toContain(personas.parent.firstName);
    expect(offered).not.toContain(`${personas.student.firstName} ${personas.student.lastName}`);

    await picker.selectOption({
      label: offered
        .split('|')
        .find((o) => o.startsWith(sofia))!
        .trim(),
    });
    await page.getByTestId('store-manager-add').click();
    await expect(page.getByTestId('store-manager-row').filter({ hasText: sofia })).toBeVisible();

    await page.goto('/store/manage');
    await expect(
      page
        .getByTestId('store-row')
        .filter({ has: page.getByText(main, { exact: true }) })
        .getByTestId('store-managers-cell'),
    ).toContainText(sofia);
  });
});

test.describe('A manager runs her store', () => {
  test('sees Tienda with the new orders, runs Configuración read-only on the managers, reads Pedidos, pauses and resumes @FR-STO-001.8', async ({
    browser,
    request,
  }) => {
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    const badge = (await (await request.get('/api/v1/store/manage/badge', { headers: sofiaHeaders })).json()) as {
      schools: number;
      newOrders: number;
    };
    expect(badge.schools).toBe(1);
    expect(badge.newOrders).toBeGreaterThanOrEqual(1);

    await asPersona(browser, 'staff', async (page) => {
      await page.goto('/home');
      const link = storeLink(page);
      await expect(link).toBeVisible();
      await expect(link).toContainText(String(badge.newOrders));
      await link.click();

      // One store: Tienda opens its Resumen (STO-001-S13). Configuración and Pedidos are a tab away.
      await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/resumen$/);
      await page.getByTestId('tab-configuracion').click();
      await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/configuracion$/);
      await expect(page.getByTestId('store-status')).toHaveText('Abierta');
      await expect(page.getByRole('button', { name: 'Apagar tienda' })).toHaveCount(0);
      await expect(page.getByTestId('store-manager-row').filter({ hasText: sofia })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Quitar/ })).toHaveCount(0);
      await expect(page.getByTestId('store-manager-select')).toHaveCount(0);
      await expect(page.getByTestId('notify-managers')).toBeChecked();

      // The parent's open orders show under Nuevos on the Pedidos board.
      await page.getByTestId('tab-pedidos').click();
      await expect(page.getByTestId('column-NEW').getByTestId('order-card').first()).toBeVisible();

      // She pauses the store and resumes it.
      await page.goto(`/store/manage/${await schoolRowId(request)}/configuracion`);
      await page.getByRole('button', { name: 'Pausar', exact: true }).click();
      const dialog = page.getByRole('dialog').filter({ hasText: 'Los pedidos abiertos se siguen entregando.' });
      await dialog.getByTestId('pause-message').fill('Inventario de fin de mes');
      await dialog.getByRole('button', { name: 'Pausar tienda' }).click();
      await expect(page.getByTestId('store-status')).toContainText('En pausa');
      await page.getByRole('button', { name: 'Reanudar' }).click();
      await expect(page.getByTestId('store-status')).toHaveText('Abierta');
    });
  });

  test('cannot reach the back office of another store @FR-STO-001.8', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexRow = await schoolRow(request, admin, annex);
    await asPersona(browser, 'staff', async (page) => {
      await page.goto(`/store/manage/${annexRow.schoolId}/configuracion`);
      await expect(page.getByTestId('store-denied')).toContainText('No tienes acceso a esta tienda.');
    });
    const headers = await bearerFor(request, personas.staff.email);
    expect(
      (await request.get(`/api/v1/store/manage/schools/${annexRow.schoolId}/settings`, { headers })).status(),
    ).toBe(403);
    expect((await request.get(`/api/v1/store/admin/orders?schoolId=${annexRow.schoolId}`, { headers })).status()).toBe(
      403,
    );
    // Tiendas lists only her store.
    const rows = (await (await request.get('/api/v1/store/manage/schools', { headers })).json()) as SchoolRow[];
    expect(rows.map((r) => r.name)).toEqual([main]);
  });

  test('cannot turn the store off or change the managers @FR-STO-001.8', async ({ request }) => {
    const { schoolId } = await schoolRow(request, await bearerFor(request, personas.admin.email), main);
    const headers = await bearerFor(request, personas.staff.email);
    const base = `/api/v1/store/manage/schools/${schoolId}`;
    const off = await request.put(`${base}/enabled`, { headers, data: { enabled: false } });
    expect(off.status()).toBe(403);
    expect(await off.text()).toContain('Solo la administración puede encender o apagar la tienda.');
    const add = await request.post(`${base}/managers`, { headers, data: { userId: 'cualquiera' } });
    expect(add.status()).toBe(403);
    expect(await add.text()).toContain('Solo la administración puede cambiar los encargados.');
  });
});

test.describe('The new-order notification', () => {
  test('Sofía is notified when the parent places an order @FR-STO-001.11', async ({ request }) => {
    const { schoolId } = await schoolRow(request, await bearerFor(request, personas.admin.email), main);
    const parent = await bearerFor(request, personas.parent.email);
    const products = (await (
      await request.get(`/api/v1/store/public/products?schoolId=${schoolId}`, { headers: parent })
    ).json()) as { name: string; variants: { id: string; label: string }[] }[];
    const variant = products.find((p) => p.name === data.store.product.name)!.variants[0];
    expect(
      (
        await request.post('/api/v1/store/cart/items', {
          headers: parent,
          data: { variantId: variant.id, quantity: 1 },
        })
      ).ok(),
    ).toBeTruthy();
    expect((await request.post('/api/v1/store/checkout', { headers: parent, data: { schoolId, paymentMethod: 'CARD' } })).ok()).toBeTruthy();

    const headers = await bearerFor(request, personas.staff.email);
    const list = (await (await request.get('/api/v1/notifications?type=STORE_ORDER_NEW', { headers })).json()) as {
      notifications: { title: string; message: string }[];
    };
    expect(list.notifications.length).toBeGreaterThanOrEqual(1);
    expect(list.notifications[0].title).toBe(`Pedido nuevo en ${storeName}`);
    // No child's name (FRD §8): the order number, the count of articles and the total only.
    expect(list.notifications[0].message).toMatch(
      new RegExp(`^T-\\d{4} · 1 artículo · \\$${data.store.product.price.toFixed(2).replace('.', '\\.')}$`),
    );
  });
});

test.describe('Removing a manager', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('her sidebar shows the buyer Tienda again and the back office refuses her @FR-STO-001.8', async ({
    page,
    browser,
    request,
  }) => {
    const row = await schoolRow(request, await bearerFor(request, personas.admin.email), main);
    await page.goto(`/store/manage/${row.schoolId}/configuracion`);
    await page.getByRole('button', { name: `Quitar a ${sofia}` }).click();
    await expect(page.getByTestId('store-manager-row').filter({ hasText: sofia })).toHaveCount(0);

    await asPersona(browser, 'staff', async (staff) => {
      await staff.goto('/home');
      const link = storeLink(staff);
      await expect(link).toBeVisible();
      // The buyer item: the store's catalog, not Tiendas.
      await expect(link).toHaveAttribute('href', `/store/${data.store.slug}`);
      await staff.goto(`/store/manage/${row.schoolId}/configuracion`);
      await expect(staff.getByTestId('store-denied')).toContainText('No tienes acceso a esta tienda.');
    });
  });
});

test.describe('A teacher who manages no store @FR-STO-001.8', () => {
  test('gets 403 on the Tiendas, settings, status, products and orders endpoints', async ({ request }) => {
    const { schoolId } = await schoolRow(request, await bearerFor(request, personas.admin.email), main);
    const headers = await bearerFor(request, personas.teacher.email);
    const base = '/api/v1/store';
    const gets = [
      `${base}/manage/schools/${schoolId}/settings`,
      `${base}/manage/schools/${schoolId}/managers`,
      `${base}/admin/products?schoolId=${schoolId}`,
      `${base}/admin/categories?schoolId=${schoolId}`,
      `${base}/admin/orders?schoolId=${schoolId}`,
    ];
    for (const url of gets) expect((await request.get(url, { headers })).status(), url).toBe(403);
    expect(
      (
        await request.post(`${base}/manage/schools/${schoolId}/status`, { headers, data: { status: 'PAUSED' } })
      ).status(),
    ).toBe(403);
    expect(
      (await request.put(`${base}/manage/schools/${schoolId}/enabled`, { headers, data: { enabled: false } })).status(),
    ).toBe(403);
    // Tiendas answers, but with no schools: she manages none.
    const schools = await request.get(`${base}/manage/schools`, { headers });
    expect(schools.status()).toBe(200);
    expect(await schools.json()).toEqual([]);
  });
});

/** The id of "Colegio E2E", read as the admin. */
async function schoolRowId(request: APIRequestContext) {
  return (await schoolRow(request, await bearerFor(request, personas.admin.email), main)).schoolId;
}
