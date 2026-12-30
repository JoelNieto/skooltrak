import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { childrenOf } from '../support/store-child';
import { navigateInApp, openMore, signIn } from './mobile-helpers';

/**
 * STO-001-S12 — buying in the family app: who it is for, the cart with delivery and payment on one screen, the
 * confirmation, tickets, the family account, cancelling and paying an order, a paused store and a lost connection.
 * docs/product/slices/STO-001-S12-mobile-buy.md
 *
 * Runs in `after-store-mobile` (one worker), so it never overlaps S11's spec. `beforeAll` sets the switches, the
 * stock of Polo E2E and its own ticket product; `afterAll` cancels every order placed here and puts it all back.
 */
test.describe.configure({ mode: 'serial' });

const { slug, product: polo } = data.store;
const TICKET = 'Entrada móvil E2E';
const DAY = 86_400_000;
const STOCK = 10;

type Headers = Record<string, string>;
type Variant = { id: string; label: string; stock: number };
type Product = { id: string; name: string; variants: Variant[] };
type Order = { id: string; numberLabel: string; status: string; paymentStatus: string };
type Switches = Record<'cardEnabled' | 'pickupEnabled' | 'classroomDeliveryEnabled' | 'chargeToAccountEnabled', boolean>;

let api: APIRequestContext;
let admin: Headers;
let parent: Headers;
let schoolId = '';
let switches: Switches | null = null;
let poloBefore: Variant[] = [];
let poloSize = '';
let ticket: Product | undefined;
let children: Record<string, string> = {};
let ordersBefore = new Set<string>();

