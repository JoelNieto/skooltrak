import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S13 — Resumen: a manager lands on it, reads the tiles, moves the oldest open order on, sees the sizes
 * running out and the best sellers. docs/product/slices/STO-001-S13-resumen.md
 *
 * Runs in its own project after `after-store-orders` (see playwright.config.ts). Serial. Earlier store specs place
 * orders of their own in "Colegio E2E", so `beforeAll` cancels every order beyond the seed's six (which returns
 * their stock) and sets Polo E2E M to 3 units; `afterAll` puts T-0001 back to Nuevo and Sofía stops being a manager.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const { product, gorra, hidden, orderSequence } = data.store;
const label = (n: number) => `T-${String(n).padStart(4, '0')}`;
// The seed's orders that count: everything but the cancelled T-0006.
const counted = [data.store.openOrder, data.store.secondOrder, data.store.preparingOrder, data.store.readyOrder, data.store.deliveredOrder];
const salesTotal = counted.reduce((sum, o) => sum + o.quantity * product.price, 0);
const unitsSold = counted.reduce((sum, o) => sum + o.quantity, 0);

type Headers = Record<string, string>;
type Card = { id: string; number: number; numberLabel: string; status: string };

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schoolIdOf(request: APIRequestContext, headers: Headers, name: string) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  return ((await res.json()) as { schoolId: string; name: string }[]).find((r) => r.name === name)!.schoolId;
}

