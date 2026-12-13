import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { placeOrderFor } from '../support/store-child';

/**
 * STO-001-S18 — printing: the classroom delivery list (one section per group, Recibido box, only ready classroom
 * orders), the empty state, the order labels (pickup code on pickup orders only), and the chrome hidden for print.
 * docs/product/slices/STO-001-S18-printing.md
 *
 * Runs in its own project after `after-store-board`. Serial. `beforeAll` turns classroom delivery on, makes Sofía a
 * manager and tops up Polo E2E; Paula's orders (Ana by classroom, Beto by pickup) are placed through the API and
 * moved to Listo. `afterAll` cancels them and puts classroom delivery, the stock (as a change), Sofía and the carts
 * back. Printing changes nothing, so no test writes.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const polo = data.store.product;
const GROUP = data.classGroups.related;
const EMPTY_GROUP = '8°A E2E';
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const WANTED_STOCK = 6;
const label = (n: number) => `T-${String(n).padStart(4, '0')}`;

type Headers = Record<string, string>;
type Product = { id: string; name: string; variants: { id: string; label: string; stock: number }[] };
type Order = { id: string; numberLabel: string; status: string; actions?: { undo: string | null } | null };

const world: {
  schoolId: string;
  classroomBefore: boolean;
  stockBefore: number;
  sofiaAdded: boolean;
  placed: string[];
  ana: string;
  beto: string;
  betoCode: string;
} = { schoolId: '', classroomBefore: false, stockBefore: 0, sofiaAdded: false, placed: [], ana: '', beto: '', betoCode: '' };

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const manage = () => `/api/v1/store/manage/schools/${world.schoolId}`;

async function poloOf(request: APIRequestContext, admin: Headers): Promise<Product> {
  const res = await request.get(`/api/v1/store/admin/products?schoolId=${world.schoolId}`, { headers: admin });
  expect(res.status()).toBe(200);
  return ((await res.json()) as Product[]).find((p) => p.name === polo.name)!;
}

async function stockOf(request: APIRequestContext, admin: Headers) {
  return (await poloOf(request, admin)).variants.reduce((sum, v) => sum + v.stock, 0);
}

/** Changes the stock of the product's first size by `delta` (the API takes changes, not totals). */
async function moveStock(request: APIRequestContext, admin: Headers, delta: number) {
  if (delta === 0) return;
  const p = await poloOf(request, admin);
  const res = await request.patch('/api/v1/store/admin/products', {
    headers: admin,
    data: { id: p.id, variants: p.variants.map((v, i) => ({ id: v.id, label: v.label, sortOrder: i, stockDelta: i === 0 ? delta : 0 })) },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function clearCart(request: APIRequestContext, headers: Headers) {
  await request.post('/api/v1/store/cart/clear', { headers, data: { schoolId: world.schoolId } });
}

async function orderOf(request: APIRequestContext, headers: Headers, id: string): Promise<Order> {
  return (await (await request.get(`/api/v1/store/orders/${id}`, { headers })).json()) as Order;
}

async function managerStatus(request: APIRequestContext, admin: Headers, orderId: string, status: string) {
  const res = await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId, status } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function asSofia(browser: Browser, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('staff') });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const printList = () => `/store/manage/${world.schoolId}/pedidos/imprimir`;
const board = () => `/store/manage/${world.schoolId}/pedidos`;

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as {
    schoolId: string;
    name: string;
    status: string;
  }[];
  const row = rows.find((r) => r.name === main)!;
  world.schoolId = row.schoolId;
  if (row.status === 'PAUSED') await request.post(`${manage()}/status`, { headers: admin, data: { status: 'OPEN' } });
  const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
  world.classroomBefore = settings.classroomDeliveryEnabled;
  const set = await request.patch(`${manage()}/settings`, {
    headers: admin,
    data: { classroomDeliveryEnabled: true, pickupEnabled: true, cardEnabled: true },
  });
  expect(set.ok(), await set.text()).toBeTruthy();

  const base = `${manage()}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { name: string }[];
  if (!current.some((m) => m.name === sofia)) {
    const candidates = (await (await request.get(`${base}/candidates`, { headers: admin })).json()) as { userId: string; name: string }[];
    const added = await request.post(base, { headers: admin, data: { userId: candidates.find((c) => c.name === sofia)!.userId } });
    expect(added.ok()).toBeTruthy();
    world.sofiaAdded = true;
  }

  world.stockBefore = await stockOf(request, admin);
  if (world.stockBefore < WANTED_STOCK) await moveStock(request, admin, WANTED_STOCK - world.stockBefore);
  const variantId = (await poloOf(request, admin)).variants[0].id;
  const parent = await bearerFor(request, personas.parent.email);
  await clearCart(request, parent);

  const [ana] = await placeOrderFor(request, parent, { schoolId: world.schoolId, variantId, child: 'Ana', delivery: 'CLASSROOM' });
  const [beto] = await placeOrderFor(request, parent, { schoolId: world.schoolId, variantId, child: 'Beto' });
  world.ana = ana.numberLabel;
  world.beto = beto.numberLabel;
  world.placed.push(ana.id, beto.id);
  for (const id of world.placed) {
    await managerStatus(request, admin, id, 'PROCESSING');
    await managerStatus(request, admin, id, 'READY');
  }
  // The manager sees the pickup code (BR .16).
  world.betoCode = ((await (await request.get(`/api/v1/store/orders/${beto.id}`, { headers: admin })).json()) as { pickupCode: string }).pickupCode;
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  // Open orders go back to the store: walk them back to Nuevo and cancel (stock returns with the cancel).
  for (const id of world.placed) {
    const order = await orderOf(request, admin, id);
    if (!['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'].includes(order.status)) continue;
    for (let guard = 0; guard < 3; guard++) {
      const current = await orderOf(request, admin, id);
      if (!['PROCESSING', 'READY'].includes(current.status) || !current.actions?.undo) break;
      await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: current.actions.undo } });
    }
    await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: 'CANCELLED', reason: 'Limpieza e2e' } });
  }
  await request.patch(`${manage()}/settings`, { headers: admin, data: { classroomDeliveryEnabled: world.classroomBefore } });
  await moveStock(request, admin, world.stockBefore - (await stockOf(request, admin)));
  if (world.sofiaAdded) {
    const base = `${manage()}/managers`;
    const current = (await (await request.get(base, { headers: admin })).json()) as { userId: string; name: string }[];
    for (const m of current.filter((x) => x.name === sofia)) await request.delete(`${base}/${m.userId}`, { headers: admin });
  }
  await clearCart(request, await bearerFor(request, personas.parent.email));
  await request.dispose();
});

test.describe('Printing', () => {
  test('the classroom list has the group section with Ana, her items and a Recibido box, and not Beto or the seeded orders @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await expect(page.getByTestId('order-card').filter({ hasText: world.ana })).toBeVisible();
      await page.getByTestId('print-classroom-list').click();
      await expect(page).toHaveURL(/\/pedidos\/imprimir/);

      const section = page.getByTestId('print-group').filter({ hasText: GROUP });
      await expect(section.getByTestId('print-title')).toHaveText(`Entregas en el salón · ${GROUP}`);
      const row = section.getByTestId('print-row').filter({ hasText: world.ana });
      await expect(row).toContainText('Ana');
      await expect(row).toContainText(`1 × ${polo.name}`);
      await expect(row.getByTestId('print-received')).toBeVisible();
      await expect(page.getByTestId('print-row')).toHaveCount(1);
      await expect(page.getByText(world.beto)).toHaveCount(0);
      await expect(page.getByText(label(data.store.openOrder.number))).toHaveCount(0);
      await expect(page.getByText(label(data.store.secondOrder.number))).toHaveCount(0);
      await expect(page.getByTestId('print-now')).toBeEnabled();
    });
  });

  test('a group with no ready classroom orders says so and disables Imprimir @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(`${printList()}?grupo=${encodeURIComponent(EMPTY_GROUP)}`);
      await expect(page.getByTestId('print-empty')).toHaveText('No hay pedidos listos para entregar en salones.');
      await expect(page.getByTestId('print-now')).toBeDisabled();
    });
  });

  test('the label of Beto\'s pickup order has the number, the child, the shop, the items and the pickup code @FR-STO-001.10 @BR-STO-001.16', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await page.getByTestId('order-card').filter({ hasText: world.beto }).click();
      await page.getByTestId('action-label').click();
      await expect(page).toHaveURL(/\/pedidos\/[^/]+\/etiqueta/);

      await expect(page.getByTestId('label-number')).toHaveText(world.beto);
      await expect(page.getByTestId('label-for')).toHaveText(`Para Beto · ${GROUP}`);
      await expect(page.getByTestId('label-delivery')).toContainText('Retiro en la tienda');
      await expect(page.getByTestId('label-items')).toContainText(`1 × ${polo.name}`);
      await expect(page.getByTestId('label-code')).toHaveText(`Código de retiro: ${world.betoCode}`);
    });
  });

  test('the label of Ana\'s classroom order shows no pickup code @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await page.getByTestId('order-card').filter({ hasText: world.ana }).click();
      await page.getByTestId('action-label').click();
      await expect(page.getByTestId('label-number')).toHaveText(world.ana);
      await expect(page.getByTestId('label-for')).toHaveText(`Para Ana · ${GROUP}`);
      await expect(page.getByTestId('label-delivery')).toHaveText(`En su salón · ${GROUP}`);
      await expect(page.getByTestId('label-code')).toHaveCount(0);
    });
  });

  test('printing hides the sidebar and the buttons @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(printList());
      await expect(page.getByTestId('print-group').first()).toBeVisible();
      await expect(page.locator('#sidebar')).toBeVisible();
      await expect(page.getByTestId('print-now')).toBeVisible();
      await page.emulateMedia({ media: 'print' });
      await expect(page.locator('#sidebar')).toBeHidden();
      await expect(page.getByTestId('print-now')).toBeHidden();
      await expect(page.getByTestId('print-back')).toBeHidden();
      await expect(page.getByTestId('print-group').first()).toBeVisible();
    });
  });
});
