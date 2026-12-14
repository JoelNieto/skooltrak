import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S10 — digital products: the editor's digital switch and event date, tickets with one code per unit, the
 * physical / digital split at checkout, the payment methods, and the event that has passed.
 * docs/product/slices/STO-001-S10-digital-products.md
 *
 * Runs in its own project after `after-store-owed`. It creates "Entrada E2E" through the admin API (so the seed
 * doesn't change), buys with Paula for Ana (card) and Beto (family account), and in `afterAll` cancels what can be
 * cancelled, hides the product and restores the switches, the Polo's stock and the carts. A delivered ticket order
 * can't be cancelled until S20, so those orders (and the family-account charge) stay. Serial.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const polo = data.store.product;
const slug = data.store.slug;
const NAME = 'Entrada E2E';
const NO_DATE = 'Indica la fecha del evento.';
const NO_METHOD = 'Las entradas digitales se pagan con tarjeta o cuenta familiar.';
const PAST = 'El evento ya pasó.';
const LOCKED = 'No se puede cambiar el tipo: el producto ya tiene pedidos.';
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;
const DAY = 86_400_000;

type Headers = Record<string, string>;
type Product = { id: string; name: string; price: number; fulfillment: string; eventAt: string | null; variants: { id: string; label: string; stock: number }[] };
type Order = {
  id: string;
  numberLabel: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  deliveryMethod: string;
  pickupCode: string | null;
  studentName: string | null;
  items: { quantity: number; tickets: { code: string }[] }[];
};

const world: {
  schoolId: string;
  before: { chargeToAccountEnabled: boolean; cardEnabled: boolean; pickupEnabled: boolean; classroomDeliveryEnabled: boolean };
  poloStockBefore: number;
  poloVariantId: string;
  ticketId: string;
  ticketVariantId: string;
  students: Record<string, string>;
  placed: string[];
} = {
  schoolId: '',
  before: { chargeToAccountEnabled: false, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false },
  poloStockBefore: 0,
  poloVariantId: '',
  ticketId: '',
  ticketVariantId: '',
  students: {},
  placed: [],
};

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const manage = () => `/api/v1/store/manage/schools/${world.schoolId}`;

async function productNamed(request: APIRequestContext, admin: Headers, name: string): Promise<Product | undefined> {
  const res = await request.get(`/api/v1/store/admin/products?schoolId=${world.schoolId}`, { headers: admin });
  expect(res.status()).toBe(200);
  return ((await res.json()) as Product[]).find((p) => p.name === name);
}

const stockOf = async (request: APIRequestContext, admin: Headers, name: string) =>
  ((await productNamed(request, admin, name))?.variants ?? []).reduce((sum, v) => sum + v.stock, 0);

/** Changes the stock of the product's first size by `delta` (the API takes changes, not totals). */
async function moveStock(request: APIRequestContext, admin: Headers, name: string, delta: number) {
  if (delta === 0) return;
  const p = (await productNamed(request, admin, name))!;
  const res = await request.patch('/api/v1/store/admin/products', {
    headers: admin,
    data: { id: p.id, variants: p.variants.map((v, i) => ({ id: v.id, label: v.label, sortOrder: i, stockDelta: i === 0 ? delta : 0 })) },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function clearCart(request: APIRequestContext, headers: Headers) {
  await request.post('/api/v1/store/cart/clear', { headers, data: { schoolId: world.schoolId } });
}

async function addToCart(request: APIRequestContext, headers: Headers, variantId: string, quantity: number, child: string) {
  const res = await request.post('/api/v1/store/cart/items', { headers, data: { variantId, quantity, studentId: world.students[child] } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function orderOf(request: APIRequestContext, headers: Headers, id: string): Promise<Order> {
  return (await (await request.get(`/api/v1/store/orders/${id}`, { headers })).json()) as Order;
}

async function notices(request: APIRequestContext, headers: Headers, type: string) {
  const res = await request.get(`/api/v1/notifications?type=${type}`, { headers });
  return ((await res.json()) as { notifications: { title: string; message: string }[] }).notifications;
}

async function setSettings(request: APIRequestContext, admin: Headers, patch: Record<string, boolean>) {
  const res = await request.patch(`${manage()}/settings`, { headers: admin, data: patch });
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
  if ((row as { status: string }).status === 'PAUSED') await request.post(`${manage()}/status`, { headers: admin, data: { status: 'OPEN' } });
  const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
  world.before = {
    chargeToAccountEnabled: settings.chargeToAccountEnabled,
    cardEnabled: settings.cardEnabled,
    pickupEnabled: settings.pickupEnabled,
    classroomDeliveryEnabled: settings.classroomDeliveryEnabled,
  };
  await setSettings(request, admin, { chargeToAccountEnabled: true, cardEnabled: true, pickupEnabled: true, classroomDeliveryEnabled: false });

  // The Polo needs a few units for the physical half of the cart.
  world.poloStockBefore = await stockOf(request, admin, polo.name);
  if (world.poloStockBefore < 4) await moveStock(request, admin, polo.name, 4 - world.poloStockBefore);
  world.poloVariantId = (await productNamed(request, admin, polo.name))!.variants[0].id;

  // "Entrada E2E": a digital product for an event next week, with 10 tickets. A previous run's copy is reused.
  let ticket = await productNamed(request, admin, NAME);
  if (!ticket) {
    const created = await request.post('/api/v1/store/admin/products', {
      headers: admin,
      data: {
        schoolId: world.schoolId,
        name: NAME,
        price: 5,
        active: true,
        fulfillment: 'DIGITAL',
        eventAt: new Date(Date.now() + 7 * DAY).toISOString(),
        variants: [{ label: 'Única', stock: 10 }],
      },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    ticket = (await productNamed(request, admin, NAME))!;
  }
  world.ticketId = ticket.id;
  world.ticketVariantId = ticket.variants[0].id;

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
  // Whatever is still open is cancelled; a delivered ticket order has no cancel until S20 and stays.
  for (const id of world.placed) {
    const order = await orderOf(request, admin, id);
    if (!['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'].includes(order.status)) continue;
    await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: id, status: 'CANCELLED', reason: 'Limpieza e2e' } });
  }
  // Event back in the future and the product hidden, so it never shows in a catalog again.
  if (world.ticketId) {
    await request.patch('/api/v1/store/admin/products', {
      headers: admin,
      data: { id: world.ticketId, active: false, eventAt: new Date(Date.now() + 7 * DAY).toISOString() },
    });
  }
  await setSettings(request, admin, world.before);
  await moveStock(request, admin, polo.name, world.poloStockBefore - (await stockOf(request, admin, polo.name)));
  await clearCart(request, await bearerFor(request, personas.parent.email));
  await request.dispose();
});

test.describe('The product', () => {
  test('the admin sees "Entrada E2E" as a digital product with only the size Única; a date is required @FR-STO-001.13 @BR-STO-001.17', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const ticket = (await productNamed(request, admin, NAME))!;
    expect(ticket.fulfillment).toBe('DIGITAL');
    expect(ticket.eventAt).not.toBeNull();
    expect(ticket.variants.map((v) => v.label)).toEqual(['Única']);

    // The API refuses a digital product with no date, and one with other sizes.
    const noDate = await request.post('/api/v1/store/admin/products', {
      headers: admin,
      data: { schoolId: world.schoolId, name: 'Entrada sin fecha E2E', price: 5, fulfillment: 'DIGITAL', variants: [{ label: 'Única', stock: 1 }] },
    });
    expect(noDate.status()).toBe(400);
    expect(await noDate.text()).toContain(NO_DATE);
    const sized = await request.post('/api/v1/store/admin/products', {
      headers: admin,
      data: {
        schoolId: world.schoolId,
        name: 'Entrada con tallas E2E',
        price: 5,
        fulfillment: 'DIGITAL',
        eventAt: new Date(Date.now() + DAY).toISOString(),
        variants: [{ label: 'M', stock: 1 }],
      },
    });
    expect(sized.status()).toBe(400);
    expect(await sized.text()).toContain('Un producto digital solo tiene la talla Única.');
    expect(await productNamed(request, admin, 'Entrada sin fecha E2E')).toBeUndefined();

    await as(browser, 'admin', async (page) => {
      // The table tags it.
      await page.goto(`/store/manage/${world.schoolId}/productos`);
      const row = page.getByTestId('product-row').filter({ hasText: NAME });
      await expect(row.getByTestId('product-digital-tag')).toContainText('Entrada digital');

      // The editor: the switch asks for the date and leaves Única as Entradas disponibles.
      await page.goto(`/store/manage/${world.schoolId}/productos/${ticket.id}`);
      await expect(page.getByTestId('product-digital')).toBeChecked();
      await expect(page.getByTestId('product-event-input')).not.toHaveValue('');
      await expect(page.getByTestId('size-label-digital')).toContainText('Entradas disponibles');
      await expect(page.getByTestId('preset-uniforme')).toHaveCount(0);

      // A new product: turning the switch on and saving without a date says so.
      await page.goto(`/store/manage/${world.schoolId}/productos/nuevo`);
      await page.getByTestId('product-name-input').fill('Entrada borrador E2E');
      await page.getByTestId('product-price-input').fill('5');
      await page.getByTestId('product-digital').check();
      await page.getByTestId('save-product').click();
      await expect(page.getByText(NO_DATE)).toBeVisible();
    });
    expect(await productNamed(request, admin, 'Entrada borrador E2E')).toBeUndefined();
  });
});

test.describe('Buying tickets', () => {
  test('Paula buys 2 tickets and a polo for Ana by card: two orders, the tickets with 2 codes, delivered and paid @FR-STO-001.22 @BR-STO-001.16', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    const ticketsBefore = await stockOf(request, admin, NAME);
    const noticesBefore = (await notices(request, parent, 'STORE_TICKETS_READY')).length;
    await clearCart(request, parent);
    await addToCart(request, parent, world.ticketVariantId, 2, 'Ana');
    await addToCart(request, parent, world.poloVariantId, 1, 'Ana');

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      // One delivery choice, for the polo; the tickets have a note instead.
      await expect(page.getByTestId('checkout-delivery')).toHaveCount(1);
      await expect(page.getByTestId('checkout-digital')).toContainText('Entrega digital: verás los códigos al confirmar.');
      await expect(page.getByTestId('method-COUNTER')).toHaveCount(0);
      await page.getByTestId('method-CARD').locator('input').check();
      await page.getByTestId('checkout-submit').click();

      await expect(page.getByRole('heading', { name: '¡Pedido recibido!' })).toBeVisible();
      const rows = page.getByTestId('order-row');
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText('Para Ana');
      await expect(rows.first()).toContainText('Retiro en la tienda');
      await expect(rows.last()).toContainText('Digital · ');
      const codes = rows.last().getByTestId('ticket-code-value');
      await expect(codes).toHaveCount(2);
      for (const code of await codes.allTextContents()) expect(code).toMatch(CODE);
      await expect(rows.last().getByTestId('ticket-code').first()).toContainText(`${NAME} — `);
    });

    const orders = (await (await request.get(`/api/v1/store/orders?schoolId=${world.schoolId}`, { headers: parent })).json()) as Order[];
    const digital = orders.find((o) => o.deliveryMethod === 'DIGITAL' && o.studentName === 'Ana' && !world.placed.includes(o.id))!;
    const physical = orders.find((o) => o.deliveryMethod === 'PICKUP' && o.studentName === 'Ana' && !world.placed.includes(o.id))!;
    world.placed.push(digital.id, physical.id);
    expect(digital).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID', pickupCode: null });
    const issued = digital.items.flatMap((i) => i.tickets.map((t) => t.code));
    expect(issued).toHaveLength(2);
    expect(new Set(issued).size).toBe(2);
    expect(physical).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(physical.items.every((i) => i.tickets.length === 0)).toBe(true);
    expect(await stockOf(request, admin, NAME)).toBe(ticketsBefore - 2);

    // She is told, in-app, that the tickets are ready.
    await expect
      .poll(async () => (await notices(request, parent, 'STORE_TICKETS_READY')).length)
      .toBe(noticesBefore + 1);
    const notice = (await notices(request, parent, 'STORE_TICKETS_READY'))[0];
    expect(notice.message).toBe(`Tus entradas de ${NAME} están listas.`);

    // Mis pedidos keeps the tickets En curso (the event is next week), with their codes.
    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/orders`);
      const row = page.getByTestId('order-row').filter({ hasText: digital.numberLabel });
      await expect(row).toContainText('Digital · ');
      await expect(row).toContainText('Entregado');
      await expect(row.getByTestId('ticket-code-value')).toHaveCount(2);
      await expect(row.getByTestId('pickup-code')).toHaveCount(0);
      await row.getByRole('link', { name: 'Detalle' }).click();
      await expect(page.getByTestId('ticket-code-value')).toHaveCount(2);
      await expect(page.getByTestId('cancel-order')).toHaveCount(0);
    });

    // The managers read the same codes, no pickup code, and no step to take on the order (no undo, no cancel).
    const asAdmin = (await orderOf(request, admin, digital.id)) as Order & { actions: { forward: string | null; undo: string | null; cancel: boolean } };
    expect(asAdmin.items.flatMap((i) => i.tickets.map((t) => t.code)).sort()).toEqual([...issued].sort());
    expect(asAdmin.pickupCode).toBeNull();
    expect(asAdmin.actions).toEqual({ forward: null, undo: null, cancel: false });
    const cancel = await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: digital.id, status: 'CANCELLED', reason: 'Prueba e2e' } });
    expect(cancel.status()).toBe(409);
  });

  test('with the family account on and card off, Beto\'s ticket is delivered at once and charged to the account @FR-STO-001.22', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await setSettings(request, admin, { cardEnabled: false, chargeToAccountEnabled: true });
    await clearCart(request, parent);
    await addToCart(request, parent, world.ticketVariantId, 1, 'Beto');
    const options = (await (await request.get(`/api/v1/store/checkout/options?schoolId=${world.schoolId}`, { headers: parent })).json()) as {
      methods: string[];
      hasDigital: boolean;
    };
    expect(options).toMatchObject({ methods: ['FAMILY_ACCOUNT'], hasDigital: true });

    const placed = await request.post('/api/v1/store/checkout', {
      headers: parent,
      data: { schoolId: world.schoolId, paymentMethod: 'FAMILY_ACCOUNT' },
    });
    expect(placed.ok(), await placed.text()).toBeTruthy();
    const [order] = ((await placed.json()) as { orders: Order[] }).orders;
    world.placed.push(order.id);
    expect(order).toMatchObject({ deliveryMethod: 'DIGITAL', status: 'DELIVERED', studentName: 'Beto', pickupCode: null });
    expect(order.items.flatMap((i) => i.tickets)).toHaveLength(1);
    expect(order.items[0].tickets[0].code).toMatch(CODE);

    const accounts = (await (await request.get('/api/v1/finance/me/accounts', { headers: parent })).json()) as {
      school: { name: string };
      charges: { description: string }[];
    }[];
    const account = accounts.find((a) => a.school.name === main)!;
    expect(account.charges.some((c) => c.description.startsWith(`Tienda · ${order.numberLabel} · `))).toBe(true);
  });

  test('with card and the family account off, a cart with tickets says they are paid by card or family account @BR-STO-001.14', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await setSettings(request, admin, { cardEnabled: false, chargeToAccountEnabled: false });
    await clearCart(request, parent);
    await addToCart(request, parent, world.ticketVariantId, 1, 'Ana');
    const stockBefore = await stockOf(request, admin, NAME);

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}/checkout`);
      await expect(page.getByTestId('checkout-no-methods')).toContainText(NO_METHOD);
      await expect(page.getByTestId('checkout-submit')).toBeDisabled();
    });
    const refused = await request.post('/api/v1/store/checkout', { headers: parent, data: { schoolId: world.schoolId, paymentMethod: 'COUNTER' } });
    expect(refused.status()).toBe(409);
    expect(await refused.text()).toContain(NO_METHOD);
    expect(await stockOf(request, admin, NAME)).toBe(stockBefore);

    await setSettings(request, admin, { cardEnabled: true, chargeToAccountEnabled: true });
    await clearCart(request, parent);
  });
});

