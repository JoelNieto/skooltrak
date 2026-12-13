import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S09 — charge to the family account: the switch, the method at checkout (first and chosen), one charge per
 * child's order under "Tienda y otros", the order's payment following the charge (front-desk payment and void), the
 * cancels (buyer, manager and Finanzas), the teacher who isn't offered it, and BR .5.
 * docs/product/slices/STO-001-S09-family-account.md
 *
 * Runs in its own project after `after-store-print` and `after-void`, so the receipt numbers and balances the finance
 * specs assert are already settled. Serial. `beforeAll` turns the family-account switch on (pickup only) and tops up
 * Polo E2E; `afterAll` voids what is paid, cancels what is open, and puts the switch, delivery, stock and carts back.
 * Charges of cancelled orders stay on "Familia E2E", cancelled and owing nothing.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const polo = data.store.product;
const slug = data.store.slug;
const annexName = data.store.annex.name;
const WANTED_STOCK = 6;
const FAMILY_REASON = 'Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.';
const PAID_MESSAGE = 'No se puede cancelar: el cargo ya fue pagado.';
/** Yesterday (UTC): never after the school's today, whatever the runner's time zone. */
const receivedAt = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

type Headers = Record<string, string>;
type Product = { id: string; name: string; variants: { id: string; label: string; stock: number }[] };
type Order = {
  id: string;
  numberLabel: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  studentName: string | null;
  cancelReason: string | null;
};
type Charge = { id: string; description: string; status: string; netAmount: number; cancelReason: string | null };
type Account = { id: string; school: { name: string }; charges: Charge[] };

const world: {
  schoolId: string;
  before: { chargeToAccountEnabled: boolean; cardEnabled: boolean; pickupEnabled: boolean; classroomDeliveryEnabled: boolean };
  stockBefore: number;
  variantId: string;
  students: Record<string, string>;
  placed: string[];
  payments: string[];
  ana: Order | null;
  beto: Order | null;
} = {
  schoolId: '',
  before: { chargeToAccountEnabled: false, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false },
  stockBefore: 0,
  variantId: '',
  students: {},
  placed: [],
  payments: [],
  ana: null,
  beto: null,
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

async function orderOf(request: APIRequestContext, headers: Headers, id: string): Promise<Order> {
  return (await (await request.get(`/api/v1/store/orders/${id}`, { headers })).json()) as Order;
}

async function addToCart(request: APIRequestContext, headers: Headers, child: string) {
  const add = await request.post('/api/v1/store/cart/items', {
    headers,
    data: { variantId: world.variantId, quantity: 1, studentId: world.students[child] },
  });
  expect(add.ok(), await add.text()).toBeTruthy();
}

/** Paula's family account in the main school, as she reads it. */
async function familyAccount(request: APIRequestContext, parent: Headers): Promise<Account> {
  const accounts = (await (await request.get('/api/v1/finance/me/accounts', { headers: parent })).json()) as Account[];
  return accounts.find((a) => a.school.name === main)!;
}

async function chargeOf(request: APIRequestContext, parent: Headers, order: Order): Promise<Charge> {
  const account = await familyAccount(request, parent);
  return account.charges.find((c) => c.description.startsWith(`Tienda · ${order.numberLabel} · `))!;
}

/** The front desk registers a transfer against one charge, as an admin does. */
async function payAtFrontDesk(request: APIRequestContext, admin: Headers, parent: Headers, order: Order, reference: string) {
  const account = await familyAccount(request, parent);
  const charge = await chargeOf(request, parent, order);
  const res = await request.post('/api/v1/finance/payments', {
    headers: admin,
    data: {
      accountId: account.id,
      method: 'BANK_TRANSFER',
      amount: charge.netAmount,
      receivedAt,
      reference,
      allocations: [{ chargeId: charge.id, amount: charge.netAmount }],
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const paymentId = ((await res.json()) as { id: string }).id;
  world.payments.push(paymentId);
  return paymentId;
}

async function voidPayment(request: APIRequestContext, admin: Headers, paymentId: string) {
  const res = await request.post(`/api/v1/finance/payments/${paymentId}/void`, { headers: admin, data: { reason: 'Limpieza e2e' } });
  expect(res.ok(), await res.text()).toBeTruthy();
  world.payments = world.payments.filter((id) => id !== paymentId);
}

async function managerCancel(request: APIRequestContext, admin: Headers, orderId: string, reason = 'Limpieza e2e') {
  return request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId, status: 'CANCELLED', reason } });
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

  world.stockBefore = await stockOf(request, admin);
  if (world.stockBefore < WANTED_STOCK) await moveStock(request, admin, WANTED_STOCK - world.stockBefore);
  world.variantId = (await poloOf(request, admin)).variants[0].id;

  const parent = await bearerFor(request, personas.parent.email);
  await clearCart(request, parent);
  const options = (await (await request.get(`/api/v1/store/checkout/options?schoolId=${world.schoolId}`, { headers: parent })).json()) as {
    children: { id: string; firstName: string }[];
  };
  world.students = Object.fromEntries(options.children.map((c) => [c.firstName, c.id]));
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  // A paid charge blocks its order's cancel: void what is still applied first.
  for (const id of [...world.payments]) await request.post(`/api/v1/finance/payments/${id}/void`, { headers: admin, data: { reason: 'Limpieza e2e' } });
  // Open orders go back to the store: walk them back to Nuevo and cancel (the stock and the charge go with the cancel).
  for (const id of world.placed) {
    const order = (await orderOf(request, admin, id)) as Order & { actions?: { undo: string | null } | null };
    if (!['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'].includes(order.status)) continue;
    for (let guard = 0; guard < 3; guard++) {
      const current = (await orderOf(request, admin, id)) as Order & { actions?: { undo: string | null } | null };
      if (!['PROCESSING', 'READY'].includes(current.status) || !current.actions?.undo) break;
      await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: current.actions.undo } });
    }
    await managerCancel(request, admin, id);
  }
  await request.patch(`${manage()}/settings`, { headers: admin, data: world.before });
  await moveStock(request, admin, world.stockBefore - (await stockOf(request, admin)));
  await clearCart(request, await bearerFor(request, personas.parent.email));
  await request.dispose();
});

