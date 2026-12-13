import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S19 — "Por cobrar en cuentas familiares" in the Resumen (admins only, linking to Finanzas) and the
 * "Pagos con tarjeta" switch in Configuración, with the note when card and family account are both off.
 * docs/product/slices/STO-001-S19-owed-tile-and-card-switch.md
 *
 * Runs in its own project after `after-store-family`, which leaves a delivered, unpaid family-account order on
 * "Familia E2E": the amounts here are read from the summary API before and after, not assumed. Serial.
 * `beforeAll` turns the family account and card on (pickup only), makes Sofía a manager and places two
 * family-account orders; `afterAll` voids the payment, cancels what is open and restores switches, stock and carts.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const polo = data.store.product;
const slug = data.store.slug;
const WANTED_STOCK = 6;
const NO_ONLINE = 'Sin tarjeta ni cuenta familiar, las familias pagarán al retirar.';
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
/** Yesterday (UTC): never after the school's today, whatever the runner's time zone. */
const receivedAt = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

type Headers = Record<string, string>;
type Product = { id: string; name: string; price: number; variants: { id: string; label: string; stock: number }[] };
type Order = { id: string; numberLabel: string; status: string; paymentStatus: string; paymentMethod: string };
type Owed = { total: number; orders: number } | null;

const world: {
  schoolId: string;
  before: { chargeToAccountEnabled: boolean; cardEnabled: boolean; pickupEnabled: boolean; classroomDeliveryEnabled: boolean };
  stockBefore: number;
  variantId: string;
  price: number;
  students: Record<string, string>;
  placed: string[];
  payments: string[];
  sofiaAdded: boolean;
  baseline: { total: number; orders: number };
} = {
  schoolId: '',
  before: { chargeToAccountEnabled: false, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false },
  stockBefore: 0,
  variantId: '',
  price: 0,
  students: {},
  placed: [],
  payments: [],
  sofiaAdded: false,
  baseline: { total: 0, orders: 0 },
};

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

async function owedOf(request: APIRequestContext, admin: Headers): Promise<Owed> {
  const res = await request.get(`${manage()}/summary`, { headers: admin });
  expect(res.status()).toBe(200);
  return ((await res.json()) as { tiles: { owed: Owed } }).tiles.owed;
}

async function orderOf(request: APIRequestContext, headers: Headers, id: string): Promise<Order & { actions?: { undo: string | null } | null }> {
  return (await (await request.get(`/api/v1/store/orders/${id}`, { headers })).json()) as Order & { actions?: { undo: string | null } | null };
}

/** Paula checks out one family-account order for a child. */
async function placeFamilyOrder(request: APIRequestContext, parent: Headers, child: string): Promise<Order> {
  await clearCart(request, parent);
  const add = await request.post('/api/v1/store/cart/items', {
    headers: parent,
    data: { variantId: world.variantId, quantity: 1, studentId: world.students[child] },
  });
  expect(add.ok(), await add.text()).toBeTruthy();
  const placed = await request.post('/api/v1/store/checkout', {
    headers: parent,
    data: { schoolId: world.schoolId, paymentMethod: 'FAMILY_ACCOUNT', deliveries: [{ studentId: world.students[child], method: 'PICKUP' }] },
  });
  expect(placed.ok(), await placed.text()).toBeTruthy();
  const [order] = ((await placed.json()) as { orders: Order[] }).orders;
  world.placed.push(order.id);
  return order;
}

