import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { childId } from '../support/store-child';

/**
 * STO-001-S16 — cart, checkout, confirmation and Mis pedidos: the buyer chooses how to pay (card, or pay at pickup),
 * leaves a note, pays an order whose card payment failed, cancels an order the store hasn't started on, and a
 * manager delivers a pay-at-pickup order. The store's managers get an in-app notice when the family cancels.
 * docs/product/slices/STO-001-S16-cart-and-orders.md
 *
 * Runs in its own project after `after-store-storefront`. Serial. The spec places its own orders through the UI and
 * cancels or delivers them. `beforeAll` gives the store a pickup place, turns card and manager notices on and makes
 * Sofía a manager; `afterAll` cancels what is still open, puts card, the pickup place, the notices, Polo E2E's stock
 * (as a change from what is read) and both carts back, and removes Sofía if it added her.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const { slug } = data.store;
const polo = data.store.product;
const PICKUP = { pickupLocation: 'Biblioteca E2E', pickupHours: '7:30 a 9:00' };
const NOTE = 'Talla para 4.º grado';
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const IN_PREPARATION = 'El pedido ya está en preparación.';
const NO_METHOD = 'No hay un método de pago disponible para ti en esta tienda.';
const FAILED = 'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.';

type Headers = Record<string, string>;
type Size = { id: string; label: string; stock: number };
type Product = { id: string; name: string; price: number | string; variants: Size[] };
type Settings = { cardEnabled: boolean; notifyManagers: boolean; pickupLocation: string | null; pickupHours: string | null };
type Order = { id: string; numberLabel: string; status: string; paymentStatus: string; paymentMethod: string; notes: string | null };

const world: {
  schoolId: string;
  before: Settings;
  stockBefore: number;
  price: number;
  sofiaAdded: boolean;
  placed: string[];
} = { schoolId: '', before: { cardEnabled: true, notifyManagers: true, pickupLocation: null, pickupHours: null }, stockBefore: 0, price: 0, sofiaAdded: false, placed: [] };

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

/** Units of Polo E2E across its sizes, read from the API. */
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

async function myOrders(request: APIRequestContext, headers: Headers): Promise<Order[]> {
  const res = await request.get(`/api/v1/store/orders?schoolId=${world.schoolId}`, { headers });
  expect(res.status()).toBe(200);
  return (await res.json()) as Order[];
}

async function orderOf(request: APIRequestContext, headers: Headers, id: string): Promise<Order> {
  return (await (await request.get(`/api/v1/store/orders/${id}`, { headers })).json()) as Order;
}

/** The order the buyer just placed, found by its number label. */
async function orderByLabel(request: APIRequestContext, headers: Headers, numberLabel: string) {
  const found = (await myOrders(request, headers)).find((o) => o.numberLabel === numberLabel);
  expect(found, `${numberLabel} in Mis pedidos`).toBeTruthy();
  return found!;
}

async function managerStatus(request: APIRequestContext, admin: Headers, orderId: string, status: string, reason?: string) {
  const res = await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId, status, reason } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function notices(request: APIRequestContext, headers: Headers, type: string) {
  const res = await request.get(`/api/v1/notifications?type=${type}`, { headers });
  return ((await res.json()) as { notifications: { title: string; message: string }[] }).notifications;
}

