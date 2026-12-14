import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { E2E_EMAIL_FILE } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S20 — after the digital sale: the board's Digital filter, cancelling a delivered ticket order before its
 * event (codes voided, seats back, the refund by method), the codes email, and the event that has passed.
 * docs/product/slices/STO-001-S20-digital-after-sale.md
 *
 * Runs in its own project after `after-store-digital`, whose leftovers it uses: Ana's card order (PAID, 2 codes) and
 * Beto's family-account order (1 code, unpaid charge). It buys the rest itself (a ticket for Beto on the family
 * account, whose charge the front desk pays; one more for Ana, left to the after-the-event case). Serial.
 * `afterAll` cancels what is still delivered, voids the front-desk payment (which takes the saldo a favor back),
 * hides "Entrada E2E" with its event next week, and restores the switches, the stock and the carts.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const slug = data.store.slug;
const NAME = 'Entrada E2E';
const PRICE = 5;
const PAST = 'El evento ya pasó.';
const DELIVERED_CHARGE = 'El pedido de este cargo ya fue entregado.';
const DAY = 86_400_000;
/** Yesterday (UTC): never after the school's today, whatever the runner's time zone. */
const receivedAt = new Date(Date.now() - DAY).toISOString().slice(0, 10);

type Headers = Record<string, string>;
type Product = { id: string; name: string; active: boolean; eventAt: string | null; variants: { id: string; label: string; stock: number }[] };
type Order = {
  id: string;
  numberLabel: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  deliveryMethod: string;
  studentName: string | null;
  cancelReason: string | null;
  actions?: { forward: string | null; undo: string | null; cancel: boolean } | null;
  items: { product?: { name: string } | null; tickets: { code: string; voidedAt?: string | null }[] }[];
};
type Charge = { id: string; description: string; status: string; netAmount: number; cancelReason: string | null };
type Account = { id: string; school: { name: string }; charges: Charge[]; dueAmount: number; creditAmount: number };

const world: {
  schoolId: string;
  before: { chargeToAccountEnabled: boolean; cardEnabled: boolean; pickupEnabled: boolean; classroomDeliveryEnabled: boolean };
  ticketBefore: { active: boolean; eventAt: string | null; stock: number };
  ticketId: string;
  ticketVariantId: string;
  students: Record<string, string>;
  placed: string[];
  payments: string[];
  ana: Order | null;
  beto: Order | null;
  paid: Order | null;
  late: Order | null;
} = {
  schoolId: '',
  before: { chargeToAccountEnabled: false, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false },
  ticketBefore: { active: false, eventAt: null, stock: 0 },
  ticketId: '',
  ticketVariantId: '',
  students: {},
  placed: [],
  payments: [],
  ana: null,
  beto: null,
  paid: null,
  late: null,
};

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const manage = () => `/api/v1/store/manage/schools/${world.schoolId}`;

async function productNamed(request: APIRequestContext, admin: Headers): Promise<Product> {
  const res = await request.get(`/api/v1/store/admin/products?schoolId=${world.schoolId}`, { headers: admin });
  expect(res.status()).toBe(200);
  const product = ((await res.json()) as Product[]).find((p) => p.name === NAME);
  expect(product, `"${NAME}" is created by store-digital.after.spec.ts, which runs first`).toBeTruthy();
  return product!;
}

const stockOf = async (request: APIRequestContext, admin: Headers) =>
  (await productNamed(request, admin)).variants.reduce((sum, v) => sum + v.stock, 0);