/** The front desk registers a transfer against the order's charge, as an admin does. */
async function payAtFrontDesk(request: APIRequestContext, admin: Headers, parent: Headers, order: Order) {
  const accounts = (await (await request.get('/api/v1/finance/me/accounts', { headers: parent })).json()) as {
    id: string;
    school: { name: string };
    charges: { id: string; description: string; netAmount: number }[];
  }[];
  const account = accounts.find((a) => a.school.name === main)!;
  const charge = account.charges.find((c) => c.description.startsWith(`Tienda · ${order.numberLabel} · `))!;
  const res = await request.post('/api/v1/finance/payments', {
    headers: admin,
    data: {
      accountId: account.id,
      method: 'BANK_TRANSFER',
      amount: charge.netAmount,
      receivedAt,
      reference: 'OWED-E2E-001',
      allocations: [{ chargeId: charge.id, amount: charge.netAmount }],
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  world.payments.push(((await res.json()) as { id: string }).id);
}

async function as(browser: Browser, persona: keyof typeof personas, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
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
  world.before = {
    chargeToAccountEnabled: settings.chargeToAccountEnabled,
    cardEnabled: settings.cardEnabled,
    pickupEnabled: settings.pickupEnabled,
    classroomDeliveryEnabled: settings.classroomDeliveryEnabled,
  };
  const set = await request.patch(`${manage()}/settings`, {
    headers: admin,
    data: { chargeToAccountEnabled: true, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false },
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
  const product = await poloOf(request, admin);
  world.variantId = product.variants[0].id;
  world.price = Number(product.price);

  const parent = await bearerFor(request, personas.parent.email);
  await clearCart(request, parent);
  const options = (await (await request.get(`/api/v1/store/checkout/options?schoolId=${world.schoolId}`, { headers: parent })).json()) as {
    children: { id: string; firstName: string }[];
  };
  world.students = Object.fromEntries(options.children.map((c) => [c.firstName, c.id]));

  // What earlier specs left owing on "Familia E2E", before this spec adds its own order.
  world.baseline = (await owedOf(request, admin)) ?? { total: 0, orders: 0 };
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  // A paid charge blocks its order's cancel: void what is still applied first.
  for (const id of [...world.payments]) await request.post(`/api/v1/finance/payments/${id}/void`, { headers: admin, data: { reason: 'Limpieza e2e' } });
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
  await request.patch(`${manage()}/settings`, { headers: admin, data: world.before });
  await moveStock(request, admin, world.stockBefore - (await stockOf(request, admin)));
  if (world.sofiaAdded) {
    const base = `${manage()}/managers`;
    const current = (await (await request.get(base, { headers: admin })).json()) as { userId: string; name: string }[];
    for (const m of current.filter((x) => x.name === sofia)) await request.delete(`${base}/${m.userId}`, { headers: admin });
  }
  await clearCart(request, await bearerFor(request, personas.parent.email));
  await request.dispose();
});

test.describe('Por cobrar en cuentas familiares', () => {
  test('the admin sees what Paula still owes, with a link to Finanzas, and Sofía sees no tile @FR-STO-001.9 @BR-STO-001.8', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    // One unpaid family-account order and one paid at the front desk.
    await placeFamilyOrder(request, parent, 'Ana');
    const paid = await placeFamilyOrder(request, parent, 'Beto');
    await payAtFrontDesk(request, admin, parent, paid);
    expect((await orderOf(request, parent, paid.id)).paymentStatus).toBe('PAID');

    const owed = (await owedOf(request, admin))!;
    expect(owed.orders).toBe(world.baseline.orders + 1);
    expect(owed.total).toBeCloseTo(world.baseline.total + world.price, 2);

    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/resumen`);
      const tile = page.getByTestId('tile-owed');
      await expect(tile).toContainText('Por cobrar en cuentas familiares');
      await expect(tile).toContainText(owed.total.toFixed(2));
      await expect(tile).toContainText(`${owed.orders} pedidos`);
      await expect(tile).toHaveAttribute('href', '/financial-module/accounts');
    });

    await as(browser, 'staff', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/resumen`);
      await expect(page.getByTestId('tile-sales')).toBeVisible();
      await expect(page.getByTestId('tile-owed')).toHaveCount(0);
    });
    // The API sends null to a manager.
    const staff = await bearerFor(request, personas.staff.email);
    const summary = await request.get(`${manage()}/summary`, { headers: staff });
    expect(summary.status()).toBe(200);
    expect(((await summary.json()) as { tiles: { owed: Owed } }).tiles.owed).toBeNull();
  });

  test('turning Pagos con tarjeta off with the family account off leaves Paula only Pagar al retirar @FR-STO-001.5 @BR-STO-001.14', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    expect((await request.patch(`${manage()}/settings`, { headers: admin, data: { chargeToAccountEnabled: false } })).ok()).toBeTruthy();
    await clearCart(request, parent);
    const add = await request.post('/api/v1/store/cart/items', {
      headers: parent,
      data: { variantId: world.variantId, quantity: 1, studentId: world.students['Ana'] },
    });
    expect(add.ok(), await add.text()).toBeTruthy();

    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/configuracion`);
      const card = page.getByTestId('card-enabled');
      await expect(card).toBeChecked();
      await expect(page.getByTestId('no-online-payment')).toHaveCount(0);
      await card.uncheck();
      await expect(page.getByTestId('no-online-payment')).toContainText(NO_ONLINE);
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page.getByText('Cambios guardados.')).toBeVisible();
    });
    const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
    expect(settings.cardEnabled).toBe(false);

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      await expect(page.getByTestId('method-COUNTER')).toContainText('Pagar al retirar');
      await expect(page.getByTestId('method-CARD')).toHaveCount(0);
      await expect(page.getByTestId('method-FAMILY_ACCOUNT')).toHaveCount(0);
    });

    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/configuracion`);
      const card = page.getByTestId('card-enabled');
      await expect(card).not.toBeChecked();
      await expect(page.getByTestId('no-online-payment')).toContainText(NO_ONLINE);
      await card.check();
      await expect(page.getByTestId('no-online-payment')).toHaveCount(0);
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page.getByText('Cambios guardados.')).toBeVisible();
    });

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      await expect(page.getByTestId('method-CARD')).toContainText('Tarjeta');
      await expect(page.getByTestId('method-COUNTER')).toHaveCount(0);
    });
    await clearCart(request, parent);
  });
});