async function bearerFor(email: string): Promise<Headers> {
  const res = await api.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const manage = () => `/api/v1/store/manage/schools/${schoolId}`;

async function send(method: 'post' | 'patch', url: string, headers: Headers, body: unknown) {
  const res = await api[method](url, { headers, data: body });
  expect(res.ok(), `${url}: ${await res.text()}`).toBeTruthy();
  return res;
}

async function productNamed(name: string): Promise<Product | undefined> {
  const res = await api.get(`/api/v1/store/admin/products?schoolId=${schoolId}`, { headers: admin });
  return ((await res.json()) as Product[]).find((p) => p.name === name);
}

/** The API takes changes of stock, not totals. */
async function setStock(target: (v: Variant) => number) {
  const p = (await productNamed(polo.name))!;
  const variants = p.variants.map((v, i) => ({ id: v.id, label: v.label, sortOrder: i, stockDelta: target(v) - v.stock }));
  await send('patch', '/api/v1/store/admin/products', admin, { id: p.id, variants });
}

const stockLeft = async () => (await productNamed(polo.name))!.variants.find((v) => v.id === poloSize)!.stock;

async function myOrders(): Promise<Order[]> {
  return (await (await api.get(`/api/v1/store/orders?schoolId=${schoolId}`, { headers: parent })).json()) as Order[];
}

/** Leaves exactly these in the cart, one unit each. */
async function cartWith(...lines: { child: 'Ana' | 'Beto'; variantId?: string }[]) {
  await send('post', '/api/v1/store/cart/clear', parent, { schoolId });
  for (const { child, variantId } of lines) {
    await send('post', '/api/v1/store/cart/items', parent, { variantId: variantId ?? poloSize, quantity: 1, studentId: children[child] });
  }
}

async function openCart(page: Page) {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await navigateInApp(page, `/store/${slug}/cart`);
  await expect(page.getByTestId('cart-line').first()).toBeVisible();
}

const group = (page: Page, child: string) => page.getByTestId('cart-group').filter({ hasText: `Para ${child}` });
const submit = (page: Page) => page.getByTestId('checkout-submit');

/** Checks out one Polo for Ana by card and stops on the order's page, unpaid. */
async function unpaidOrder(page: Page) {
  await cartWith({ child: 'Ana' });
  await openCart(page);
  await page.route('**/api/v1/store/payments/process', (route) => route.abort(), { times: 1 });
  await submit(page).click();
  await expect(page.getByTestId('payment-failed')).toBeVisible();
}

test.beforeAll(async ({ playwright }) => {
  api = await playwright.request.newContext({ baseURL: `http://localhost:${E2E_API_PORT}` });
  [admin, parent] = await Promise.all([bearerFor(personas.admin.email), bearerFor(personas.parent.email)]);
  const rows = (await (await api.get('/api/v1/store/manage/schools', { headers: admin })).json()) as { schoolId: string; name: string }[];
  schoolId = rows.find((r) => r.name === data.school)!.schoolId;
  const settings = await (await api.get(`${manage()}/settings`, { headers: admin })).json();
  if (settings.status === 'PAUSED') await send('post', `${manage()}/status`, admin, { status: 'OPEN' });
  switches = {
    cardEnabled: settings.cardEnabled,
    pickupEnabled: settings.pickupEnabled,
    classroomDeliveryEnabled: settings.classroomDeliveryEnabled,
    chargeToAccountEnabled: settings.chargeToAccountEnabled,
  };
  await send('patch', `${manage()}/settings`, admin, {
    cardEnabled: true,
    pickupEnabled: true,
    classroomDeliveryEnabled: true,
    chargeToAccountEnabled: false,
  });

  poloBefore = (await productNamed(polo.name))!.variants;
  poloSize = poloBefore.find((v) => v.label === polo.size)!.id;
  await setStock((v) => (v.id === poloSize ? STOCK : v.stock));
  if (!(await productNamed(TICKET))) {
    await send('post', '/api/v1/store/admin/products', admin, {
      schoolId,
      name: TICKET,
      price: 5,
      active: true,
      fulfillment: 'DIGITAL',
      eventAt: new Date(Date.now() + 7 * DAY).toISOString(),
      variants: [{ label: 'Única', stock: 10 }],
    });
  }
  ticket = (await productNamed(TICKET))!;
  await send('patch', '/api/v1/store/admin/products', admin, { id: ticket.id, active: true });

  children = Object.fromEntries((await childrenOf(api, parent, schoolId)).map((c) => [c.firstName, c.id]));
  ordersBefore = new Set((await myOrders()).map((o) => o.id));
});

test.afterAll(async () => {
  const settings = await (await api.get(`${manage()}/settings`, { headers: admin })).json();
  if (settings.status === 'PAUSED') await send('post', `${manage()}/status`, admin, { status: 'OPEN' });
  await send('post', '/api/v1/store/cart/clear', parent, { schoolId });
  for (const o of await myOrders()) {
    if (ordersBefore.has(o.id) || o.status === 'CANCELLED') continue;
    await send('patch', '/api/v1/store/admin/orders/status', admin, { orderId: o.id, status: 'CANCELLED', reason: 'Limpieza e2e' });
  }
  // After the cancels, which return their units.
  if (poloBefore.length) await setStock((v) => poloBefore.find((b) => b.id === v.id)?.stock ?? v.stock);
  if (ticket) await send('patch', '/api/v1/store/admin/products', admin, { id: ticket.id, active: false });
  if (switches) await send('patch', `${manage()}/settings`, admin, switches);
  await api.dispose();
});

test('Paula picks a child, adds for each and moves a line @FR-STO-001.23 @FR-STO-001.16', async ({ page }) => {
  await cartWith();
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await openMore(page);
  await page.getByTestId('more-store').click();
  const chip = (name: string) => page.getByRole('radiogroup', { name: 'Comprando para' }).getByRole('radio', { name });
  await expect(chip('Ana')).toBeChecked();
  await page.getByTestId('product-card').filter({ hasText: polo.name }).click();
  await page.getByTestId(`size-${polo.size}`).click();
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByTestId('added')).toContainText('Añadido al carrito');
  await expect(page.getByTestId('cart-count')).toHaveText('1');
  await chip('Beto').click();
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByTestId('cart-count')).toHaveText('2');

  await page.getByTestId('view-cart').click();
  await expect(group(page, 'Ana').getByTestId('cart-line')).toHaveCount(1);
  await expect(group(page, 'Beto').getByTestId('cart-line')).toHaveCount(1);
  // Full screen: the tabs slide away.
  await expect(page.getByTestId('more-tab')).toBeHidden();
  await group(page, 'Beto').getByTestId('cart-move').selectOption({ label: 'Ana' });
  await expect(group(page, 'Beto')).toHaveCount(0);
  await expect(group(page, 'Ana').getByTestId('quantity')).toHaveText('2');
});

test('one payment, one order per child, each with its delivery @FR-STO-001.17 @FR-STO-001.18 @BR-STO-001.16', async ({ page }) => {
  await cartWith({ child: 'Ana' }, { child: 'Beto' });
  await openCart(page);
  const delivery = (child: string) => page.getByTestId('delivery').filter({ hasText: `Para ${child}` });
  await expect(delivery('Ana').getByTestId('delivery-CLASSROOM').getByRole('radio')).toBeChecked();
  await delivery('Beto').getByTestId('delivery-PICKUP').click();
  await page.getByTestId('method-CARD').click();
  await expect(submit(page)).toContainText('Pagar');
  await submit(page).click();

  const placed = page.getByTestId('confirmed-order');
  await expect(placed).toHaveCount(2);
  await expect(placed.nth(0)).toContainText('Para Ana');
  await expect(placed.nth(0)).toContainText('En su salón · 7°A E2E');
  await expect(placed.nth(1)).toContainText('Para Beto');
  await expect(placed.nth(1)).toContainText('Retiro en la tienda');
  await page.getByRole('link', { name: 'Ver mis pedidos' }).click();
  const paid = (await myOrders()).filter((o) => !ordersBefore.has(o.id));
  expect(paid).toHaveLength(2);
  for (const o of paid) await expect(page.getByTestId('order-row').filter({ hasText: o.numberLabel })).toContainText('Pagado');
  await navigateInApp(page, `/store/${slug}/cart`);
  await expect(page.getByTestId('cart-empty')).toContainText('No hay artículos en el carrito.');
});

