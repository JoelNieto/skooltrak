import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { placeOrderFor } from '../support/store-child';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * STO-001-S11 — the store in the family app: the *Tienda* row, the catalog and a product, the event banner, the
 * paused store, Mis pedidos with its pickup code (also offline) and the "order ready" notification.
 * docs/product/slices/STO-001-S11-mobile-browse.md
 *
 * Runs in its own project after `after-store-digital-cancel`, so the desktop store specs are done with the same
 * store. It sets what the earlier specs may have changed: the stock of Polo E2E and Gorra E2E, two digital products
 * and its own order. `afterAll` cancels the order, puts the stock and the settings back, hides the digital products
 * and leaves the store open. Serial.
 */
test.describe.configure({ mode: 'serial' });

const API = `http://localhost:${E2E_API_PORT}`;
const main = data.school;
const { slug, product: polo, gorra, hidden } = data.store;
const NEXT_WEEK = 'Feria móvil E2E';
const NEXT_MONTH = 'Gala móvil E2E';
const DAY = 86_400_000;

type Headers = Record<string, string>;
type Variant = { id: string; label: string; stock: number };
type Product = { id: string; name: string; variants: Variant[] };

const world: {
  schoolId: string;
  settings: { cardEnabled: boolean; pickupEnabled: boolean } | null;
  poloBefore: Variant[];
  gorraBefore: Variant[];
  orderId: string;
  orderNumber: string;
  pickupCode: string;
  events: Record<string, string>;
} = {
  schoolId: '',
  settings: null,
  poloBefore: [],
  gorraBefore: [],
  orderId: '',
  orderNumber: '',
  pickupCode: '',
  events: {},
};

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post(`${API}/api/v1/auth/login`, { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const manage = () => `${API}/api/v1/store/manage/schools/${world.schoolId}`;

async function productNamed(request: APIRequestContext, admin: Headers, name: string): Promise<Product | undefined> {
  const res = await request.get(`${API}/api/v1/store/admin/products?schoolId=${world.schoolId}`, { headers: admin });
  expect(res.status()).toBe(200);
  return ((await res.json()) as Product[]).find((p) => p.name === name);
}

async function patchProduct(request: APIRequestContext, admin: Headers, patch: Record<string, unknown>) {
  const res = await request.patch(`${API}/api/v1/store/admin/products`, { headers: admin, data: patch });
  expect(res.ok(), await res.text()).toBeTruthy();
}

/** Sets the stock of each size (the API takes changes, not totals). */
async function setStock(request: APIRequestContext, admin: Headers, name: string, target: (v: Variant) => number) {
  const p = (await productNamed(request, admin, name))!;
  await patchProduct(request, admin, {
    id: p.id,
    variants: p.variants.map((v, i) => ({ id: v.id, label: v.label, sortOrder: i, stockDelta: target(v) - v.stock })),
  });
}

/** A digital product for an event `days` away; a previous run's copy is reused. */
async function eventProduct(request: APIRequestContext, admin: Headers, name: string, days: number): Promise<string> {
  const eventAt = new Date(Date.now() + days * DAY).toISOString();
  const existing = await productNamed(request, admin, name);
  if (existing) {
    await patchProduct(request, admin, { id: existing.id, active: true, eventAt });
    return existing.id;
  }
  const res = await request.post(`${API}/api/v1/store/admin/products`, {
    headers: admin,
    data: {
      schoolId: world.schoolId,
      name,
      price: 5,
      active: true,
      fulfillment: 'DIGITAL',
      eventAt,
      variants: [{ label: 'Única', stock: 10 }],
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await productNamed(request, admin, name))!.id;
}

async function setStatus(request: APIRequestContext, admin: Headers, body: Record<string, unknown>) {
  const res = await request.post(`${manage()}/status`, { headers: admin, data: body });
  expect(res.ok(), await res.text()).toBeTruthy();
}

/** Opens a paused store, dropping Paula's reopen notice first so opening tells nobody. */
async function openStore(request: APIRequestContext, admin: Headers) {
  const parent = await bearerFor(request, personas.parent.email);
  await request.delete(`${API}/api/v1/store/schools/${world.schoolId}/reopen-subscription`, { headers: parent });
  const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
  if (settings.status === 'PAUSED') await setStatus(request, admin, { status: 'OPEN' });
}

/** From any tab: Más → Tienda. */
async function openStoreFromMas(page: Page): Promise<void> {
  await page.getByTestId('account-link').click();
  await page.getByTestId('store-link').click();
  await expect(page.getByTestId('store-home')).toBeVisible();
}

const card = (page: Page, name: string) => page.getByTestId('product-card').filter({ hasText: name });

async function paula(page: Page): Promise<void> {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
}

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: API });
  const admin = await bearerFor(request, personas.admin.email);
  const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as {
    schoolId: string;
    name: string;
  }[];
  world.schoolId = rows.find((r) => r.name === main)!.schoolId;
  await openStore(request, admin);
  const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
  world.settings = { cardEnabled: settings.cardEnabled, pickupEnabled: settings.pickupEnabled };
  const patched = await request.patch(`${manage()}/settings`, { headers: admin, data: { cardEnabled: true, pickupEnabled: true } });
  expect(patched.ok(), await patched.text()).toBeTruthy();

  const poloNow = (await productNamed(request, admin, polo.name))!;
  world.poloBefore = poloNow.variants;
  world.gorraBefore = (await productNamed(request, admin, gorra.name))!.variants;
  const size = poloNow.variants.find((v) => v.label === polo.size)!;
  expect(size, `${polo.name} has the size ${polo.size}`).toBeTruthy();

  // Paula's own order, from checkout to *Listo* (which notifies her).
  await setStock(request, admin, polo.name, (v) => (v.id === size.id ? 4 : 0));
  const parent = await bearerFor(request, personas.parent.email);
  await request.post('/api/v1/store/cart/clear', { headers: parent, data: { schoolId: world.schoolId } });
  const [order] = await placeOrderFor(request, parent, { schoolId: world.schoolId, variantId: size.id });
  world.orderId = order.id;
  world.orderNumber = order.numberLabel;
  for (const status of ['PROCESSING', 'READY']) {
    const res = await request.patch('/api/v1/store/admin/orders/status', { headers: admin, data: { orderId: order.id, status } });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  const ready = await (await request.get(`/api/v1/store/orders/${order.id}`, { headers: parent })).json();
  world.pickupCode = ready.pickupCode;
  expect(world.pickupCode).toBeTruthy();

  // Polo E2E: 3 in M (*Pocas unidades*); Gorra E2E: none (*Agotado*).
  await setStock(request, admin, polo.name, (v) => (v.id === size.id ? 3 : 0));
  await setStock(request, admin, gorra.name, () => 0);
  world.events = {
    [NEXT_WEEK]: await eventProduct(request, admin, NEXT_WEEK, 7),
    [NEXT_MONTH]: await eventProduct(request, admin, NEXT_MONTH, 30),
  };
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: API });
  const admin = await bearerFor(request, personas.admin.email);
  await openStore(request, admin);
  if (world.orderId) {
    await request.patch('/api/v1/store/admin/orders/status', {
      headers: admin,
      data: { orderId: world.orderId, status: 'CANCELLED', reason: 'Limpieza e2e' },
    });
  }
  // After the cancel, which returns its unit.
  for (const [name, before] of [
    [polo.name, world.poloBefore],
    [gorra.name, world.gorraBefore],
  ] as const) {
    if (before.length) await setStock(request, admin, name, (v) => before.find((b) => b.id === v.id)?.stock ?? v.stock);
  }
  for (const id of Object.values(world.events)) {
    await patchProduct(request, admin, { id, active: false, eventAt: new Date(Date.now() + 7 * DAY).toISOString() });
  }
  if (world.settings) await request.patch(`${manage()}/settings`, { headers: admin, data: world.settings });
  await request.dispose();
});

