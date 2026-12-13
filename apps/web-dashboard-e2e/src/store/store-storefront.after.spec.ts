import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { E2E_API_PORT, E2E_EMAIL_FILE, E2E_MOBILE_PORT, E2E_PUSH_FILE } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S07 — the web storefront: header, catalog badges, product page, the paused store with *Avisarme cuando
 * abra* and its notice (in-app, push and email), students can't buy (BR .12) and the card payment guard (BR .19).
 * docs/product/slices/STO-001-S07-storefront-browse.md
 *
 * Runs in its own project after `after-store-template`. Serial. `beforeAll` gives the store a pickup place (the
 * seed has none) and registers the guardian's phone for push; `afterAll` leaves the store open, the pickup as it
 * was, the guardian's cart empty and no subscription or device behind.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const { slug } = data.store;
const polo = data.store.product;
const gorra = data.store.gorra;
const PICKUP = { pickupLocation: 'Biblioteca E2E', pickupHours: '7:30 a 9:00' };
const API = `http://localhost:${E2E_API_PORT}/api`;
const deviceToken = `e2e-storefront-${Date.now()}`;
const STUDENT_DENIED = 'Los estudiantes no pueden comprar en la tienda.';

type Headers = Record<string, string>;
type PublicProduct = { id: string; name: string; variants: { id: string; label: string; stock: number }[] };
const world: { schoolId: string; storeName: string; before: { pickupLocation: string | null; pickupHours: string | null } } = {
  schoolId: '',
  storeName: '',
  before: { pickupLocation: null, pickupHours: null },
};

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