test('the family account is offered first and chosen @FR-STO-001.21 @BR-STO-001.14', async ({ page }) => {
  await send('patch', `${manage()}/settings`, admin, { chargeToAccountEnabled: true });
  try {
    await cartWith({ child: 'Ana' });
    await openCart(page);
    const first = page.locator('[data-testid^="method-"]').first();
    await expect(first).toContainText('Cargar a mi cuenta familiar');
    await expect(first.getByRole('radio')).toBeChecked();
    await submit(page).click();
    await expect(page.getByTestId('next-steps')).toContainText('Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.');
    await expect(page.getByTestId('view-statement')).toBeVisible();
  } finally {
    await send('patch', `${manage()}/settings`, admin, { chargeToAccountEnabled: false });
  }
});

test('two tickets give two codes, with no delivery to choose @FR-STO-001.22 @BR-STO-001.17', async ({ page }) => {
  await cartWith({ child: 'Ana', variantId: ticket!.variants[0].id });
  await openCart(page);
  await page.getByTestId('quantity-more').click();
  await expect(page.getByTestId('quantity')).toHaveText('2');
  await expect(page.getByTestId('delivery-digital')).toBeVisible();
  await expect(page.getByTestId('delivery')).toHaveCount(0);
  await submit(page).click();
  await expect(page.getByTestId('ticket-code')).toHaveCount(2);
});

test('a failed card payment is finished from the order, which can then be cancelled @FR-STO-001.19 @BR-STO-001.19 @BR-STO-001.10', async ({ page }) => {
  await unpaidOrder(page);
  const left = await stockLeft();
  await expect(page.getByTestId('order-payment')).toHaveText('Pago pendiente');
  await page.getByTestId('pay-order').click();
  await expect(page.getByTestId('order-payment')).toHaveText('Pagado');

  await page.getByTestId('cancel-order').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('order-status')).toHaveText('Cancelado');
  await expect(page.getByTestId('order-cancelled')).toContainText('Cancelado');
  await expect(page.getByTestId('order-payment')).toHaveText('Reembolsado');
  expect(await stockLeft()).toBe(left + 1);
});

test('an order the school already started can’t be cancelled @FR-STO-001.19 @BR-STO-001.10', async ({ page }) => {
  await unpaidOrder(page);
  const orderId = new URL(page.url()).pathname.split('/').pop();
  await send('patch', '/api/v1/store/admin/orders/status', admin, { orderId, status: 'PROCESSING' });
  await page.getByTestId('cancel-order').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('order-error')).toContainText('El pedido ya está en preparación.');
  await expect(page.getByTestId('order-status')).toHaveText('Preparando');
  await expect(page.getByTestId('cancel-order')).toHaveCount(0);
});

test('while the store is paused, lines can only go @FR-STO-001.20', async ({ page }) => {
  await cartWith({ child: 'Ana' });
  await send('post', `${manage()}/status`, admin, { status: 'PAUSED', pauseMessage: 'Volvemos pronto.' });
  try {
    await openCart(page);
    await expect(page.getByTestId('store-paused')).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await expect(page.getByTestId('quantity-more')).toBeDisabled();
    await page.getByTestId('cart-remove').click();
    await expect(page.getByTestId('cart-empty')).toBeVisible();
  } finally {
    await send('post', `${manage()}/status`, admin, { status: 'OPEN' });
  }
});

test('a connection lost right after confirming never makes a second order @FR-STO-001.18', async ({ page, context }) => {
  await cartWith({ child: 'Ana' }, { child: 'Beto' });
  await openCart(page);
  const before = (await myOrders()).length;
  let sent = 0;
  // The API gets the checkout; the phone never hears back.
  await page.route('**/api/v1/store/checkout', async (route) => {
    sent++;
    await route.fetch();
    await context.setOffline(true);
    await route.abort();
  });
  await submit(page).click();
  await expect(page.getByTestId('checkout-unknown')).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await context.setOffline(false);
  await expect(page).toHaveURL(new RegExp(`/store/${slug}/orders$`));
  expect(sent).toBe(1);
  expect(await myOrders()).toHaveLength(before + 2);
});