async function as(browser: Browser, persona: keyof typeof personas, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

/** Puts Polo E2E in the cart through the store, then opens the checkout from the cart page. */
async function toCheckout(page: Page) {
  await page.goto(`/store/${slug}`);
  await page.getByRole('link').filter({ hasText: polo.name }).click();
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByText('Añadido al carrito')).toBeVisible();
  await page.goto(`/store/${slug}/cart`);
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  // The product's name and price come from `line.variant.product`: a read of the wrong place shows no name and 0.00.
  await expect(page.getByTestId('cart-line')).toContainText(polo.name);
  expect(world.price).toBeGreaterThan(0);
  await expect(page.getByTestId('cart-total')).toContainText(world.price.toFixed(2));
  await expect(page.getByTestId('cart-total')).not.toContainText(/(^|[^\d])0\.00/);
  await page.getByTestId('cart-continue').click();
  await expect(page).toHaveURL(new RegExp(`/store/${slug}/checkout$`));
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
    cardEnabled: settings.cardEnabled,
    notifyManagers: settings.notifyManagers,
    pickupLocation: settings.pickupLocation,
    pickupHours: settings.pickupHours,
  };
  await setSettings(request, admin, { ...PICKUP, notifyManagers: true, cardEnabled: true });

  const base = `${manage()}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { name: string }[];
  if (!current.some((m) => m.name === sofia)) {
    const candidates = (await (await request.get(`${base}/candidates`, { headers: admin })).json()) as { userId: string; name: string }[];
    const added = await request.post(base, { headers: admin, data: { userId: candidates.find((c) => c.name === sofia)!.userId } });
    expect(added.ok()).toBeTruthy();
    world.sofiaAdded = true;
  }

  // The spec needs a unit or two: top up when the stock is lower, and put it back as a change in `afterAll`.
  world.stockBefore = await stockOf(request, admin);
  world.price = Number((await poloOf(request, admin)).price);
  if (world.stockBefore < 2) await moveStock(request, admin, 2 - world.stockBefore);
  await clearCart(request, await bearerFor(request, personas.parent.email));
  await clearCart(request, await bearerFor(request, personas.teacher.email));
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const parent = await bearerFor(request, personas.parent.email);
  // Orders still open go back to the store; a delivered one keeps its units and is put back below as a change.
  for (const id of world.placed) {
    const order = await orderOf(request, admin, id);
    if (['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'].includes(order.status)) {
      let status = order.status;
      for (let guard = 0; guard < 3 && (status === 'PROCESSING' || status === 'READY'); guard++) {
        const actions = (await orderOf(request, admin, id)) as Order & { actions: { undo: string | null } | null };
        if (!actions.actions?.undo) break;
        await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: actions.actions.undo } });
        status = (await orderOf(request, admin, id)).status;
      }
      await request.patch('/api/v1/store/admin/orders/status', {
        headers: admin,
        data: { orderId: id, status: 'CANCELLED', reason: 'Limpieza e2e' },
      });
    }
  }
  await setSettings(request, admin, {
    cardEnabled: world.before.cardEnabled,
    notifyManagers: world.before.notifyManagers,
    pickupLocation: world.before.pickupLocation ?? '',
    pickupHours: world.before.pickupHours ?? '',
  });
  await moveStock(request, admin, world.stockBefore - (await stockOf(request, admin)));
  if (world.sofiaAdded) {
    const base = `${manage()}/managers`;
    const current = (await (await request.get(base, { headers: admin })).json()) as { userId: string; name: string }[];
    for (const m of current.filter((x) => x.name === sofia)) await request.delete(`${base}/${m.userId}`, { headers: admin });
  }
  await clearCart(request, parent);
  await clearCart(request, await bearerFor(request, personas.teacher.email));
  await request.dispose();
});

test.describe('Card checkout and Mis pedidos', () => {
  test('the parent pays by card with a note and sees the order in En curso @FR-STO-001.18 @BR-STO-001.14', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await clearCart(request, parent);
    const stockBefore = await stockOf(request, admin);

    await as(browser, 'parent', async (page) => {
      await toCheckout(page);
      await expect(page.getByTestId('checkout-delivery-title')).toContainText('Para Ana');
      await expect(page.locator('[data-testid^="delivery-"][data-testid$="-PICKUP"]')).toContainText(
        `${PICKUP.pickupLocation} (${PICKUP.pickupHours})`,
      );
      await expect(page.getByTestId('method-CARD')).toBeVisible();
      await expect(page.getByTestId('method-COUNTER')).toHaveCount(0);
      await page.getByTestId('checkout-note').fill(NOTE);
      await page.getByTestId('checkout-submit').click();

      await expect(page.getByRole('heading', { name: '¡Pedido recibido!' })).toBeVisible();
      const label = (await page.getByTestId('order-number').textContent())!.trim();
      await expect(page.getByTestId('next-steps')).toContainText('Pagado con tarjeta.');
      await expect(page.getByTestId('next-steps')).toContainText(
        `Te avisaremos cuando esté listo para retirar en ${PICKUP.pickupLocation} (${PICKUP.pickupHours}).`,
      );
      world.placed.push((await orderByLabel(request, parent, label)).id);

      await page.getByRole('link', { name: 'Ver mis pedidos' }).click();
      const row = page.getByTestId('order-row').filter({ hasText: label });
      await expect(row).toContainText('Nuevo');
      await expect(row).toContainText('Pagado');
      await expect(row).toContainText('Retiro en la tienda');
      await expect(row.getByTestId('order-for')).toHaveText('Ana');
    });

    expect(await stockOf(request, admin)).toBe(stockBefore - 1);
    // The manager sees the note on the order.
    const order = await orderOf(request, admin, world.placed[0]);
    expect(order.notes).toBe(NOTE);
    await as(browser, 'staff', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/pedidos`);
      await page.getByTestId('column-NEW').getByTestId('order-card').filter({ hasText: order.numberLabel }).click();
      await expect(page.getByTestId('panel-notes')).toHaveText(NOTE);
      await expect(page.getByTestId('panel-method')).toContainText('Tarjeta');
    });
  });

  test('a failed card payment leaves the order unpaid until Pagar @FR-STO-001.18', async ({ browser, request }) => {
    const parent = await bearerFor(request, personas.parent.email);
    await clearCart(request, parent);

    await as(browser, 'parent', async (page) => {
      await toCheckout(page);
      await page.getByTestId('simulate-fail').check();
      await page.getByTestId('checkout-submit').click();

      await expect(page).toHaveURL(new RegExp(`/store/${slug}/orders/[^/?]+`));
      await expect(page.getByTestId('payment-failed')).toHaveText(FAILED);
      await expect(page.getByTestId('order-payment')).toContainText('Pago pendiente');
      const label = (await page.getByTestId('order-number').textContent())!.replace('Pedido', '').trim();
      world.placed.push((await orderByLabel(request, parent, label)).id);

      await page.getByTestId('pay-order').click();
      await expect(page.getByTestId('order-payment')).toContainText('Pagado');
      await expect(page.getByTestId('pay-order')).toHaveCount(0);
      await expect(page.getByTestId('payment-failed')).toHaveCount(0);
    });
  });

  test('the buyer cancels a Nuevo order: Anteriores, stock back, the manager is told @FR-STO-001.19 @BR-STO-001.10', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const staff = await bearerFor(request, personas.staff.email);
    const parent = await bearerFor(request, personas.parent.email);
    const order = await orderOf(request, admin, world.placed[0]);
    expect(['PENDING', 'CONFIRMED']).toContain(order.status);
    const stockBefore = await stockOf(request, admin);

    await as(browser, 'parent', async (page) => {
      // The way a parent gets there: Mis pedidos in the store header, not the address.
      await page.goto(`/store/${slug}`);
      await page.getByTestId('my-orders-link').click();
      await expect(page).toHaveURL(new RegExp(`/store/${slug}/orders$`));
      await page.getByTestId('order-row').filter({ hasText: order.numberLabel }).getByRole('link', { name: 'Detalle' }).click();
      await page.getByTestId('cancel-order').click();
      const dialog = page.getByRole('dialog').filter({ hasText: `¿Cancelar el pedido ${order.numberLabel}?` });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancelar pedido' }).click();
      await expect(page.getByTestId('order-status')).toContainText('Cancelado');
      await expect(page.getByTestId('cancel-order')).toHaveCount(0);

      await page.goto(`/store/${slug}/orders`);
      await expect(page.getByTestId('order-row').filter({ hasText: order.numberLabel })).toHaveCount(0);
      await page.getByTestId('tab-past').click();
      const row = page.getByTestId('order-row').filter({ hasText: order.numberLabel });
      await expect(row).toContainText('Cancelado');
      await expect(row).toContainText('Reembolsado');
    });

    expect(await stockOf(request, admin)).toBe(stockBefore + 1);
    expect((await orderOf(request, parent, order.id)).paymentStatus).toBe('REFUNDED');
    await expect
      .poll(async () => (await notices(request, staff, 'STORE_ORDER_CANCELLED_BY_BUYER')).map((n) => n.message))
      .toContain(`La familia canceló el pedido ${order.numberLabel}.`);
  });

  test('an order the store started on answers 409; another buyer gets 404 and a student 403 @BR-STO-001.10 @BR-STO-001.12', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const id = world.placed[1];

    await managerStatus(request, admin, id, 'PROCESSING');
    const started = await request.post(`/api/v1/store/orders/${id}/cancel`, { headers: parent });
    expect(started.status()).toBe(409);
    expect(await started.text()).toContain(IN_PREPARATION);

    const teacher = await bearerFor(request, personas.teacher.email);
    expect((await request.post(`/api/v1/store/orders/${id}/cancel`, { headers: teacher })).status()).toBe(404);
    const student = await bearerFor(request, personas.student.email);
    expect((await request.post(`/api/v1/store/orders/${id}/cancel`, { headers: student })).status()).toBe(403);

    // Put it back to Nuevo and let the store cancel it, so the stock returns before the next checks.
    const order = (await orderOf(request, admin, id)) as Order & { actions: { undo: string } };
    await managerStatus(request, admin, id, order.actions.undo);
    await managerStatus(request, admin, id, 'CANCELLED', 'Limpieza e2e');
    const gone = await request.post(`/api/v1/store/orders/${id}/cancel`, { headers: parent });
    expect(gone.status()).toBe(409);
    expect(await gone.text()).toContain('Cambio de estado no permitido.');
  });
});

