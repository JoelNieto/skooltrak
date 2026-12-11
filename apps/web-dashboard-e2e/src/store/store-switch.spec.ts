import { APIRequestContext, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S01 — a school's store is on or off: Tiendas lists every school with its status and a
 * switch, and families only see a store that is open.
 * docs/product/slices/STO-001-S01-store-switch-per-school.md
 *
 * S02 moved opening out of the row; `store-activation.after.spec.ts` covers the assistant and runs after this file.
 *
 * Serial: the specs switch the stores of "Colegio E2E" and its annex, and `afterAll` puts both back
 * (the main store open, the annex off), so nothing else sees the change.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const mainLink = `skooltrak.com/store/${data.store.slug}`;

const rowOf = (page: Page, school: string): Locator =>
  page.getByTestId('store-row').filter({ has: page.getByText(school, { exact: true }) });

const toggleOf = (page: Page, school: string): Locator =>
  page.getByRole('switch', { name: `Encendida: ${school}`, exact: true });

async function bearerFor(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

type SchoolRow = { schoolId: string; name: string; status: string; openOrders: number };

async function storeRows(request: APIRequestContext, headers: Record<string, string>) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  expect(res.status()).toBe(200);
  return (await res.json()) as SchoolRow[];
}

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const headers = await bearerFor(request, personas.admin.email);
  for (const [name, wanted] of [
    [main, 'OPEN'],
    [annex, 'OFF'],
  ] as const) {
    const row = (await storeRows(request, headers)).find((r) => r.name === name);
    if (!row || row.status === wanted) continue;
    const base = `/api/v1/store/manage/schools/${row.schoolId}`;
    if (wanted === 'OFF') {
      await request.put(`${base}/enabled`, { headers, data: { enabled: false } });
      continue;
    }
    if (row.status === 'OFF') await request.put(`${base}/enabled`, { headers, data: { enabled: true } });
    await request.post(`${base}/status`, { headers, data: { status: 'OPEN' } });
  }
  await request.dispose();
});

test.describe('Tiendas (admin)', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('lists every school with its status and link @FR-STO-001.1', async ({ page }) => {
    await page.goto('/store/manage');
    await expect(page.getByRole('heading', { name: 'Tiendas', level: 1 })).toBeVisible();
    await expect(page.getByText('una tienda apagada no aparece para las familias')).toBeVisible();

    const open = rowOf(page, main);
    await expect(open.getByTestId('store-status')).toHaveText('Abierta');
    await expect(open).toContainText(mainLink);
    await expect(open.getByRole('link', { name: 'Administrar' })).toBeVisible();
    await expect(toggleOf(page, main)).toBeChecked();

    const off = rowOf(page, annex);
    await expect(off.getByTestId('store-status')).toHaveText('Apagada');
    await expect(off).toContainText('Sin tienda');
    await expect(toggleOf(page, annex)).not.toBeChecked();
  });

  test('switching a store on starts the assistant and leaves a draft @FR-STO-001.2', async ({ page }) => {
    await page.goto('/store/manage');
    await toggleOf(page, annex).click();
    // Opening happens in the assistant or in Configuración, so the row has no Abrir button (STO-001-S02).
    await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/activar$/);
    await expect(page.getByTestId('step-title')).toHaveText('Nombre y enlace');

    await page.goto('/store/manage');
    const row = rowOf(page, annex);
    await expect(row.getByTestId('store-status')).toHaveText('Borrador');
    await expect(row.getByRole('button', { name: 'Abrir' })).toHaveCount(0);
    await expect(row).toContainText(`skooltrak.com/store/${data.store.annex.slug}`);

    // Back to off: it has no open orders, so no question is asked.
    await toggleOf(page, annex).uncheck();
    await expect(row.getByTestId('store-status')).toHaveText('Apagada');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('switching off a store with open orders asks first @FR-STO-001.2', async ({ page }) => {
    await page.goto('/store/manage');
    await toggleOf(page, main).click();

    const dialog = page.getByRole('dialog').filter({ hasText: `¿Apagar la tienda de ${main}?` });
    await expect(dialog).toContainText('4 pedidos abiertos siguen en el back office');
    await expect(dialog).toContainText('Las familias dejarán de verla en la web y en la app.');

    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, main).getByTestId('store-status')).toHaveText('Abierta');
    await expect(toggleOf(page, main)).toBeChecked();

    await toggleOf(page, main).click();
    await dialog.getByRole('button', { name: 'Apagar tienda' }).click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, main).getByTestId('store-status')).toHaveText('Apagada');
  });
});

