import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { placeOrderFor } from '../support/store-child';

/**
 * STO-001-S17 — the orders board for child orders: each card says who the order is for and where it goes, the board
 * filters by delivery and group (kept in the URL), search finds a child, the panel shows the real delivery, and the
 * Resumen says how many ready orders go to classrooms.
 * docs/product/slices/STO-001-S17-board-child-orders.md
 *
 * Runs in its own project after `after-store-child`. Serial. `beforeAll` turns classroom delivery on, makes Sofía a
 * manager and tops up Polo E2E; the orders are placed through the API (Ana by classroom and Beto by pickup for
 * Paula, one for Tomás himself). `afterAll` cancels them and puts classroom delivery, the stock (as a change), Sofía
 * and the carts back.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const polo = data.store.product;
const GROUP = data.classGroups.related;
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
  tomas: string;
} = { schoolId: '', classroomBefore: false, stockBefore: 0, sofiaAdded: false, placed: [], ana: '', beto: '', tomas: '' };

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

const board = () => `/store/manage/${world.schoolId}/pedidos`;
const column = (page: Page, stage: string) => page.getByTestId(`column-${stage}`);
const cardOf = (page: Page, numberLabel: string) => page.getByTestId('order-card').filter({ hasText: numberLabel });
const forOf = (page: Page, numberLabel: string) => cardOf(page, numberLabel).getByTestId('card-for');

/** Opens the filter menu and picks a value in one of its two selects. */
async function pick(page: Page, testId: 'filter-delivery' | 'filter-group', value: string) {
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await page.getByTestId(testId).selectOption(value);
  await page.getByRole('button', { name: 'Listo', exact: true }).click();
}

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
  const teacher = await bearerFor(request, personas.teacher.email);
  await clearCart(request, parent);
  await clearCart(request, teacher);

  // Ana by classroom, Beto by pickup (Paula), then Tomás for himself (pickup: "Para mí" is always pickup).
  const [ana] = await placeOrderFor(request, parent, { schoolId: world.schoolId, variantId, child: 'Ana', delivery: 'CLASSROOM' });
  const [beto] = await placeOrderFor(request, parent, { schoolId: world.schoolId, variantId, child: 'Beto' });
  const add = await request.post('/api/v1/store/cart/items', { headers: teacher, data: { variantId, quantity: 1 } });
  expect(add.ok(), await add.text()).toBeTruthy();
  const placed = await request.post('/api/v1/store/checkout', {
    headers: teacher,
    data: { schoolId: world.schoolId, paymentMethod: 'CARD', deliveries: [{ studentId: null, method: 'PICKUP' }] },
  });
  expect(placed.ok(), await placed.text()).toBeTruthy();
  const [tomas] = ((await placed.json()) as { orders: { id: string; numberLabel: string }[] }).orders;
  world.ana = ana.numberLabel;
  world.beto = beto.numberLabel;
  world.tomas = tomas.numberLabel;
  world.placed.push(ana.id, beto.id, tomas.id);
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
  await clearCart(request, await bearerFor(request, personas.teacher.email));
  await request.dispose();
});

test.describe('Board of child orders', () => {
  test('each card says who it is for and where it goes @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await expect(column(page, 'NEW')).toBeVisible();

      const ana = forOf(page, world.ana);
      await expect(ana).toContainText('Ana');
      await expect(ana).toContainText(GROUP);
      await expect(ana).toContainText('En su salón');
      const beto = forOf(page, world.beto);
      await expect(beto).toContainText('Beto');
      await expect(beto).toContainText(GROUP);
      await expect(beto).toContainText('Retiro');
      // The seeded orders have no child.
      await expect(forOf(page, label(data.store.openOrder.number))).toHaveText('—');
      await expect(forOf(page, label(data.store.secondOrder.number))).toHaveText('—');
      // Tomás bought for himself.
      await expect(forOf(page, world.tomas)).toHaveText('Para sí');
    });
  });

  test('filters by delivery and group, keeps them in the URL, and clears with the chip @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await expect(cardOf(page, world.ana)).toBeVisible();

      await pick(page, 'filter-delivery', 'CLASSROOM');
      await expect(page).toHaveURL(/entrega=CLASSROOM/);
      await expect(cardOf(page, world.ana)).toBeVisible();
      await expect(cardOf(page, world.beto)).toHaveCount(0);
      await expect(cardOf(page, world.tomas)).toHaveCount(0);
      await expect(cardOf(page, label(data.store.openOrder.number))).toHaveCount(0);
      // The column counts follow the filter: only Ana's order is classroom.
      await expect(column(page, 'NEW').getByTestId('column-count')).toHaveText('1');
      await expect(column(page, 'PREPARING').getByTestId('column-count')).toHaveText('0');

      await page.getByRole('button', { name: /Quitar filtro: Entrega/ }).click();
      await expect(page).not.toHaveURL(/entrega=/);
      await expect(cardOf(page, world.beto)).toBeVisible();

      await pick(page, 'filter-group', GROUP);
      await expect(cardOf(page, world.ana)).toBeVisible();
      await expect(cardOf(page, world.beto)).toBeVisible();
      await expect(cardOf(page, label(data.store.openOrder.number))).toHaveCount(0);
      await expect(cardOf(page, world.tomas)).toHaveCount(0);

      // A reload keeps the filter.
      await page.reload();
      await expect(page).toHaveURL(/grupo=/);
      await expect(page.getByText(`Grupo: ${GROUP}`)).toBeVisible();
      await expect(cardOf(page, world.ana)).toBeVisible();
      await expect(cardOf(page, label(data.store.openOrder.number))).toHaveCount(0);
    });
  });

  test('searching a child by name finds that order, ignoring case @FR-STO-001.10', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await expect(cardOf(page, world.ana)).toBeVisible();
      await page.getByTestId('orders-search').fill('BETO');
      await expect(page).toHaveURL(/q=BETO/);
      await expect(cardOf(page, world.beto)).toBeVisible();
      await expect(cardOf(page, world.ana)).toHaveCount(0);
      await expect(cardOf(page, label(data.store.openOrder.number))).toHaveCount(0);
    });
  });

  test('the panel shows who it is for, the real delivery, and the classroom hand-over once it is Listo @FR-STO-001.10', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await cardOf(page, world.ana).click();
      await expect(page.getByTestId('order-panel')).toBeVisible();
      await expect(page.getByTestId('panel-for')).toContainText('Ana');
      await expect(page.getByTestId('panel-for')).toContainText(GROUP);
      await expect(page.getByTestId('panel-delivery')).toHaveText(`En su salón · ${GROUP}`);
    });

    const anaId = world.placed[0];
    await managerStatus(request, admin, anaId, 'PROCESSING');
    await managerStatus(request, admin, anaId, 'READY');
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await column(page, 'READY').getByTestId('order-card').filter({ hasText: world.ana }).click();
      await expect(page.getByTestId('action-forward')).toHaveText('Marcar entregado en el salón');
    });

    // Beto's pickup order keeps the pickup wording.
    await asSofia(browser, async (page) => {
      await page.goto(board());
      await cardOf(page, world.beto).click();
      await expect(page.getByTestId('panel-delivery')).toContainText('Retiro en la tienda');
    });
  });

  test('the Resumen says how many ready orders go to classrooms @FR-STO-001.9', async ({ browser }) => {
    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/resumen`);
      // Ana's order is Listo, and so is the seeded one (a pickup order).
      await expect(page.getByTestId('tile-ready')).toContainText('1 van a salones');
    });
  });
});