/** Changes the stock of the ticket's size by `delta` (the API takes changes, not totals). */
async function moveStock(request: APIRequestContext, admin: Headers, delta: number) {
  if (delta === 0) return;
  const p = await productNamed(request, admin);
  const res = await request.patch('/api/v1/store/admin/products', {
    headers: admin,
    data: { id: p.id, variants: p.variants.map((v, i) => ({ id: v.id, label: v.label, sortOrder: i, stockDelta: i === 0 ? delta : 0 })) },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function setEvent(request: APIRequestContext, admin: Headers, eventAt: string) {
  const res = await request.patch('/api/v1/store/admin/products', { headers: admin, data: { id: world.ticketId, eventAt } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function setSettings(request: APIRequestContext, admin: Headers, patch: Record<string, boolean>) {
  const res = await request.patch(`${manage()}/settings`, { headers: admin, data: patch });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function clearCart(request: APIRequestContext, headers: Headers) {
  await request.post('/api/v1/store/cart/clear', { headers, data: { schoolId: world.schoolId } });
}

async function orderOf(request: APIRequestContext, headers: Headers, id: string): Promise<Order> {
  return (await (await request.get(`/api/v1/store/orders/${id}`, { headers })).json()) as Order;
}

const codesOf = (o: Order) => o.items.flatMap((i) => i.tickets.map((t) => t.code));

/** Paula checks out `quantity` tickets for a child with the method, and pays the card ones. */
async function buyTickets(request: APIRequestContext, parent: Headers, child: string, method: 'CARD' | 'FAMILY_ACCOUNT', quantity = 1): Promise<Order> {
  await clearCart(request, parent);
  const add = await request.post('/api/v1/store/cart/items', {
    headers: parent,
    data: { variantId: world.ticketVariantId, quantity, studentId: world.students[child] },
  });
  expect(add.ok(), await add.text()).toBeTruthy();
  const placed = await request.post('/api/v1/store/checkout', { headers: parent, data: { schoolId: world.schoolId, paymentMethod: method } });
  expect(placed.ok(), await placed.text()).toBeTruthy();
  let [order] = ((await placed.json()) as { orders: Order[] }).orders;
  world.placed.push(order.id);
  if (method === 'CARD') {
    const paid = await request.post('/api/v1/store/payments/process', { headers: parent, data: { orderIds: [order.id] } });
    expect(paid.ok(), await paid.text()).toBeTruthy();
    order = await orderOf(request, parent, order.id);
  }
  expect(order).toMatchObject({ deliveryMethod: 'DIGITAL' });
  return orderOf(request, parent, order.id);
}

/** A ticket order S10 left behind and nothing has cancelled yet, or a fresh one when there is none. */
async function leftover(request: APIRequestContext, parent: Headers, child: string, method: 'CARD' | 'FAMILY_ACCOUNT', quantity: number): Promise<Order> {
  const orders = (await (await request.get(`/api/v1/store/orders?schoolId=${world.schoolId}`, { headers: parent })).json()) as Order[];
  const found = orders.find(
    (o) =>
      o.deliveryMethod === 'DIGITAL' &&
      o.status === 'DELIVERED' &&
      o.studentName === child &&
      o.paymentMethod === method &&
      !world.placed.includes(o.id) &&
      codesOf(o).length === quantity,
  );
  if (found) {
    world.placed.push(found.id);
    return found;
  }
  return buyTickets(request, parent, child, method, quantity);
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

/** The front desk registers a transfer for the whole charge, as an admin does. */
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
  world.payments.push(((await res.json()) as { id: string }).id);
}

const managerCancel = (request: APIRequestContext, admin: Headers, orderId: string, reason: string) =>
  request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId, status: 'CANCELLED', reason } });

async function notices(request: APIRequestContext, headers: Headers, type: string) {
  const res = await request.get(`/api/v1/notifications?type=${type}`, { headers });
  return ((await res.json()) as { notifications: { title: string; message: string }[] }).notifications;
}

function emailsTo(address: string): { subject: string; html: string }[] {
  if (!existsSync(E2E_EMAIL_FILE)) return [];
  return readFileSync(E2E_EMAIL_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((m) => m.to === address);
}

async function as(browser: Browser, persona: keyof typeof personas, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const column = (page: Page, stage: string) => page.getByTestId(`column-${stage}`);
const cardOf = (page: Page, stage: string, numberLabel: string) => column(page, stage).getByTestId('order-card').filter({ hasText: numberLabel });

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as { schoolId: string; name: string; status: string }[];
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
  await setSettings(request, admin, { chargeToAccountEnabled: true, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false });

  // The ticket is shown again for the run, with the event next week and seats for the orders this spec places.
  const ticket = await productNamed(request, admin);
  world.ticketId = ticket.id;
  world.ticketVariantId = ticket.variants[0].id;
  const stock = ticket.variants.reduce((sum, v) => sum + v.stock, 0);
  world.ticketBefore = { active: ticket.active, eventAt: ticket.eventAt, stock };
  const reopened = await request.patch('/api/v1/store/admin/products', {
    headers: admin,
    data: { id: ticket.id, active: true, eventAt: new Date(Date.now() + 7 * DAY).toISOString() },
  });
  expect(reopened.ok(), await reopened.text()).toBeTruthy();
  if (stock < 6) await moveStock(request, admin, 6 - stock);

  const parent = await bearerFor(request, personas.parent.email);
  await clearCart(request, parent);
  const options = (await (await request.get(`/api/v1/store/checkout/options?schoolId=${world.schoolId}`, { headers: parent })).json()) as {
    children: { id: string; firstName: string }[];
  };
  world.students = Object.fromEntries(options.children.map((c) => [c.firstName, c.id]));

  // The orders S10 left behind (or fresh ones when a rerun has already cancelled them).
  world.ana = await leftover(request, parent, 'Ana', 'CARD', 2);
  world.beto = await leftover(request, parent, 'Beto', 'FAMILY_ACCOUNT', 1);
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  // Cancel what is still delivered (the event is in the future again), then void the front-desk payment, which takes
  // back any saldo a favor the cancels created.
  await setEvent(request, admin, new Date(Date.now() + 7 * DAY).toISOString());
  for (const id of world.placed) {
    const order = await orderOf(request, admin, id);
    if (order.status === 'CANCELLED') continue;
    await managerCancel(request, admin, id, 'Limpieza e2e');
  }
  for (const id of [...world.payments]) await request.post(`/api/v1/finance/payments/${id}/void`, { headers: admin, data: { reason: 'Limpieza e2e' } });
  if (world.ticketId) {
    await request.patch('/api/v1/store/admin/products', {
      headers: admin,
      data: { id: world.ticketId, active: false, eventAt: new Date(Date.now() + 7 * DAY).toISOString() },
    });
    await moveStock(request, admin, world.ticketBefore.stock - (await stockOf(request, admin)));
  }
  await setSettings(request, admin, world.before);
  await clearCart(request, await bearerFor(request, personas.parent.email));
  await request.dispose();
});

test.describe('The board', () => {
  test('the Digital filter lists the ticket orders under "Entradas vigentes" and no uniform order @FR-STO-001.10', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const ana = world.ana!;
    const beto = world.beto!;

    const board = async (stage: string, delivery: string) => {
      const res = await request.get(`/api/v1/store/admin/orders?schoolId=${world.schoolId}&stage=${stage}&delivery=${delivery}`, { headers: admin });
      expect(res.status()).toBe(200);
      return ((await res.json()) as { items: { numberLabel: string; deliveryMethod: string }[] }).items;
    };
    const vigentes = await board('DELIVERED_TODAY', 'DIGITAL');
    expect(vigentes.map((o) => o.numberLabel)).toEqual(expect.arrayContaining([ana.numberLabel, beto.numberLabel]));
    expect(vigentes.every((o) => o.deliveryMethod === 'DIGITAL')).toBe(true);
    const wrong = await request.get(`/api/v1/store/admin/orders?schoolId=${world.schoolId}&stage=NEW&delivery=DRONE`, { headers: admin });
    expect(wrong.status()).toBe(400);
    expect(await wrong.text()).toContain('Entrega no válida.');

    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/pedidos`);
      await expect(column(page, 'DELIVERED_TODAY')).toContainText('Entregados hoy');
      await page.getByRole('button', { name: /^Filtros/ }).click();
      await page.getByTestId('filter-delivery').selectOption('DIGITAL');
      await page.getByRole('button', { name: 'Listo', exact: true }).click();
      await expect(page).toHaveURL(/entrega=DIGITAL/);
      await expect(column(page, 'DELIVERED_TODAY')).toContainText('Entradas vigentes');
      await expect(cardOf(page, 'DELIVERED_TODAY', ana.numberLabel)).toBeVisible();
      await expect(cardOf(page, 'DELIVERED_TODAY', beto.numberLabel)).toBeVisible();
      const tags = await column(page, 'DELIVERED_TODAY').getByTestId('card-delivery').allTextContents();
      expect(tags.length).toBeGreaterThanOrEqual(2);
      expect(tags.every((t) => t.trim() === 'Digital')).toBe(true);
    });
  });
});

test.describe('Codes by email', () => {
  test('buying a ticket on the family account emails the code: "Tus entradas de Entrada E2E" @FR-STO-001.22', async ({ request }) => {
    const parent = await bearerFor(request, personas.parent.email);
    const order = await buyTickets(request, parent, 'Beto', 'FAMILY_ACCOUNT');
    world.paid = order;
    expect(order).toMatchObject({ status: 'DELIVERED', paymentMethod: 'FAMILY_ACCOUNT' });
    const [code] = codesOf(order);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    await expect
      .poll(() => emailsTo(personas.parent.email).some((m) => m.subject === `Tus entradas de ${NAME}` && m.html.includes(code)))
      .toBe(true);
  });
});

test.describe('Cancelling a ticket order before the event', () => {
  test('Ana\'s card order: Cancelado and Reembolsado, codes Anulada, the seats back, Paula told in-app and by email @BR-STO-001.10 @BR-STO-001.17', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const ana = world.ana!;
    const codes = codesOf(ana);
    expect(codes).toHaveLength(2);
    const seatsBefore = await stockOf(request, admin);
    const voidedBefore = (await notices(request, parent, 'STORE_TICKETS_VOIDED')).length;
    const subject = `Entradas anuladas · Pedido ${ana.numberLabel}`;

    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/pedidos?entrega=DIGITAL`);
      await cardOf(page, 'DELIVERED_TODAY', ana.numberLabel).click();
      await expect(page.getByTestId('order-panel')).toBeVisible();
      await page.getByTestId('action-cancel').click();
      const dialog = page.getByRole('dialog').filter({ hasText: `¿Cancelar el pedido ${ana.numberLabel}?` });
      await expect(dialog.getByTestId('cancel-effect')).toContainText('Los códigos dejan de valer, las entradas vuelven a la venta y avisamos a');
      await expect(dialog.getByTestId('cancel-refund')).toContainText('a la tarjeta.');
      await dialog.getByTestId('cancel-reason').fill('La familia no asistirá');
      await dialog.getByTestId('cancel-confirm').click();
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId('panel-status')).toContainText('Cancelado');
      await expect(page.getByTestId('ticket-voided')).toHaveCount(2);
      await expect(page.getByTestId('action-cancel')).toHaveCount(0);
    });

    const cancelled = await orderOf(request, parent, ana.id);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', cancelReason: 'La familia no asistirá' });
    // The codes stay on the order, all voided; none is deleted.
    expect(codesOf(cancelled).sort()).toEqual([...codes].sort());
    expect(cancelled.items.every((i) => i.tickets.every((t) => !!t.voidedAt))).toBe(true);
    expect(await stockOf(request, admin)).toBe(seatsBefore + 2);

    await expect.poll(async () => (await notices(request, parent, 'STORE_TICKETS_VOIDED')).length).toBe(voidedBefore + 1);
    const notice = (await notices(request, parent, 'STORE_TICKETS_VOIDED')).find((n) => n.title === subject)!;
    expect(notice.message).toContain('Estos códigos ya no son válidos.');
    expect(notice.message).toContain('a la tarjeta.');
    expect(notice.message).not.toContain('inventario');
    await expect.poll(() => emailsTo(personas.parent.email).some((m) => m.subject === subject)).toBe(true);
    // It replaces the generic cancel notice, whose text says the stock went back to the store.
    expect((await notices(request, parent, 'STORE_ORDER_CANCELLED')).some((n) => n.title === `Pedido ${ana.numberLabel} cancelado`)).toBe(false);

    // Paula sees the codes struck as Anulada, with the order under Anteriores.
    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      await page.getByTestId('tab-past').click();
      const row = page.getByTestId('order-row').filter({ hasText: ana.numberLabel });
      await expect(row).toContainText('Cancelado');
      await expect(row.getByTestId('ticket-voided')).toHaveCount(2);
    });

    // Cancelling it again is refused.
    expect((await managerCancel(request, admin, ana.id, 'Otra vez')).status()).toBe(409);
  });

  test('Beto\'s unpaid family-account order: the charge is cancelled and the balance no longer includes it @BR-STO-001.10', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const beto = world.beto!;
    const charge = await chargeOf(request, parent, beto);
    expect(charge.status).not.toBe('CANCELLED');
    const due = (await familyAccount(request, parent)).dueAmount;

    // Finanzas' own cancel still refuses a delivered order's charge.
    const refused = await request.post(`/api/v1/finance/charges/${charge.id}/cancel`, { headers: admin, data: { reason: 'Error' } });
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toBe(DELIVERED_CHARGE);

    const cancel = await managerCancel(request, admin, beto.id, 'Cambio de planes');
    expect(cancel.ok(), await cancel.text()).toBeTruthy();
    const cancelled = await orderOf(request, parent, beto.id);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelReason: 'Cambio de planes' });
    expect(cancelled.items.every((i) => i.tickets.every((t) => !!t.voidedAt))).toBe(true);
    const after = await chargeOf(request, parent, beto);
    expect(after.status).toBe('CANCELLED');
    expect((await familyAccount(request, parent)).dueAmount).toBeCloseTo(due - charge.netAmount, 2);
    const subject = `Entradas anuladas · Pedido ${beto.numberLabel}`;
    await expect.poll(async () => (await notices(request, parent, 'STORE_TICKETS_VOIDED')).find((n) => n.title === subject)?.message ?? '').toContain(
      'Quitamos el cargo de la cuenta familiar.',
    );
    await expect.poll(() => emailsTo(personas.parent.email).some((m) => m.subject === subject)).toBe(true);
  });

  test('a family-account order whose charge was paid at the front desk: the charge is cancelled and its amount is saldo a favor @BR-STO-001.10', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const order = world.paid!;
    const charge = await chargeOf(request, parent, order);
    await payAtFrontDesk(request, admin, parent, order, `E2E-S20-${Date.now()}`);
    expect(await orderOf(request, parent, order.id)).toMatchObject({ paymentStatus: 'PAID' });
    const before = await familyAccount(request, parent);

    // The Finanzas cancel is refused while a payment is on the charge.
    const refused = await request.post(`/api/v1/finance/charges/${charge.id}/cancel`, { headers: admin, data: { reason: 'Error' } });
    expect(refused.status()).toBe(409);

    const cancel = await managerCancel(request, admin, order.id, 'Cambio de planes');
    expect(cancel.ok(), await cancel.text()).toBeTruthy();
    const cancelled = await orderOf(request, parent, order.id);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
    expect((await chargeOf(request, parent, order)).status).toBe('CANCELLED');
    const after = await familyAccount(request, parent);
    expect(after.creditAmount).toBeCloseTo(before.creditAmount + charge.netAmount, 2);
    expect(after.dueAmount).toBeCloseTo(before.dueAmount, 2);

    const subject = `Entradas anuladas · Pedido ${order.numberLabel}`;
    await expect.poll(async () => (await notices(request, parent, 'STORE_TICKETS_VOIDED')).find((n) => n.title === subject)?.message ?? '').toContain(
      'quedan como saldo a favor en la cuenta familiar.',
    );
  });
});

