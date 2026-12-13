import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { childId } from '../support/store-child';

/**
 * STO-001-S08 — buy for a child, with delivery per child: Paula chooses who she is buying for, the cart groups by
 * child and moves lines, checkout offers classroom or pickup per child, pays once and gets one order per child, is
 * told when a classroom order is ready, and cannot buy for a child that isn't hers (BR .12).
 * docs/product/slices/STO-001-S08-buy-for-a-child.md
 *
 * Runs in its own project after `after-store-cart`. Serial. `beforeAll` turns classroom delivery on, makes Sofía a
 * manager with notices on and tops up Polo E2E; `afterAll` cancels what is still open and puts classroom delivery,
 * the notices, the stock (as a change) and both carts back.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const { slug } = data.store;
const polo = data.store.product;
const GROUP = data.classGroups.related;
const NOT_YOURS = 'Ese estudiante no está vinculado a tu cuenta en esta escuela.';
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const WANTED_STOCK = 6;

type Headers = Record<string, string>;
type Product = { id: string; name: string; variants: { id: string; label: string; stock: number }[] };
type Order = { id: string; numberLabel: string; status: string; paymentStatus: string; pickupCode: string | null; studentName: string | null; deliveryMethod: string; classGroupName: string | null };

const world: {
  schoolId: string;
  classroomBefore: boolean;
  notifyBefore: boolean;
  stockBefore: number;
  sofiaAdded: boolean;
  placed: string[];
  ana: string;
  beto: string;
} = { schoolId: '', classroomBefore: false, notifyBefore: true, stockBefore: 0, sofiaAdded: false, placed: [], ana: '', beto: '' };

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const manage = () => `/api/v1/store/manage/schools/${world.schoolId}`;

async function setSettings(request: APIRequestContext, admin: Headers, body: Record<string, unknown>) {
  const res = await request.patch(`${manage()}/settings`, { headers: admin, data: body });
  expect(res.ok(), await res.text()).toBeTruthy();
}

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

async function notices(request: APIRequestContext, headers: Headers, type: string) {
  const res = await request.get(`/api/v1/notifications?type=${type}`, { headers });
  return ((await res.json()) as { notifications: { title: string; message: string }[] }).notifications;
}

async function managerStatus(request: APIRequestContext, admin: Headers, orderId: string, status: string, reason?: string) {
  const res = await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId, status, reason } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function as(browser: Browser, persona: keyof typeof personas, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

/** Opens Polo E2E and adds one to the cart for whoever the header chips have chosen. */
async function addPolo(page: Page) {
  await page.goto(`/store/${slug}`);
  await page.getByRole('link').filter({ hasText: polo.name }).click();
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByText('Añadido al carrito')).toBeVisible();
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
  world.notifyBefore = settings.notifyManagers;
  await setSettings(request, admin, { classroomDeliveryEnabled: true, pickupEnabled: true, notifyManagers: true, cardEnabled: true });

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
  const parent = await bearerFor(request, personas.parent.email);
  world.ana = await childId(request, parent, world.schoolId, 'Ana');
  world.beto = await childId(request, parent, world.schoolId, 'Beto');
  await clearCart(request, parent);
  await clearCart(request, await bearerFor(request, personas.teacher.email));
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
      const current = (await orderOf(request, admin, id)) as Order & { actions: { undo: string | null } | null };
      if (!['PROCESSING', 'READY'].includes(current.status) || !current.actions?.undo) break;
      await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: current.actions.undo } });
    }
    await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: 'CANCELLED', reason: 'Limpieza e2e' } });
  }
  await setSettings(request, admin, { classroomDeliveryEnabled: world.classroomBefore, notifyManagers: world.notifyBefore });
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