/** The phone signs in through Better Auth and keeps the session token (MOB-001), as push-direct does. */
async function phoneSession(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

const manage = () => `/api/v1/store/manage/schools/${world.schoolId}`;

async function publicProducts(request: APIRequestContext, headers: Headers) {
  const res = await request.get(`/api/v1/store/public/products?schoolId=${world.schoolId}`, { headers });
  expect(res.status()).toBe(200);
  return (await res.json()) as PublicProduct[];
}

async function setStatus(request: APIRequestContext, admin: Headers, body: Record<string, unknown>) {
  const res = await request.post(`${manage()}/status`, { headers: admin, data: body });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function ensureOpen(request: APIRequestContext, admin: Headers) {
  const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
  if (settings.status === 'PAUSED') await setStatus(request, admin, { status: 'OPEN' });
}

async function clearCart(request: APIRequestContext) {
  const parent = await bearerFor(request, personas.parent.email);
  await request.post('/api/v1/store/cart/clear', { headers: parent, data: { schoolId: world.schoolId } });
}

async function reopenNotices(request: APIRequestContext) {
  const parent = await bearerFor(request, personas.parent.email);
  const res = await request.get('/api/v1/notifications?type=STORE_REOPENED', { headers: parent });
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

function pushesTo(token: string): { title: string; body: string }[] {
  if (!existsSync(E2E_PUSH_FILE)) return [];
  return readFileSync(E2E_PUSH_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((p) => p.token === token);
}

async function as(browser: Browser, persona: keyof typeof personas, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const card = (page: Page, name: string) => page.getByRole('link').filter({ hasText: name });

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const rows = (await (await request.get('/api/v1/store/manage/schools', { headers: admin })).json()) as {
    schoolId: string;
    name: string;
  }[];
  world.schoolId = rows.find((r) => r.name === main)!.schoolId;
  await ensureOpen(request, admin);
  const settings = await (await request.get(`${manage()}/settings`, { headers: admin })).json();
  world.before = { pickupLocation: settings.pickupLocation, pickupHours: settings.pickupHours };
  await request.patch(`${manage()}/settings`, { headers: admin, data: PICKUP });
  const lookup = await (await request.get(`/api/v1/store/public/schools/by-slug/${slug}`, { headers: admin })).json();
  world.storeName = lookup.store.name ?? lookup.name;
  await clearCart(request);

  const phone = await phoneSession(request, 'parent');
  const res = await request.post(`${API}/v1/me/devices`, {
    headers: phone,
    data: { token: deviceToken, platform: 'ANDROID', environment: 'local', appVersion: '1.0.0', locale: 'es-PA' },
  });
  expect(res.status()).toBe(201);
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  await ensureOpen(request, admin);
  await request.patch(`${manage()}/settings`, {
    headers: admin,
    data: {
      pickupLocation: world.before.pickupLocation ?? '',
      pickupHours: world.before.pickupHours ?? '',
    },
  });
  const parent = await bearerFor(request, personas.parent.email);
  await request.delete(`/api/v1/store/schools/${world.schoolId}/reopen-subscription`, { headers: parent });
  await clearCart(request);
  const phone = await phoneSession(request, 'parent');
  await request.delete(`${API}/v1/me/devices/${deviceToken}`, { headers: phone });
  await request.dispose();
});

test.describe('Browsing an open store (parent)', () => {
  test.use({ storageState: storageStatePath('parent') });

  test("the parent's sidebar shows Tienda linking to the store (parents lack VIEW_SCHOOLS) @FR-STO-001.15", async ({ page }) => {
    await page.goto('/');
    const tienda = page.getByRole('navigation').getByRole('link', { name: /^Tienda/ });
    await expect(tienda).toBeVisible();
    await expect(tienda).toHaveAttribute('href', `/store/${slug}`);
  });

  test('the header says how to pick up and pay, and the cards carry their badge @FR-STO-001.15 @BR-STO-001.18', async ({
    page,
    request,
  }) => {
    const stock = (await publicProducts(request, await bearerFor(request, personas.parent.email)))
      .find((p) => p.name === polo.name)!
      .variants.reduce((sum, v) => sum + v.stock, 0);

    await page.goto(`/store/${slug}`);
    await expect(page.getByTestId('store-pickup')).toHaveText(`Retiro en ${PICKUP.pickupLocation} · ${PICKUP.pickupHours}`);
    await expect(page.getByTestId('store-card')).toHaveText('Pago con tarjeta');

    await expect(card(page, gorra.name)).toContainText('Agotado');
    await expect(card(page, polo.name)).toContainText(`Tallas ${polo.size}`);
    if (stock >= 1 && stock <= 5) await expect(card(page, polo.name)).toContainText('Pocas unidades');
    // Only Gorra E2E is sold out: no other card says Agotado.
    await expect(page.getByTestId('badge-soldout')).toHaveCount(1);
  });

  test('the product page chooses a size, notes the few left, caps the quantity and adds @FR-STO-001.15 @BR-STO-001.18', async ({
    page,
    request,
  }) => {
    const parent = await bearerFor(request, personas.parent.email);
    const stock = (await publicProducts(request, parent))
      .find((p) => p.name === polo.name)!
      .variants.find((v) => v.label === polo.size)!.stock;
    test.skip(stock < 2, 'Polo E2E needs 2 units for this check');

    await page.goto(`/store/${slug}`);
    await card(page, polo.name).click();
    await expect(page.getByTestId(`size-${polo.size}`)).toHaveAttribute('aria-checked', 'true');
    if (stock <= 5) await expect(page.getByTestId('stock-note')).toHaveText(`Quedan ${stock} en talla ${polo.size}.`);

    for (let i = 0; i < stock - 1; i++) {
      await page.getByTestId('qty-plus').click();
      await expect(page.getByTestId('qty')).toHaveText(String(i + 2));
    }
    await expect(page.getByTestId('qty')).toHaveText(String(stock));
    await expect(page.getByTestId('qty-plus')).toBeDisabled();
    for (let i = 0; i < stock - 2; i++) {
      await page.getByTestId('qty-minus').click();
      await expect(page.getByTestId('qty')).toHaveText(String(stock - i - 1));
    }
    await expect(page.getByTestId('qty')).toHaveText('2');

    await page.getByTestId('add-to-cart').click();
    await expect(page.getByText('Añadido al carrito')).toBeVisible();
    await expect(page.getByRole('link', { name: /Carrito/ })).toContainText('2');
    await clearCart(request);
  });
});

test.describe('A paused store', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('stays readable, blocks buying and offers Avisarme cuando abra @FR-STO-001.20', async ({ page, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const next = new Date();
    next.setMonth(next.getMonth() + 1);
    const returnDay = [
      next.getFullYear(),
      String(next.getMonth() + 1).padStart(2, '0'),
      String(next.getDate()).padStart(2, '0'),
    ].join('-');
    await setStatus(request, admin, { status: 'PAUSED', pauseMessage: 'Inventario', reopensAt: returnDay });

    await page.goto(`/store/${slug}`);
    const banner = page.getByTestId('store-paused');
    await expect(banner).toContainText('En pausa hasta el');
    await expect(banner).toContainText('Inventario');
    await card(page, polo.name).click();
    await expect(page.getByTestId('add-to-cart')).toBeDisabled();

    await page.goto(`/store/${slug}/checkout`);
    await expect(page).toHaveURL(new RegExp(`/store/${slug}/cart$`));

    await page.goto(`/store/${slug}`);
    await page.getByTestId('reopen-subscribe').click();
    await expect(page.getByTestId('reopen-subscribed')).toHaveText('Te avisaremos cuando abra');
    // Asking twice keeps one subscription: the API answers the same and the page still says so after a reload.
    const parent = await bearerFor(request, personas.parent.email);
    const again = await request.post(`/api/v1/store/schools/${world.schoolId}/reopen-subscription`, { headers: parent });
    expect(await again.json()).toEqual({ subscribed: true });
    await page.reload();
    await expect(page.getByTestId('reopen-subscribed')).toBeVisible();
  });

  test('a student browses it without the cart or Avisarme cuando abra @BR-STO-001.12', async ({ browser }) => {
    await as(browser, 'student', async (page) => {
      await page.goto(`/store/${slug}`);
      await expect(page.getByTestId('store-paused')).toBeVisible();
      await expect(card(page, polo.name)).toBeVisible();
      await expect(page.getByTestId('reopen-subscribe')).toHaveCount(0);
      await expect(page.getByRole('link', { name: /Carrito/ })).toHaveCount(0);
      await card(page, polo.name).click();
      await expect(page.getByRole('heading', { name: polo.name })).toBeVisible();
      await expect(page.getByTestId('add-to-cart')).toHaveCount(0);
    });
  });

  test('reopening tells the subscriber once: in the app, by push and by email, and not again @FR-STO-001.20 @BR-STO-001.6', async ({
    request,
  }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const title = `La tienda ${world.storeName} ya abrió`;
    const noticesBefore = (await reopenNotices(request)).filter((n) => n.title === title).length;
    const emailsBefore = emailsTo(personas.parent.email).filter((m) => m.subject === title).length;
    const pushesBefore = pushesTo(deviceToken).filter((p) => p.title === title).length;

    await setStatus(request, admin, { status: 'OPEN' });

    const notices = (await reopenNotices(request)).filter((n) => n.title === title);
    expect(notices).toHaveLength(noticesBefore + 1);
    expect(notices[0].message).toBe('Ya puedes hacer tu pedido.');
    await expect.poll(() => emailsTo(personas.parent.email).filter((m) => m.subject === title).length).toBe(emailsBefore + 1);
    await expect.poll(() => pushesTo(deviceToken).filter((p) => p.title === title).length).toBe(pushesBefore + 1);

    // Pausing and opening again, without a new subscription, tells nobody.
    await setStatus(request, admin, { status: 'PAUSED', pauseMessage: 'Inventario' });
    await setStatus(request, admin, { status: 'OPEN' });
    expect((await reopenNotices(request)).filter((n) => n.title === title)).toHaveLength(noticesBefore + 1);
    expect(emailsTo(personas.parent.email).filter((m) => m.subject === title)).toHaveLength(emailsBefore + 1);
  });
});

test.describe('Who can buy', () => {
  test('a student gets 403 adding to the cart and subscribing @BR-STO-001.12', async ({ request }) => {
    const student = await bearerFor(request, personas.student.email);
    const variantId = (await publicProducts(request, student)).find((p) => p.name === polo.name)!.variants[0].id;
    const add = await request.post('/api/v1/store/cart/items', { headers: student, data: { variantId, quantity: 1 } });
    expect(add.status()).toBe(403);
    expect((await add.json()).message).toBe(STUDENT_DENIED);
    const subscribe = await request.post(`/api/v1/store/schools/${world.schoolId}/reopen-subscription`, { headers: student });
    expect(subscribe.status()).toBe(403);
    expect((await subscribe.json()).message).toBe(STUDENT_DENIED);
  });

  test('a card payment only pays the own, unpaid, open card order @BR-STO-001.19', async ({ request }) => {
    const parent = await bearerFor(request, personas.parent.email);
    const orders = (await (await request.get(`/api/v1/store/orders?schoolId=${world.schoolId}`, { headers: parent })).json()) as {
      id: string;
      numberLabel: string;
    }[];
    // T-0005 is delivered and paid, T-0006 is cancelled: neither can be paid again.
    for (const label of ['T-0005', 'T-0006']) {
      const order = orders.find((o) => o.numberLabel === label)!;
      const res = await request.post('/api/v1/store/payments/process', { headers: parent, data: { orderIds: [order.id] } });
      expect(res.status()).toBe(409);
      expect((await res.json()).message).toBe('Este pedido no se puede pagar.');
    }
    // Another user's order keeps 403.
    const other = await bearerFor(request, personas.teacher.email);
    const mine = orders.find((o) => o.numberLabel === 'T-0005')!;
    const denied = await request.post('/api/v1/store/payments/process', { headers: other, data: { orderIds: [mine.id] } });
    expect(denied.status()).toBe(403);
  });
});