test('Más offers one Tienda, with its catalog and a product @FR-STO-001.23 @FR-STO-001.15', async ({ page }) => {
  await paula(page);
  await page.getByTestId('account-link').click();
  const rows = page.getByTestId('store-link');
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveText('Tienda');
  await rows.click();
  await expect(card(page, polo.name)).toContainText('Pocas unidades');
  await expect(card(page, gorra.name)).toContainText('Agotado');
  await expect(card(page, hidden.name)).toHaveCount(0);

  await card(page, polo.name).click();
  await expect(page.getByTestId(`size-${polo.size}`)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('stock-note')).toHaveText('Quedan 3 en talla M.');
  await expect(page.getByTestId('buy-web')).toContainText('Comprar en la web');
  // Full screen: the tabs slide away.
  await expect(page.getByTestId('account-link')).toBeHidden();
});

test('the banner shows the nearest event still ahead, and none once both passed @FR-STO-001.23', async ({ page, request }) => {
  await paula(page);
  await openStoreFromMas(page);
  const banner = page.getByTestId('event-banner');
  await expect(banner).toContainText(NEXT_WEEK);
  await banner.click();
  await expect(page.getByTestId('product-event')).toContainText('Entrada digital');
  await expect(page.getByTestId('sizes')).toHaveCount(0);

  const admin = await bearerFor(request, personas.admin.email);
  for (const id of Object.values(world.events)) {
    await patchProduct(request, admin, { id, eventAt: new Date(Date.now() - DAY).toISOString() });
  }
  await page.getByTestId('store-back').click();
  await expect(card(page, NEXT_WEEK)).toContainText('Evento finalizado');
  await expect(banner).toHaveCount(0);
});