test.describe('Charge to the family account', () => {
  test('Paula checks out for Ana and Beto: the method is offered first and chosen, and two orders are charged @FR-STO-001.21 @BR-STO-001.14', async ({ browser, request }) => {
    const parent = await bearerFor(request, personas.parent.email);
    await clearCart(request, parent);
    await addToCart(request, parent, 'Ana');
    await addToCart(request, parent, 'Beto');

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      const methods = page.locator('[data-testid^="method-"]');
      await expect(methods.first()).toHaveAttribute('data-testid', 'method-FAMILY_ACCOUNT');
      await expect(methods.first()).toContainText('Cargar a mi cuenta familiar');
      await expect(methods.first().locator('input')).toBeChecked();
      await expect(page.getByTestId('method-CARD')).toContainText('Tarjeta');
      await expect(page.getByTestId('checkout-submit')).toContainText('Confirmar pedido');
      await page.getByTestId('checkout-submit').click();

      await expect(page.getByRole('heading', { name: '¡Pedido recibido!' })).toBeVisible();
      await expect(page.getByTestId('order-row')).toHaveCount(2);
      await expect(page.getByTestId('next-steps')).toContainText(FAMILY_REASON);
      await expect(page.getByRole('link', { name: 'Ver estado de cuenta' })).toHaveAttribute('href', '/parent/finances');
    });

    const orders = (await (await request.get(`/api/v1/store/orders?schoolId=${world.schoolId}`, { headers: parent })).json()) as Order[];
    const open = orders.filter((o) => o.paymentMethod === 'FAMILY_ACCOUNT' && o.status !== 'CANCELLED');
    world.ana = open.find((o) => o.studentName === 'Ana') ?? null;
    world.beto = open.find((o) => o.studentName === 'Beto') ?? null;
    expect(world.ana && world.beto).toBeTruthy();
    world.placed.push(world.ana!.id, world.beto!.id);
    expect(world.ana!.paymentStatus).toBe('PENDING');

    await as(browser, 'parent', async (page) => {
      await page.goto('/parent/finances');
      const store = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Tienda y otros' }) });
      await expect(store.getByTestId('parent-charge').filter({ hasText: `Tienda · ${world.ana!.numberLabel} · Ana` })).toBeVisible();
      await expect(store.getByTestId('parent-charge').filter({ hasText: `Tienda · ${world.beto!.numberLabel} · Beto` })).toBeVisible();

      await page.goto(`/store/${slug}/orders`);
      for (const order of [world.ana!, world.beto!]) {
        const row = page.getByTestId('order-row').filter({ hasText: order.numberLabel });
        await expect(row).toContainText('Cargado a tu cuenta familiar');
        await expect(row.getByTestId('pay-order')).toHaveCount(0);
        await expect(row.getByRole('link', { name: 'Ver estado de cuenta' })).toBeVisible();
      }
    });
  });

  test("the front desk's payment makes Ana's order Pagado, and voiding it puts it back @BR-STO-001.15", async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const ana = world.ana!;
    const paymentId = await payAtFrontDesk(request, admin, parent, ana, 'FAM-E2E-001');
    expect((await orderOf(request, parent, ana.id)).paymentStatus).toBe('PAID');
    // Beto's order, on the same account, is untouched.
    expect((await orderOf(request, parent, world.beto!.id)).paymentStatus).toBe('PENDING');

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      const row = page.getByTestId('order-row').filter({ hasText: ana.numberLabel });
      await expect(row).toContainText('Pagado');
      await expect(row.getByRole('link', { name: 'Ver estado de cuenta' })).toHaveCount(0);
    });
    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/pedidos`);
      await page.getByTestId('order-card').filter({ hasText: ana.numberLabel }).click();
      await expect(page.getByTestId('panel-payment')).toContainText('Pagado');
    });

    await voidPayment(request, admin, paymentId);
    expect((await orderOf(request, parent, ana.id)).paymentStatus).toBe('PENDING');
    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      await expect(page.getByTestId('order-row').filter({ hasText: ana.numberLabel })).toContainText('Cargado a tu cuenta familiar');
    });
    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/pedidos`);
      await page.getByTestId('order-card').filter({ hasText: ana.numberLabel }).click();
      await expect(page.getByTestId('panel-payment')).toContainText('Cargo pendiente en cuenta familiar');
    });
  });

  test("Paula cancels Beto's Nuevo order: its charge is cancelled and the stock is back @BR-STO-001.10", async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const beto = world.beto!;
    const before = await stockOf(request, admin);
    const res = await request.post(`/api/v1/store/orders/${beto.id}/cancel`, { headers: parent });
    expect(res.ok(), await res.text()).toBeTruthy();
    expect((await orderOf(request, parent, beto.id)).status).toBe('CANCELLED');
    expect((await chargeOf(request, parent, beto)).status).toBe('CANCELLED');
    expect(await stockOf(request, admin)).toBe(before + 1);
  });

  test("a manager cannot cancel Ana's order while its charge is paid, and can once the payment is voided @BR-STO-001.10", async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const ana = world.ana!;
    const paymentId = await payAtFrontDesk(request, admin, parent, ana, 'FAM-E2E-002');

    const refused = await managerCancel(request, admin, ana.id, 'Producto agotado');
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toBe(PAID_MESSAGE);
    expect((await orderOf(request, parent, ana.id)).status).not.toBe('CANCELLED');
    // The buyer's own cancel is refused the same way.
    const buyer = await request.post(`/api/v1/store/orders/${ana.id}/cancel`, { headers: parent });
    expect(buyer.status()).toBe(409);
    expect(((await buyer.json()) as { message: string }).message).toBe(PAID_MESSAGE);

    await voidPayment(request, admin, paymentId);
    const before = await stockOf(request, admin);
    const done = await managerCancel(request, admin, ana.id, 'Producto agotado');
    expect(done.ok(), await done.text()).toBeTruthy();
    expect((await chargeOf(request, parent, ana)).status).toBe('CANCELLED');
    expect(await stockOf(request, admin)).toBe(before + 1);
  });

  test('cancelling the charge in Finanzas cancels its order, with the stock back @BR-STO-001.10', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await clearCart(request, parent);
    await addToCart(request, parent, 'Ana');
    const placed = await request.post('/api/v1/store/checkout', {
      headers: parent,
      data: { schoolId: world.schoolId, paymentMethod: 'FAMILY_ACCOUNT', deliveries: [{ studentId: world.students['Ana'], method: 'PICKUP' }] },
    });
    expect(placed.ok(), await placed.text()).toBeTruthy();
    const [order] = ((await placed.json()) as { orders: Order[] }).orders;
    world.placed.push(order.id);

    const before = await stockOf(request, admin);
    const charge = await chargeOf(request, parent, order);
    const cancel = await request.post(`/api/v1/finance/charges/${charge.id}/cancel`, { headers: admin, data: { reason: 'Pedido duplicado' } });
    expect(cancel.ok(), await cancel.text()).toBeTruthy();
    const cancelled = await orderOf(request, admin, order.id);
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancelReason).toBe('Cargo anulado en Finanzas');
    expect(await stockOf(request, admin)).toBe(before + 1);
  });

  test('a delivered order keeps its charge: Finanzas refuses to cancel it @BR-STO-001.10', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await clearCart(request, parent);
    await addToCart(request, parent, 'Beto');
    const placed = await request.post('/api/v1/store/checkout', {
      headers: parent,
      data: { schoolId: world.schoolId, paymentMethod: 'FAMILY_ACCOUNT', deliveries: [{ studentId: world.students['Beto'], method: 'PICKUP' }] },
    });
    expect(placed.ok(), await placed.text()).toBeTruthy();
    const [order] = ((await placed.json()) as { orders: Order[] }).orders;
    world.placed.push(order.id);
    // Delivering an unpaid family order is allowed, and it stays pending.
    for (const status of ['PROCESSING', 'READY', 'DELIVERED']) {
      const step = await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: order.id, status } });
      expect(step.ok(), await step.text()).toBeTruthy();
    }
    expect((await orderOf(request, parent, order.id)).paymentStatus).toBe('PENDING');

    const charge = await chargeOf(request, parent, order);
    const cancel = await request.post(`/api/v1/finance/charges/${charge.id}/cancel`, { headers: admin, data: { reason: 'Error' } });
    expect(cancel.status()).toBe(409);
    expect(((await cancel.json()) as { message: string }).message).toBe('El pedido de este cargo ya fue entregado.');
    expect((await chargeOf(request, parent, order)).status).not.toBe('CANCELLED');
  });

  test('a teacher is not offered the family account @BR-STO-001.14', async ({ request }) => {
    const teacher = await bearerFor(request, personas.teacher.email);
    const res = await request.get(`/api/v1/store/checkout/options?schoolId=${world.schoolId}`, { headers: teacher });
    expect(res.status()).toBe(200);
    const options = (await res.json()) as { methods: string[] };
    expect(options.methods).not.toContain('FAMILY_ACCOUNT');
    expect(options.methods).toContain('COUNTER');
  });

  test('a draft store with card off and the family account on is not missing a payment method @BR-STO-001.5', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as { schoolId: string; name: string; status: string }[];
    const annex = rows.find((r) => r.name === annexName)!;
    const url = `/api/v1/store/manage/schools/${annex.schoolId}`;
    try {
      if (annex.status === 'OFF') expect((await request.put(`${url}/enabled`, { headers: admin, data: { enabled: true } })).ok()).toBeTruthy();
      await request.patch(`${url}/settings`, { headers: admin, data: { cardEnabled: false, chargeToAccountEnabled: false } });
      let settings = await (await request.get(`${url}/settings`, { headers: admin })).json();
      expect(settings.status).toBe('DRAFT');
      expect(settings.missing).toContain('una forma de pago');
      await request.patch(`${url}/settings`, { headers: admin, data: { chargeToAccountEnabled: true } });
      settings = await (await request.get(`${url}/settings`, { headers: admin })).json();
      expect(settings.missing).not.toContain('una forma de pago');
    } finally {
      await request.patch(`${url}/settings`, { headers: admin, data: { cardEnabled: true, chargeToAccountEnabled: false } });
      if (annex.status === 'OFF') await request.put(`${url}/enabled`, { headers: admin, data: { enabled: false } });
    }
  });
});
