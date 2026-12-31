import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S14 — the school store read and bought from in English.
 * docs/product/slices/LOC-001-S14-store-buyers.md
 *
 * The people and the store (`data.englishStore`) are this spec's own, in an organization of their own, with the
 * products and the orders T-0001 to T-0007 that `prepare-db.ts` gives them. The spec places orders and cancels one,
 * so it runs once per seeded database.
 */
test.describe.configure({ mode: 'serial' });

const fx = data.englishStore;
const store = `/store/${fx.slug}`;
const label = (n: number) => `T-${String(n).padStart(4, '0')}`;

const PAUSE_MESSAGE = 'Inventario azul';

type Persona = 'guardian' | 'staff' | 'student' | 'admin';

async function signIn(page: Page, request: APIRequestContext, persona: Persona): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { email: fx[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  const { accessToken } = (await res.json()) as { accessToken: string };
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
  return accessToken;
}

/** Words of these screens in Spanish; what people wrote is taken out of the text first. */
const SPANISH =
  /[¿¡]|\b(inicio|tiendas?|escuela|escolar|carrito|pedidos?|producto|talla|agotado|agregar|quitar|comprar|cantidad|entradas?|retiro|salón|pago|pagar|pagad[ao]|pendiente|tarjeta|cuenta|estado|entrega|nuevo|preparando|listo|entregado|cancelar|cancelad[ao]|detalle|volver|continuar|seguir|resumen|nota|motivo|artículos?|fecha|método|código|reintentar|cargando|de|por|la|el|con|sin|para)\b/i;
const WRITTEN = [
  fx.organization,
  fx.school,
  fx.store.name,
  fx.store.pickupLocation,
  fx.store.pickupHours,
  fx.child.group,
  fx.category,
  fx.shirt.name,
  fx.shirt.description,
  fx.cap.name,
  fx.festival.name,
  fx.festival.size,
  fx.cancelReason,
  fx.note,
  PAUSE_MESSAGE,
];

/** Everything a person or a screen reader gets from the page, without what people wrote. */
async function expectEnglish(page: Page, where: string): Promise<void> {
  let text = await page.evaluate(() => {
    const labels = [...document.body.querySelectorAll('[aria-label],[placeholder],[title],[alt]')]
      .filter((el) => el.checkVisibility())
      .flatMap((el) => ['aria-label', 'placeholder', 'title', 'alt'].map((name) => el.getAttribute(name) ?? ''));
    return [document.title, document.body.innerText, ...labels].join('\n');
  });
  for (const written of WRITTEN) text = text.replace(new RegExp(written.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '');
  expect(
    text.split('\n').filter((line) => SPANISH.test(line)),
    `Spanish on ${where}`,
  ).toEqual([]);
}

async function check(page: Page, title: string): Promise<void> {
  await expect(page).toHaveTitle(`${title} | Skooltrak`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${title} overflows`).toBeLessThanOrEqual(0);
  await expectEnglish(page, title);
}

/** As the reader's language changing under an open screen (the app has no switch on these pages). */
async function switchLanguage(page: Page, screen: string, language: 'es' | 'en'): Promise<void> {
  await page.evaluate(
    async ([selector, to]) => {
      const ng = (window as unknown as { ng: { getComponent(el: Element): unknown } }).ng;
      const { i18n } = ng.getComponent(document.querySelector(selector) as Element) as {
        i18n: { load(l: string): Promise<boolean>; activate(l: string): void };
      };
      await i18n.load(to);
      i18n.activate(to);
    },
    [screen, language] as const,
  );
}

/** Requests that would change something. */
function writes(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) sent.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  return sent;
}

const product = (page: Page, name: string) => page.getByRole('link').filter({ hasText: name });
const row = (page: Page, number: number) => page.getByTestId('order-row').filter({ hasText: label(number) });

async function addToCart(page: Page, name: string, size?: string): Promise<void> {
  await page.goto(store);
  await product(page, name).click();
  if (size) await page.getByTestId(`size-${size}`).click();
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByText('Added to cart')).toBeVisible();
}

test('the store and its products read in English @FR-LOC-001.7 @BR-LOC-001.8', async ({ page, request }) => {
  await signIn(page, request, 'guardian');
  await page.goto('/store');
  await expect(page.getByText(fx.school).first()).toBeVisible();
  await check(page, 'School stores');

  await page.goto(store);
  await expect(product(page, fx.shirt.name)).toBeVisible();
  await expect(page.getByTestId('badge-soldout')).toHaveText('Sold out');
  await expect(page.getByTestId('badge-digital')).toHaveText('Digital ticket');
  await expect(page.getByTestId('store-pickup')).toHaveText(`Pickup at ${fx.store.pickupLocation} · ${fx.store.pickupHours}`);
  await check(page, 'Store');

  await product(page, fx.shirt.name).click();
  await page.getByTestId('size-M').click();
  await expect(page.getByTestId('stock-note')).toHaveText('Only 2 left in size M.');
  await check(page, 'Product');

  await page.goto(store);
  await product(page, fx.cap.name).click();
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  await check(page, 'Product');
});

test('a student reads the store and can’t buy @FR-LOC-001.9', async ({ page, request }) => {
  await signIn(page, request, 'student');
  await page.goto(store);
  await expect(product(page, fx.shirt.name)).toBeVisible();
  await expect(page.getByTestId('my-orders-link')).toHaveCount(0);
  await check(page, 'Store');
  await product(page, fx.shirt.name).click();
  await expect(page.getByTestId('sizes')).toBeVisible();
  await expect(page.getByTestId('add-to-cart')).toHaveCount(0);
  await check(page, 'Product');

  // The list answers a student too, with nothing in it: they can't buy.
  await page.goto(`${store}/orders`);
  await expect(page.getByText('You have no orders in progress.')).toBeVisible();
  await check(page, 'My orders');

  const token = await page.evaluate(() => localStorage.getItem('access_token'));
  const schools = await request.get(`/api/v1/store/public/schools/by-slug/${fx.slug}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const refused = await request.get(`/api/v1/store/checkout/options?schoolId=${((await schools.json()) as { id: string }).id}`, {
    headers: { Authorization: `Bearer ${token}`, 'Accept-Language': 'en' },
  });
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { message: string }).message).toBe("Students can't buy in the store.");
});

