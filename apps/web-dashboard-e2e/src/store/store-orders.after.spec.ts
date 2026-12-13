import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { E2E_EMAIL_FILE } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S04 — the orders board: a manager works the store's orders, moves them one step, undoes, cancels with a
 * reason (stock back), and the buyer is told when the order is ready or cancelled.
 * docs/product/slices/STO-001-S04-orders-board.md
 *
 * Runs in its own project after `after-store-managers` (see playwright.config.ts). Serial. The cancel works on a
 * fresh order the spec places itself, because a cancelled order is final; T-0001 and T-0002 are put back to Nuevo
 * in `afterAll`, and Sofía stops being a manager.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const parentName = `${personas.parent.firstName} ${personas.parent.lastName}`;
const [first, second] = [data.store.openOrder, data.store.secondOrder];
const label = (n: number) => `T-${String(n).padStart(4, '0')}`;

type Headers = Record<string, string>;
type Card = { id: string; numberLabel: string; status: string };

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schoolIdOf(request: APIRequestContext, headers: Headers, name: string) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  return ((await res.json()) as { schoolId: string; name: string }[]).find((r) => r.name === name)!.schoolId;
}

/** Finds an order of the board by its number, in any column. */
async function findOrder(request: APIRequestContext, headers: Headers, schoolId: string, numberLabel: string) {
  for (const stage of ['NEW', 'PREPARING', 'READY', 'DELIVERED_TODAY']) {
    const res = await request.get(
      `/api/v1/store/admin/orders?schoolId=${schoolId}&stage=${stage}&q=${encodeURIComponent(numberLabel)}`,
      { headers },
    );
    expect(res.status()).toBe(200);
    const found = ((await res.json()) as { items: Card[] }).items.find((c) => c.numberLabel === numberLabel);
    if (found) return found;
  }
  throw new Error(`${numberLabel} is not on the board`);
}

async function setStatus(request: APIRequestContext, headers: Headers, orderId: string, status: string, reason?: string) {
  return request.patch('/api/v1/store/admin/orders/status', { headers, data: { orderId, status, reason } });
}