test.describe('After the event', () => {
  test('a ticket order has no "Cancelar pedido" and the API says "El evento ya pasó." @BR-STO-001.17', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const order = await buyTickets(request, parent, 'Ana', 'FAMILY_ACCOUNT');
    world.late = order;
    expect((await orderOf(request, admin, order.id)).actions).toEqual({ forward: null, undo: null, cancel: true });

    await setEvent(request, admin, new Date(Date.now() - DAY).toISOString());
    expect((await orderOf(request, admin, order.id)).actions).toEqual({ forward: null, undo: null, cancel: false });
    const refused = await managerCancel(request, admin, order.id, 'Demasiado tarde');
    expect(refused.status()).toBe(409);
    expect(await refused.text()).toContain(PAST);
    expect(await orderOf(request, parent, order.id)).toMatchObject({ status: 'DELIVERED' });
    // Neither the buyer nor a teacher can cancel it as a manager.
    for (const persona of ['parent', 'teacher'] as const) {
      const headers = await bearerFor(request, personas[persona].email);
      expect((await managerCancel(request, headers, order.id, 'Prueba e2e')).status()).toBe(403);
    }

    await as(browser, 'admin', async (page) => {
      await page.goto(`/store/manage/${world.schoolId}/pedidos`);
      await page.getByTestId('orders-search').fill(order.numberLabel);
      await cardOf(page, 'DELIVERED_TODAY', order.numberLabel).click();
      await expect(page.getByTestId('order-panel')).toBeVisible();
      await expect(page.getByTestId('panel-status')).toContainText('Entregado');
      await expect(page.getByTestId('action-cancel')).toHaveCount(0);
    });

    // Back to next week: the cleanup cancels it.
    await setEvent(request, admin, new Date(Date.now() + 7 * DAY).toISOString());
    const cancel = await managerCancel(request, admin, order.id, 'Limpieza e2e');
    expect(cancel.ok(), await cancel.text()).toBeTruthy();
  });
});