test('the guardian checks out with the family account, switching language on the way @FR-LOC-001.7', async ({ page, request }) => {
  await signIn(page, request, 'guardian');
  await addToCart(page, fx.shirt.name);
  await addToCart(page, fx.festival.name);
  await page.goto(`${store}/cart`);
  await expect(page.getByTestId('cart-line')).toHaveCount(2);
  await expect(page.getByTestId('cart-total')).toHaveText('$17.00');
  await check(page, 'Cart');

  await page.getByTestId('cart-continue').click();
  await expect(page.getByTestId('method-FAMILY_ACCOUNT')).toContainText('Charge to my family account');
  await check(page, 'Checkout');
  const sent = writes(page);
  await page.getByTestId('checkout-note').fill(fx.note);
  await page.getByTestId('delivery-' + (await childKey(page)) + '-PICKUP').getByRole('radio').check();
  await switchLanguage(page, 'app-checkout', 'es');
  await expect(page.getByTestId('checkout-submit')).toContainText('Confirmar pedido · $17.00');
  await expect(page).toHaveTitle('Confirmar pedido | Skooltrak');
  await switchLanguage(page, 'app-checkout', 'en');
  await expect(page.getByTestId('checkout-submit')).toContainText('Place order · $17.00');
  await expect(page.getByTestId('checkout-note')).toHaveValue(fx.note);
  await expect(page.locator('[data-testid^="delivery-"][data-testid$="-PICKUP"] input')).toBeChecked();
  await expect(page.getByTestId('method-FAMILY_ACCOUNT').getByRole('radio')).toBeChecked();
  expect(sent, 'writes while switching').toEqual([]);
  await check(page, 'Checkout');

  await page.getByTestId('checkout-submit').dblclick();
  await expect(page.getByRole('heading', { name: 'Order placed!' })).toBeVisible();
  await expect(page.getByTestId('order-row')).toHaveCount(2);
  await expect(page.getByTestId('order-method')).toHaveText('Payment method: Family account');
  await expect(page.getByTestId('order-total')).toHaveText('Total: $17.00');
  await expect(page.getByTestId('next-steps')).toContainText('Your tickets are ready: save the codes.');
  await expect(page.getByTestId('ticket-code')).toHaveCount(1);
  await check(page, 'Order placed');
  expect(sent.filter((s) => s === 'POST /api/v1/store/checkout')).toHaveLength(1);
  expect(sent.filter((s) => s.endsWith('/payments/process'))).toEqual([]);
});

/** The child's id, read from the checkout's delivery choice. */
async function childKey(page: Page): Promise<string> {
  const id = await page.locator('[data-testid^="delivery-"][data-testid$="-PICKUP"]').getAttribute('data-testid');
  return (id as string).replace(/^delivery-/, '').replace(/-PICKUP$/, '');
}

test('a card payment that fails is paid from the order @FR-LOC-001.7', async ({ page, request }) => {
  await signIn(page, request, 'guardian');
  await addToCart(page, fx.shirt.name);
  await page.goto(`${store}/checkout`);
  await page.getByTestId('method-CARD').getByRole('radio').check();
  await expect(page.getByTestId('checkout-submit')).toContainText('Pay $12.00');
  await expect(page.getByText('Simulate a failed payment')).toBeVisible();
  await page.getByTestId('simulate-fail').check();
  await page.getByTestId('checkout-submit').click();

  await expect(page.getByTestId('payment-failed')).toHaveText('The payment didn’t go through. You can try again from your order.');
  const number = (await page.getByTestId('order-number').textContent())!.replace('Order', '').trim();
  await expect(page.getByTestId('order-payment')).toHaveText('Payment pending');
  await check(page, `Order ${number}`);
  await page.getByTestId('pay-order').click();
  await expect(page.getByText('Payment complete!')).toBeVisible();
  await expect(page.getByTestId('order-payment')).toHaveText('Paid');
  await expect(page.getByTestId('payment-failed')).toHaveCount(0);
  await check(page, `Order ${number}`);
});