test.describe('Comprando para', () => {
  test('Paula chooses between Ana and Beto, the cart groups by child and a move merges the lines @FR-STO-001.16', async ({ browser, request }) => {
    await clearCart(request, await bearerFor(request, personas.parent.email));
    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}`);
      const chips = page.getByTestId('buying-for');
      await expect(chips).toContainText('Comprando para');
      await expect(page.getByTestId('buying-for-Ana')).toHaveAttribute('aria-checked', 'true');

      await addPolo(page);
      await page.getByTestId('buying-for-Beto').click();
      await expect(page.getByTestId('buying-for-Beto')).toHaveAttribute('aria-checked', 'true');
      await page.getByTestId('add-to-cart').click();
      await expect(page.getByText('Añadido al carrito').first()).toBeVisible();

      await page.goto(`/store/${slug}/cart`);
      const titles = page.getByTestId('cart-group-title');
      await expect(titles).toHaveText(['Para Ana', 'Para Beto']);
      for (const group of await page.getByTestId('cart-group').all()) await expect(group.getByTestId('cart-line')).toHaveCount(1);

      // Move Beto's line to Ana: one group with quantity 2.
      await page.getByTestId('cart-group').filter({ hasText: 'Para Beto' }).getByTestId('cart-move').selectOption({ label: 'Ana' });
      await expect(titles).toHaveText(['Para Ana']);
      const line = page.getByTestId('cart-line');
      await expect(line).toHaveCount(1);
      await expect(line.locator('[aria-live="polite"]')).toHaveText('2');
    });
    await clearCart(request, await bearerFor(request, personas.parent.email));
  });

  test('a guardian cannot buy for a child that is not hers, or for nobody @BR-STO-001.12', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const variantId = (await poloOf(request, admin)).variants[0].id;
    const students = (await (await request.get(`/api/v1/students/by-school/${world.schoolId}`, { headers: admin })).json()) as {
      id: string;
      firstName: string;
    }[];
    const carla = students.find((s) => s.firstName === 'Carla')!;

    const foreign = await request.post('/api/v1/store/cart/items', { headers: parent, data: { variantId, quantity: 1, studentId: carla.id } });
    expect(foreign.status()).toBe(400);
    expect(((await foreign.json()) as { message: string }).message).toBe(NOT_YOURS);

    const nobody = await request.post('/api/v1/store/cart/items', { headers: parent, data: { variantId, quantity: 1 } });
    expect(nobody.status()).toBe(400);
    expect(((await nobody.json()) as { message: string }).message).toBe(NOT_YOURS);
  });

  test('a teacher sees no Comprando para, buys Para mí and gets pickup only @FR-STO-001.16', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const teacher = await bearerFor(request, personas.teacher.email);
    const variantId = (await poloOf(request, admin)).variants[0].id;
    expect((await request.post('/api/v1/store/cart/items', { headers: teacher, data: { variantId, quantity: 1 } })).ok()).toBeTruthy();

    await as(browser, 'teacher', async (page) => {
      await page.goto(`/store/${slug}`);
      await expect(page.getByTestId('store-header')).toBeVisible();
      await expect(page.getByTestId('buying-for')).toHaveCount(0);
      await page.goto(`/store/${slug}/cart`);
      await expect(page.getByTestId('cart-group-title')).toHaveText(['Para mí']);
      await page.getByTestId('cart-continue').click();
      await expect(page.getByTestId('delivery-me-PICKUP')).toContainText('Retiro en la tienda');
      await expect(page.getByTestId('delivery-me-CLASSROOM')).toHaveCount(0);
    });
    await clearCart(request, teacher);
  });
});

test.describe('Delivery per child', () => {
  test('Paula pays once and gets one order per child, classroom for Ana and pickup for Beto @FR-STO-001.17 @BR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const staff = await bearerFor(request, personas.staff.email);
    const variantId = (await poloOf(request, admin)).variants[0].id;
    await clearCart(request, parent);
    for (const studentId of [world.ana, world.beto]) {
      const add = await request.post('/api/v1/store/cart/items', { headers: parent, data: { variantId, quantity: 1, studentId } });
      expect(add.ok(), await add.text()).toBeTruthy();
    }
    const noticesBefore = (await notices(request, staff, 'STORE_ORDER_NEW')).length;

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      for (const id of [world.ana, world.beto]) {
        await expect(page.getByTestId(`delivery-${id}-CLASSROOM`)).toContainText(`En su salón · ${GROUP}`);
        await expect(page.getByTestId(`delivery-${id}-PICKUP`)).toContainText('Retiro en la tienda');
      }
      await page.getByTestId(`delivery-${world.beto}-PICKUP`).locator('input').check();
      await page.getByTestId('checkout-submit').click();

      await expect(page.getByRole('heading', { name: '¡Pedido recibido!' })).toBeVisible();
      const rows = page.getByTestId('order-row');
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText(`Para Ana · En su salón · ${GROUP}`);
      await expect(rows.nth(1)).toContainText('Para Beto · Retiro en la tienda');
      await expect(page.getByTestId('next-steps')).toContainText('Lo entregamos en su salón cuando esté listo.');
      await expect(page.getByTestId('next-steps')).toContainText('Pagado con tarjeta.');
      await expect(page.getByRole('link', { name: 'Ver mis pedidos' })).toHaveAttribute('href', `/store/${slug}/orders`);
    });

    const orders = (await (await request.get(`/api/v1/store/orders?schoolId=${world.schoolId}`, { headers: parent })).json()) as Order[];
    const mine = orders.filter((o) => ['Ana', 'Beto'].includes(o.studentName ?? '') && o.status !== 'CANCELLED').slice(0, 2);
    const forAna = orders.find((o) => o.studentName === 'Ana' && o.deliveryMethod === 'CLASSROOM')!;
    const forBeto = orders.find((o) => o.studentName === 'Beto' && o.deliveryMethod === 'PICKUP')!;
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(forAna.classGroupName).toBe(GROUP);
    expect(forAna.paymentStatus).toBe('PAID');
    expect(forBeto.paymentStatus).toBe('PAID');
    world.placed.push(forAna.id, forBeto.id);
    await expect.poll(async () => (await notices(request, staff, 'STORE_ORDER_NEW')).length).toBe(noticesBefore + 2);
  });

  test('a classroom order goes Listo: Paula is told it goes to the classroom, with no pickup code @FR-STO-001.19 @FR-STO-001.11', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const id = world.placed[0];
    const order = await orderOf(request, parent, id);
    expect(order.studentName).toBe('Ana');

    await managerStatus(request, admin, id, 'PROCESSING');
    await managerStatus(request, admin, id, 'READY');
    await expect
      .poll(async () => (await notices(request, parent, 'STORE_ORDER_READY')).map((n) => n.message))
      .toContain(`El pedido ${order.numberLabel} de Ana va a su salón (${GROUP}).`);
    expect((await orderOf(request, parent, id)).pickupCode).toBeNull();
    // The back office still has the code.
    expect((await orderOf(request, admin, id)).pickupCode).toMatch(/^\d{4}$/);

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      const row = page.getByTestId('order-row').filter({ hasText: order.numberLabel });
      await expect(row).toContainText('Va a su salón');
      await expect(row.getByTestId('order-for')).toHaveText('Ana');
      await expect(row.getByTestId('order-delivery')).toContainText(`En su salón · ${GROUP}`);
      await expect(row.getByTestId('pickup-code')).toHaveCount(0);
    });
  });

  test('a draft store with pickup off and classroom on is not missing a delivery method @BR-STO-001.5', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as { schoolId: string; name: string; status: string }[];
    const annex = rows.find((r) => r.name === data.store.annex.name)!;
    const url = `/api/v1/store/manage/schools/${annex.schoolId}`;
    try {
      if (annex.status === 'OFF') expect((await request.put(`${url}/enabled`, { headers: admin, data: { enabled: true } })).ok()).toBeTruthy();
      await request.patch(`${url}/settings`, { headers: admin, data: { pickupEnabled: false, classroomDeliveryEnabled: false } });
      let settings = await (await request.get(`${url}/settings`, { headers: admin })).json();
      expect(settings.missing).toContain('una forma de entrega');
      await request.patch(`${url}/settings`, { headers: admin, data: { classroomDeliveryEnabled: true } });
      settings = await (await request.get(`${url}/settings`, { headers: admin })).json();
      expect(settings.status).toBe('DRAFT');
      expect(settings.missing).not.toContain('una forma de entrega');
    } finally {
      await request.patch(`${url}/settings`, { headers: admin, data: { pickupEnabled: true, classroomDeliveryEnabled: false } });
      if (annex.status === 'OFF') await request.put(`${url}/enabled`, { headers: admin, data: { enabled: false } });
    }
  });
});