test.describe('The event', () => {
  test('once the event has passed the product shows "Evento finalizado" and adding it says "El evento ya pasó." @BR-STO-001.17', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const parent = await bearerFor(request, personas.parent.email);
    await clearCart(request, parent);
    const moved = await request.patch('/api/v1/store/admin/products', {
      headers: admin,
      data: { id: world.ticketId, eventAt: new Date(Date.now() - DAY).toISOString() },
    });
    expect(moved.ok(), await moved.text()).toBeTruthy();

    const add = await request.post('/api/v1/store/cart/items', {
      headers: parent,
      data: { variantId: world.ticketVariantId, quantity: 1, studentId: world.students['Ana'] },
    });
    expect(add.status()).toBe(409);
    expect(await add.text()).toContain(PAST);

    await as(browser, 'parent', async (page) => {
      await page.goto(`/store/${slug}`);
      const card = page.locator('a[href*="/product/"]').filter({ hasText: NAME });
      await expect(card.getByTestId('badge-event-ended')).toContainText('Evento finalizado');
      await card.click();
      await expect(page.getByTestId('event-ended')).toContainText('Evento finalizado');
      await expect(page.getByTestId('add-to-cart')).toHaveCount(0);
      // Mis pedidos moves the tickets to Anteriores.
      await page.goto(`/store/${slug}/orders`);
      await page.getByTestId('tab-past').click();
      await expect(page.getByTestId('order-row').filter({ hasText: 'Digital · ' }).first()).toBeVisible();
    });

    // A product that has orders keeps its type.
    const locked = await request.patch('/api/v1/store/admin/products', { headers: admin, data: { id: world.ticketId, fulfillment: 'PICKUP' } });
    expect(locked.status()).toBe(409);
    expect(await locked.text()).toContain(LOCKED);

    // Back to next week.
    const back = await request.patch('/api/v1/store/admin/products', {
      headers: admin,
      data: { id: world.ticketId, eventAt: new Date(Date.now() + 7 * DAY).toISOString() },
    });
    expect(back.ok(), await back.text()).toBeTruthy();
  });
});