test('My orders, an order with tickets and a cancellation @FR-LOC-001.7 @BR-LOC-001.8', async ({ page, request }) => {
  const { orders } = fx;
  await signIn(page, request, 'guardian');
  await page.goto(store);
  await page.getByTestId('my-orders-link').click();
  await expect(row(page, orders.ready)).toContainText('Ready for pickup');
  await expect(row(page, orders.ready)).toContainText(`Code ${fx.pickupCode}`);
  await expect(row(page, orders.preparing)).toContainText('Preparing');
  await expect(row(page, orders.preparing)).toContainText('Charged to your family account');
  await expect(row(page, orders.unpaid)).toContainText('Payment pending');
  await check(page, 'My orders');

  await page.getByTestId('tab-past').click();
  await expect(row(page, orders.canceled)).toContainText('Canceled');
  await expect(row(page, orders.canceled)).toContainText('Refunded');
  await expect(row(page, orders.delivered)).toContainText('Delivered');
  await check(page, 'My orders');

  await row(page, orders.canceled).getByRole('link', { name: 'Details' }).click();
  await expect(page.getByTestId('cancel-reason')).toHaveText(`Reason for cancellation: ${fx.cancelReason}`);
  await check(page, `Order ${label(orders.canceled)}`);

  await page.getByRole('link', { name: '← My orders' }).click();
  await row(page, orders.tickets).getByRole('link', { name: 'Details' }).click();
  await expect(page.getByRole('heading', { name: 'Your tickets' })).toBeVisible();
  await expect(page.getByTestId('ticket-code')).toHaveCount(fx.codes.length);
  await check(page, `Order ${label(orders.tickets)}`);

  await page.getByRole('link', { name: '← My orders' }).click();
  await row(page, orders.unpaid).getByRole('link', { name: 'Details' }).click();
  await page.getByTestId('cancel-order').click();
  const dialog = page.getByRole('dialog').filter({ hasText: `Cancel order ${label(orders.unpaid)}?` });
  await expect(dialog).toBeVisible();
  await check(page, `Order ${label(orders.unpaid)}`);
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('Order canceled.')).toBeVisible();
  await expect(page.getByTestId('order-status')).toHaveText('Canceled');
  await expect(page.getByTestId('order-payment')).toHaveText('No charge');
  await check(page, `Order ${label(orders.unpaid)}`);
});

test('a staff member buys for themselves and pays at pickup @FR-LOC-001.7', async ({ page, request }) => {
  await signIn(page, request, 'staff');
  await addToCart(page, fx.shirt.name);
  await page.goto(`${store}/cart`);
  await expect(page.getByTestId('cart-group-title')).toHaveText('For me');
  await check(page, 'Cart');
  await page.goto(`${store}/checkout`);
  await page.getByTestId('method-COUNTER').getByRole('radio').check();
  await expect(page.getByTestId('checkout-submit')).toContainText('Place order · $12.00');
  await check(page, 'Checkout');
  await page.getByTestId('checkout-submit').click();
  await expect(page.getByTestId('next-steps')).toContainText('You pay when you pick it up.');
  await check(page, 'Order placed');
  await page.getByRole('link', { name: 'View my orders' }).click();
  await expect(row(page, fx.orders.own)).toContainText('You pay at pickup');
  await expect(row(page, fx.orders.own).getByTestId('order-for')).toHaveText('Me');
  await check(page, 'My orders');
});

test('a paused store reads in English @FR-LOC-001.7', async ({ page, request }) => {
  const token = await signIn(page, request, 'admin');
  const headers = { Authorization: `Bearer ${token}` };
  const schools = (await (await request.get('/api/v1/store/manage/schools', { headers })).json()) as { schoolId: string }[];
  const status = `/api/v1/store/manage/schools/${schools[0].schoolId}/status`;
  expect((await request.post(status, { headers, data: { status: 'PAUSED', pauseMessage: PAUSE_MESSAGE } })).ok()).toBeTruthy();
  try {
    await signIn(page, request, 'guardian');
    await page.goto(store);
    await expect(page.getByTestId('store-paused')).toContainText('Paused');
    await expect(page.getByTestId('store-paused')).toContainText(PAUSE_MESSAGE);
    await expect(page.getByTestId('reopen-subscribe')).toHaveText('Tell me when it opens');
    await check(page, 'Store');
  } finally {
    expect((await request.post(status, { headers, data: { status: 'OPEN' } })).ok()).toBeTruthy();
  }
});