/** Puts T-0001 and T-0002 back to Nuevo (a delivered order only goes back on its own school day). */
async function backToNew(request: APIRequestContext, headers: Headers, schoolId: string) {
  for (const n of [first.number, second.number]) {
    const card = await findOrder(request, headers, schoolId, label(n));
    for (let guard = 0; guard < 4; guard++) {
      const order = (await (await request.get(`/api/v1/store/orders/${card.id}`, { headers })).json()) as {
        status: string;
        actions: { undo: string | null } | null;
      };
      if (order.status === 'PENDING' || order.status === 'CONFIRMED' || !order.actions?.undo) break;
      await setStatus(request, headers, card.id, order.actions.undo);
    }
  }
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
  await backToNew(request, admin, schoolId);
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  await backToNew(request, admin, schoolId);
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

const column = (page: Page, stage: string) => page.getByTestId(`column-${stage}`);
const cardOf = (page: Page, stage: string, numberLabel: string) =>
  column(page, stage).getByTestId('order-card').filter({ hasText: numberLabel });

/** Opens the side panel of an order and waits for it. */
async function openPanel(page: Page, stage: string, numberLabel: string) {
  await cardOf(page, stage, numberLabel).click();
  await expect(page.getByTestId('order-panel')).toBeVisible();
}

function emailsTo(address: string): { subject: string; html: string }[] {
  if (!existsSync(E2E_EMAIL_FILE)) return [];
  return readFileSync(E2E_EMAIL_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((m) => m.to === address);
}

async function parentNotifications(request: APIRequestContext, type: string) {
  const headers = await bearerFor(request, personas.parent.email);
  const res = await request.get(`/api/v1/notifications?type=${type}`, { headers });
  return ((await res.json()) as { notifications: { title: string; message: string }[] }).notifications;
}

test.describe('The board', () => {
  test('Sofía opens Pedidos from Resumen with both orders under Nuevos; search finds T-0002 @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto('/home');
      await page.getByRole('navigation').getByRole('link', { name: /^Tienda/ }).click();
      await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/resumen$/);
      await page.getByTestId('tab-pedidos').click();
      await expect(page).toHaveURL(/\/store\/manage\/[^/]+\/pedidos$/);

      for (const [n, total] of [
        [first.number, '12.50'],
        [second.number, '25.00'],
      ] as const) {
        const card = cardOf(page, 'NEW', label(n));
        await expect(card).toBeVisible();
        await expect(card).toContainText(parentName);
        await expect(card).toContainText(total);
      }

      await page.getByTestId('orders-search').fill('0002');
      await expect(cardOf(page, 'NEW', label(second.number))).toBeVisible();
      await expect(cardOf(page, 'NEW', label(first.number))).toHaveCount(0);
    });
  });

  test('moving T-0001 to ready tells the parent: notification, email, and the pickup code @FR-STO-001.10 @FR-STO-001.11', async ({
    browser,
    request,
  }) => {
    await asSofia(browser, async (page) => {
      const schoolId = await schoolIdOf(request, await bearerFor(request, personas.admin.email), main);
      await page.goto(`/store/manage/${schoolId}/pedidos`);
      await openPanel(page, 'NEW', label(first.number));
      await page.getByTestId('action-forward').click();
      await expect(page.getByTestId('panel-status')).toContainText('Preparando');
      await page.getByTestId('action-forward').click();
      await expect(page.getByTestId('panel-status')).toContainText('Listo para retirar');
      await expect(page.getByTestId('panel-code')).toHaveText(first.pickupCode);
      await page.keyboard.press('Escape');
      await expect(cardOf(page, 'READY', label(first.number))).toBeVisible();
    });

    const title = `Tu pedido ${label(first.number)} está listo`;
    await expect
      .poll(async () => (await parentNotifications(request, 'STORE_ORDER_READY')).map((n) => n.title))
      .toContain(title);
    const note = (await parentNotifications(request, 'STORE_ORDER_READY')).find((n) => n.title === title)!;
    expect(note.message).toContain(`Código de retiro: ${first.pickupCode}`);
    await expect.poll(() => emailsTo(personas.parent.email).some((m) => m.subject === title)).toBe(true);

    // The parent sees the same code in Mis pedidos.
    const context = await browser.newContext({ storageState: storageStatePath('parent') });
    const parent = await context.newPage();
    await parent.goto(`/store/${data.store.slug}/orders`);
    const row = parent.getByRole('row').filter({ hasText: label(first.number) });
    await expect(row).toContainText('Listo para retirar');
    await expect(row).toContainText(first.pickupCode);
    await context.close();
  });

  test('delivering, undoing and delivering again @FR-STO-001.10', async ({ browser, request }) => {
    await asSofia(browser, async (page) => {
      const schoolId = await schoolIdOf(request, await bearerFor(request, personas.admin.email), main);
      await page.goto(`/store/manage/${schoolId}/pedidos`);
      await openPanel(page, 'READY', label(first.number));
      await page.getByTestId('action-forward').click();
      await expect(page.getByTestId('panel-status')).toContainText('Entregado');
      await page.getByTestId('action-undo').click();
      await expect(page.getByTestId('panel-status')).toContainText('Listo para retirar');
      await page.getByTestId('action-forward').click();
      await expect(page.getByTestId('panel-status')).toContainText('Entregado');
      await page.keyboard.press('Escape');
      await expect(cardOf(page, 'DELIVERED_TODAY', label(first.number))).toBeVisible();
    });
  });

  test('cancelling needs a reason, puts the stock back and tells the parent @FR-STO-001.10 @FR-STO-001.11', async ({
    browser,
    request,
  }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const parent = await bearerFor(request, personas.parent.email);
    const stockOf = async () => {
      const res = await request.get(`/api/v1/store/admin/products?schoolId=${schoolId}`, { headers: admin });
      const products = (await res.json()) as { name: string; variants: { stock: number }[] }[];
      return products.find((p) => p.name === data.store.product.name)!.variants[0].stock;
    };
    const variantId = (
      (await (await request.get(`/api/v1/store/public/products?schoolId=${schoolId}`, { headers: parent })).json()) as {
        name: string;
        variants: { id: string }[];
      }[]
    ).find((p) => p.name === data.store.product.name)!.variants[0].id;

    const before = await stockOf();
    expect(
      (await request.post('/api/v1/store/cart/items', { headers: parent, data: { variantId, quantity: 2 } })).ok(),
    ).toBeTruthy();
    const placed = await request.post('/api/v1/store/checkout', { headers: parent, data: { schoolId, paymentMethod: 'CARD' } });
    expect(placed.ok()).toBeTruthy();
    const { numberLabel } = (await placed.json()) as { numberLabel: string };
    expect(await stockOf()).toBe(before - 2);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/pedidos`);
      await openPanel(page, 'NEW', numberLabel);
      await page.getByTestId('action-cancel').click();
      const dialog = page.getByRole('dialog').filter({ hasText: `¿Cancelar el pedido ${numberLabel}?` });
      await expect(dialog).toContainText('El inventario vuelve a la tienda y avisamos a');
      await expect(dialog.getByTestId('cancel-confirm')).toBeDisabled();
      await dialog.getByTestId('cancel-reason').fill('Talla equivocada');
      await dialog.getByTestId('cancel-confirm').click();
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId('panel-status')).toContainText('Cancelado');
      await page.keyboard.press('Escape');
      await expect(cardOf(page, 'NEW', numberLabel)).toHaveCount(0);
    });

    expect(await stockOf()).toBe(before);
    await expect
      .poll(async () => (await parentNotifications(request, 'STORE_ORDER_CANCELLED')).map((n) => n.title))
      .toContain(`Pedido ${numberLabel} cancelado`);
    const note = (await parentNotifications(request, 'STORE_ORDER_CANCELLED')).find(
      (n) => n.title === `Pedido ${numberLabel} cancelado`,
    )!;
    expect(note.message).toContain('Motivo: Talla equivocada');
  });
});

test.describe('The API rules', () => {
  test('a delivered order cannot go back to Preparando (409) @FR-STO-001.10', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const card = await findOrder(request, admin, schoolId, label(first.number));
    expect(card.status).toBe('DELIVERED');
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    const res = await setStatus(request, sofiaHeaders, card.id, 'PROCESSING');
    expect(res.status()).toBe(409);
    expect(await res.text()).toContain('Cambio de estado no permitido.');
  });

  test('a manager of Colegio E2E gets 403 on the orders of the annex @FR-STO-001.10', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexId = await schoolIdOf(request, admin, annex);
    const headers = await bearerFor(request, personas.staff.email);
    const res = await request.get(`/api/v1/store/admin/orders?schoolId=${annexId}&stage=NEW`, { headers });
    expect(res.status()).toBe(403);
  });
});