test.describe('A store that is off (guardian)', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('is gone from the sidebar, the link and the directory @FR-STO-001.3', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Tienda', exact: true })).toHaveCount(0);

    await page.goto(`/store/${data.store.slug}`);
    await expect(page.getByTestId('store-unavailable')).toContainText('Esta tienda no está disponible.');

    await page.goto('/store');
    await expect(page.getByText('Tiendas escolares')).toBeVisible();
    await expect(page.getByText(main, { exact: true })).toHaveCount(0);
  });

  test('still shows an open order @FR-STO-001.3', async ({ page, request }) => {
    await page.goto('/home');
    const token = await page.evaluate(() => localStorage.getItem('access_token'));
    const headers = { Authorization: `Bearer ${token}` };
    const adminHeaders = await bearerFor(request, personas.admin.email);
    const schoolId = (await storeRows(request, adminHeaders)).find((r) => r.name === main)!.schoolId;

    const res = await request.get(`/api/v1/store/orders?schoolId=${schoolId}`, { headers });
    expect(res.status()).toBe(200);
    const orders = (await res.json()) as { id: string; status: string }[];
    expect(orders).toHaveLength(6);

    // Newest first: the newest of the open ones is the second seeded order, T-0002 (STO-001-S13 added four more).
    const open = orders.find((o) => o.status === 'PENDING')!;
    await page.goto(`/store/${data.store.slug}/orders/${open.id}`);
    await expect(page.getByText(data.store.product.name)).toBeVisible();
    await expect(page.getByTestId('store-unavailable')).toHaveCount(0);
  });

  test('is back once the admin opens it again', async ({ page, request }) => {
    const headers = await bearerFor(request, personas.admin.email);
    const row = (await storeRows(request, headers)).find((r) => r.name === main)!;
    const base = `/api/v1/store/manage/schools/${row.schoolId}`;
    expect((await request.put(`${base}/enabled`, { headers, data: { enabled: true } })).status()).toBe(200);
    // The products and the order are still there (BR-STO-001.7), but the store is a draft until opened.
    expect((await storeRows(request, headers)).find((r) => r.name === main)).toMatchObject({
      status: 'DRAFT',
      openOrders: 4,
    });
    await page.goto(`/store/${data.store.slug}`);
    await expect(page.getByTestId('store-unavailable')).toBeVisible();

    expect((await request.post(`${base}/status`, { headers, data: { status: 'OPEN' } })).status()).toBe(200);
    await page.goto(`/store/${data.store.slug}`);
    await expect(page.getByText(data.store.product.name)).toBeVisible();
  });
});

test.describe('Who may switch a store', () => {
  test('a teacher and a staff member see no stores on Tiendas and get 403 on the switch @FR-STO-001.1', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = (await storeRows(request, admin)).find((r) => r.name === annex)!.schoolId;

    for (const persona of [personas.teacher, personas.staff]) {
      const headers = await bearerFor(request, persona.email);
      const base = '/api/v1/store/manage/schools';
      // OPERATE_STORE since STO-001-S03: the list is scoped, so someone managing no store gets an empty list.
      const list = await request.get(base, { headers });
      expect(list.status()).toBe(200);
      expect(await list.json()).toEqual([]);
      expect((await request.put(`${base}/${schoolId}/enabled`, { headers, data: { enabled: true } })).status()).toBe(403);
      expect((await request.post(`${base}/${schoolId}/status`, { headers, data: { status: 'OPEN' } })).status()).toBe(403);
    }
    // Nothing changed.
    expect((await storeRows(request, admin)).find((r) => r.name === annex)?.status).toBe('OFF');
  });

  test('a school outside the organization is refused, and only draft opens @FR-STO-001.1', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const missing = '/api/v1/store/manage/schools/school-of-another-org';
    expect((await request.put(`${missing}/enabled`, { headers: admin, data: { enabled: true } })).status()).toBe(403);

    const schoolId = (await storeRows(request, admin)).find((r) => r.name === annex)!.schoolId;
    const refused = await request.post(`/api/v1/store/manage/schools/${schoolId}/status`, {
      headers: admin,
      data: { status: 'OPEN' },
    });
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toBe('Cambio de estado no permitido.');
  });
});