/** Every open order of the board, whatever its column. */
async function openCards(request: APIRequestContext, headers: Headers, schoolId: string): Promise<Card[]> {
  const cards: Card[] = [];
  for (const stage of ['NEW', 'PREPARING', 'READY']) {
    const res = await request.get(`/api/v1/store/admin/orders?schoolId=${schoolId}&stage=${stage}`, { headers });
    expect(res.status()).toBe(200);
    cards.push(...((await res.json()) as { items: Card[] }).items);
  }
  return cards;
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

  // Orders the other store specs placed: cancelled, so the counts are the seed's (their stock goes back).
  for (const card of (await openCards(request, admin, schoolId)).filter((c) => c.number > orderSequence)) {
    const res = await request.patch('/api/v1/store/admin/orders/status', {
      headers: admin,
      data: { orderId: card.id, status: 'CANCELLED', reason: 'Pedido de otra prueba' },
    });
    expect(res.ok()).toBeTruthy();
  }
  // Polo E2E M back to the 3 units the seed gives it.
  const products = (await (await request.get(`/api/v1/store/admin/products?schoolId=${schoolId}`, { headers: admin })).json()) as {
    id: string;
    name: string;
    variants: { id: string; label: string; stock: number }[];
  }[];
  const polo = products.find((p) => p.name === product.name)!;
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
  const first = (await openCards(request, admin, schoolId)).find((c) => c.number === data.store.openOrder.number);
  if (first && first.status === 'PROCESSING') {
    await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: first.id, status: 'PENDING' } });
  }
  const base = `/api/v1/store/manage/schools/${schoolId}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { userId: string; name: string }[];
  for (const m of current.filter((x) => x.name === sofia)) await request.delete(`${base}/${m.userId}`, { headers: admin });
  await request.dispose();
});

async function asSofia(browser: Browser, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('staff') });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const tileValue = (page: Page, tile: string) => page.getByTestId(tile).locator('.type-num').first();
const rowOf = (page: Page, n: number) => page.getByTestId('oldest-row').filter({ hasText: label(n) });

test.describe('Resumen of Colegio E2E', () => {
  test('Sofía lands on it and reads the four tiles @FR-STO-001.9', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto('/home');
      await page.getByRole('navigation').getByRole('link', { name: /^Tienda/ }).click();
      await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/resumen$/);
      await expect(page.getByRole('heading', { name: 'Resumen', level: 1 })).toBeVisible();

      await expect(tileValue(page, 'tile-toPrepare')).toHaveText('3');
      await expect(page.getByTestId('tile-toPrepare')).toContainText('2 nuevos desde ayer');
      await expect(tileValue(page, 'tile-ready')).toHaveText('1');
      await expect(page.getByTestId('tile-sales')).toContainText(salesTotal.toFixed(2));
      await expect(page.getByTestId('tile-sales')).toContainText('5 pedidos · 1 pagado');
      await expect(tileValue(page, 'tile-deliveredToday')).toHaveText('1');

      // Three tiles open Pedidos; Ventas has no link.
      await expect(page.getByTestId('tile-sales')).not.toHaveAttribute('href', /.*/);
      await page.getByTestId('tile-ready').click();
      await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/pedidos$/);
    });
  });

  test('the oldest open orders come oldest first; moving T-0001 on keeps Por preparar at 3 @FR-STO-001.9', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto('/home');
      await page.getByRole('navigation').getByRole('link', { name: /^Tienda/ }).click();
      const rows = page.getByTestId('oldest-row');
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(0)).toContainText(label(data.store.openOrder.number));
      await expect(rows.nth(1)).toContainText(label(data.store.secondOrder.number));
      await expect(rows.nth(2)).toContainText(label(data.store.preparingOrder.number));
      await expect(rows.nth(3)).toContainText(label(data.store.readyOrder.number));
      await expect(rows.nth(0)).toContainText(`${personas.parent.firstName} ${personas.parent.lastName}`);
      await expect(rows.nth(0).getByTestId('row-status')).toHaveText('Nuevo');
      await expect(rows.nth(3).getByTestId('row-forward')).toHaveText('Marcar entregado');

      await rowOf(page, data.store.openOrder.number).getByRole('button', { name: 'Empezar a preparar' }).click();
      await expect(rowOf(page, data.store.openOrder.number).getByTestId('row-status')).toHaveText('Preparando');
      await expect(rowOf(page, data.store.openOrder.number).getByTestId('row-forward')).toHaveText('Marcar listo');
      await expect(tileValue(page, 'tile-toPrepare')).toHaveText('3');
      await expect(page.getByTestId('tile-toPrepare')).toContainText('1 nuevo desde ayer');

      // The number opens S04's order panel.
      await rowOf(page, data.store.secondOrder.number).getByTestId('open-order').click();
      await expect(page.getByTestId('order-panel')).toBeVisible();
      await expect(page.getByTestId('panel-status')).toContainText('Nuevo');
      await page.keyboard.press('Escape');
    });
  });

  test('Poco inventario lists Gorra E2E agotada first, then Polo E2E, and not the hidden product @FR-STO-001.9 @BR-STO-001.18', async ({
    browser,
  }) => {
    await asSofia(browser, async (page) => {
      await page.goto('/home');
      await page.getByRole('navigation').getByRole('link', { name: /^Tienda/ }).click();
      const rows = page.getByTestId('low-row');
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText(`${gorra.name} · ${gorra.size}`);
      await expect(rows.nth(0).getByTestId('low-units')).toHaveText('Agotado');
      await expect(rows.nth(0).getByTestId('low-pill')).toHaveText('Agotado');
      await expect(rows.nth(1)).toContainText(`${product.name} · ${product.size}`);
      await expect(rows.nth(1).getByTestId('low-units')).toHaveText(`Quedan ${product.stock}`);
      await expect(rows.nth(1).getByTestId('low-pill')).toHaveText('Poco inventario');
      await expect(page.getByTestId('low-stock')).not.toContainText(hidden.name);
      await expect(page.getByTestId('see-products')).toHaveCount(0);
    });
  });

  test('Más vendidos lists Polo E2E first with this month\'s units @FR-STO-001.9', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto('/home');
      await page.getByRole('navigation').getByRole('link', { name: /^Tienda/ }).click();
      const rows = page.getByTestId('best-row');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText(product.name);
      await expect(rows.first().getByTestId('best-units')).toHaveText(`${unitsSold} unidades`);
      await expect(rows.first()).toContainText(salesTotal.toFixed(2));
    });
  });
});

test.describe('Access and agreement with Tiendas', () => {
  test('a manager of Colegio E2E gets 403 on the summary of the annex, and the page says so @FR-STO-001.9', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexId = await schoolIdOf(request, admin, annex);
    const headers = await bearerFor(request, personas.staff.email);
    const res = await request.get(`/api/v1/store/manage/schools/${annexId}/summary`, { headers });
    expect(res.status()).toBe(403);
    expect(await res.text()).toContain('No eres encargado de esta tienda.');

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${annexId}/resumen`);
      await expect(page.getByTestId('store-denied')).toContainText('No tienes acceso a esta tienda.');
    });
  });

  test('a store that is off answers 409, and a guardian is refused @FR-STO-001.9', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexId = await schoolIdOf(request, admin, annex);
    const off = await request.get(`/api/v1/store/manage/schools/${annexId}/summary`, { headers: admin });
    expect(off.status()).toBe(409);
    expect(await off.text()).toContain('La tienda está apagada.');

    const mainId = await schoolIdOf(request, admin, main);
    const parent = await bearerFor(request, personas.parent.email);
    expect((await request.get(`/api/v1/store/manage/schools/${mainId}/summary`, { headers: parent })).status()).toBe(403);
  });

  test('Tiendas counts the same orders this month as Ventas @FR-STO-001.9', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as {
      name: string;
      ordersThisMonth: number;
    }[];
    const summaryId = await schoolIdOf(request, admin, main);
    const summary = (await (await request.get(`/api/v1/store/manage/schools/${summaryId}/summary`, { headers: admin })).json()) as {
      tiles: { salesOrders: number };
    };
    expect(summary.tiles.salesOrders).toBe(counted.length);
    expect(rows.find((r) => r.name === main)!.ordersThisMonth).toBe(summary.tiles.salesOrders);
  });
});