test('a paused store still shows its products and takes the reopen notice @FR-STO-001.20', async ({ page, request }) => {
  const admin = await bearerFor(request, personas.admin.email);
  const back = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
  await setStatus(request, admin, { status: 'PAUSED', pauseMessage: 'Estamos haciendo inventario.', reopensAt: back });
  try {
    await paula(page);
    await openStoreFromMas(page);
    await expect(page.getByTestId('store-paused')).toContainText(/En pausa hasta el \d{1,2} [a-z]+/);
    await page.getByTestId('reopen-subscribe').click();
    await expect(page.getByTestId('reopen-subscribed')).toHaveText('Te avisaremos cuando abra');
    await card(page, polo.name).click();
    await expect(page.getByTestId('stock-note')).toBeVisible();
    await expect(page.getByTestId('buy-web')).toHaveCount(0);
  } finally {
    await openStore(request, admin);
  }
});

test('Mis pedidos has the ready order, and its pickup code stays readable offline @FR-STO-001.19 @BR-STO-001.16', async ({
  page,
  context,
}) => {
  await paula(page);
  await openStoreFromMas(page);
  await page.getByTestId('my-orders-link').click();
  await expect(page.getByTestId('tab-open')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('order-row').filter({ hasText: world.orderNumber }).click();
  await expect(page.getByTestId('tracker').locator('[aria-current="step"]')).toHaveText('Listo');
  await expect(page.getByTestId('pickup-code')).toContainText(world.pickupCode);
  const path = new URL(page.url()).pathname;

  await navigateInApp(page, '/account');
  await expect(page.getByTestId('account')).toBeVisible();
  await context.setOffline(true);
  await navigateInApp(page, path);
  await expect(page.getByTestId('pickup-code')).toContainText(world.pickupCode);
  await expect(page.getByTestId('offline-banner')).toHaveText(/Sin conexión/);
  await context.setOffline(false);
});

test('the "order ready" notification opens the order @FR-STO-001.23', async ({ page }) => {
  await paula(page);
  await page.getByTestId('account-link').click();
  await page.getByTestId('notifications-link').click();
  await page.getByRole('button', { name: new RegExp(`Tu pedido ${world.orderNumber} está listo`) }).click();
  await expect(page).toHaveURL(new RegExp(`/store/${slug}/orders/${world.orderId}$`));
  await expect(page.getByTestId('pickup-code')).toContainText(world.pickupCode);
});