test.describe('Pay at pickup (card off)', () => {
  test('parent and teacher are offered the methods the store allows @BR-STO-001.14', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const teacher = await bearerFor(request, personas.teacher.email);
    const options = async (headers: Headers) =>
      (await (await request.get(`/api/v1/store/checkout/options?schoolId=${world.schoolId}`, { headers })).json()).methods;
    expect(await options(parent)).toEqual(['CARD']);
    expect(await options(teacher)).toEqual(['CARD', 'COUNTER']);

    await setSettings(request, admin, { cardEnabled: false });
    expect(await options(parent)).toEqual(['COUNTER']);
    expect(await options(teacher)).toEqual(['COUNTER']);

    // Card is off: a checkout asking for it is refused and takes no stock.
    const variantId = (await poloOf(request, admin)).variants[0].id;
    const ana = await childId(request, parent, world.schoolId);
    await request.post('/api/v1/store/cart/items', { headers: parent, data: { variantId, quantity: 1, studentId: ana } });
    const stockBefore = await stockOf(request, admin);
    const refused = await request.post('/api/v1/store/checkout', {
      headers: parent,
      data: { schoolId: world.schoolId, paymentMethod: 'CARD', deliveries: [{ studentId: ana, method: 'PICKUP' }] },
    });
    expect(refused.status()).toBe(409);
    expect(await refused.text()).toContain(NO_METHOD);
    expect(await stockOf(request, admin)).toBe(stockBefore);
    await clearCart(request, parent);

    // The teacher's checkout page shows pay at pickup only.
    await request.post('/api/v1/store/cart/items', { headers: teacher, data: { variantId, quantity: 1 } });
    await as(browser, 'teacher', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      await expect(page.getByTestId('method-COUNTER')).toBeVisible();
      await expect(page.getByTestId('method-CARD')).toHaveCount(0);
      await expect(page.getByTestId('checkout-submit')).toContainText('Confirmar pedido');
    });
    await clearCart(request, teacher);
  });

  test('the parent confirms, Mis pedidos says Pagas al retirar and a manager delivers it: Pagado @BR-STO-001.14', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await setSettings(request, admin, { cardEnabled: false });
    await clearCart(request, parent);

    let label = '';
    await as(browser, 'parent', async (page) => {
      await toCheckout(page);
      await expect(page.getByTestId('method-COUNTER')).toBeVisible();
      await expect(page.getByTestId('method-CARD')).toHaveCount(0);
      await expect(page.getByTestId('simulate-fail')).toHaveCount(0);
      await page.getByTestId('checkout-submit').click();
      await expect(page.getByRole('heading', { name: '¡Pedido recibido!' })).toBeVisible();
      await expect(page.getByTestId('next-steps')).toContainText('Pagas al retirarlo.');
      label = (await page.getByTestId('order-number').textContent())!.trim();
      world.placed.push((await orderByLabel(request, parent, label)).id);

      await page.goto(`/store/${slug}/orders`);
      await expect(page.getByTestId('order-row').filter({ hasText: label })).toContainText('Pagas al retirar');
    });

    const id = world.placed[world.placed.length - 1];
    expect((await orderOf(request, admin, id)).paymentMethod).toBe('COUNTER');
    for (const status of ['PROCESSING', 'READY', 'DELIVERED']) await managerStatus(request, admin, id, status);

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      await page.getByTestId('tab-past').click();
      const row = page.getByTestId('order-row').filter({ hasText: label });
      await expect(row).toContainText('Entregado');
      await expect(row).toContainText('Pagado');
    });
  });
});

test.describe('A ready order', () => {
  test('Mis pedidos shows the pickup code with its instruction @FR-STO-001.19', async ({ browser, request }) => {
    const parent = await bearerFor(request, personas.parent.email);
    const ready = (await myOrders(request, parent)).find((o) => o.numberLabel === `T-000${data.store.readyOrder.number}`);
    test.skip(!ready || ready.status !== 'READY', 'The seed order T-0004 is no longer Listo');

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      const row = page.getByTestId('order-row').filter({ hasText: ready!.numberLabel });
      await expect(row).toContainText('Muestra este código en la tienda');
      await expect(row.getByTestId('pickup-code')).toContainText(data.store.readyOrder.pickupCode);
    });
  });
});
