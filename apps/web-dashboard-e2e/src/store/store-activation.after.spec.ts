import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S02 — the activation assistant, open and pause, Configuración and the store link.
 * docs/product/slices/STO-001-S02-activation-assistant.md
 *
 * Runs as an `after` spec so it never interleaves with `store-switch.spec.ts` (both mutate "Colegio E2E" and
 * its annex); serial, and `afterAll` puts both stores back as the fixtures left them (main open, annex off).
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const newAnnexLink = 'tienda-anexo';

type SchoolRow = { schoolId: string; name: string; shortName: string; slug: string | null; status: string };

async function bearerFor(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schoolRow(request: APIRequestContext, headers: Record<string, string>, name: string) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  expect(res.status()).toBe(200);
  return ((await res.json()) as SchoolRow[]).find((r) => r.name === name)!;
}

async function resetStores(request: APIRequestContext) {
  const headers = await bearerFor(request, personas.admin.email);
  const manage = '/api/v1/store/manage/schools';

  const annexRow = await schoolRow(request, headers, annex);
  if (annexRow.status !== 'OFF') {
    if (annexRow.slug !== data.store.annex.slug) {
      await request.patch(`${manage}/${annexRow.schoolId}/settings`, {
        headers,
        data: { slug: data.store.annex.slug, pickupLocation: '', pickupHours: '' },
      });
    }
    await request.put(`${manage}/${annexRow.schoolId}/enabled`, { headers, data: { enabled: false } });
  }

  const mainRow = await schoolRow(request, headers, main);
  if (mainRow.status === 'OFF')
    await request.put(`${manage}/${mainRow.schoolId}/enabled`, { headers, data: { enabled: true } });
  if (mainRow.status === 'PAUSED')
    await request.post(`${manage}/${mainRow.schoolId}/status`, { headers, data: { status: 'OPEN' } });
  if (mainRow.status === 'DRAFT' || mainRow.status === 'OFF') {
    await request.post(`${manage}/${mainRow.schoolId}/status`, { headers, data: { status: 'OPEN' } });
  }
  await request.patch(`${manage}/${mainRow.schoolId}/settings`, {
    headers,
    data: { name: `Tienda ${mainRow.shortName}`, slug: data.store.slug },
  });
  await request.dispose();
}

test.beforeAll(async ({ playwright }) => {
  await resetStores(await playwright.request.newContext({ baseURL: test.info().project.use.baseURL }));
});
test.afterAll(async ({ playwright }) => {
  await resetStores(await playwright.request.newContext({ baseURL: test.info().project.use.baseURL }));
});

/** A guardian's page, signed in apart from the admin's. */
async function asParent(browser: Browser, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('parent') });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

const storeRow = (page: Page, school: string) =>
  page.getByTestId('store-row').filter({ has: page.getByText(school, { exact: true }) });

test.describe('Activating a store (admin)', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('an off store shows the empty state with Activar tienda @FR-STO-001.4', async ({ page }) => {
    await page.goto('/store/manage');
    await storeRow(page, annex).getByRole('link', { name: annex, exact: true }).click();
    await expect(page.getByText(`Abre la tienda de ${annex}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Activar tienda' })).toBeVisible();
  });

  test('the assistant checks the link, takes the pickup and saves a draft @FR-STO-001.5', async ({ page, browser }) => {
    await page.goto('/store/manage');
    await storeRow(page, annex).getByRole('link', { name: annex, exact: true }).click();
    await page.getByRole('button', { name: 'Activar tienda' }).click();
    await expect(page.getByTestId('step-title')).toHaveText('Nombre y enlace');

    const slug = page.getByTestId('store-slug');
    await slug.fill(data.store.slug);
    await expect(page.getByText('Ese enlace ya está en uso.')).toBeVisible();
    await slug.fill(newAnnexLink);
    await expect(page.getByTestId('store-slug-state')).toHaveText('Disponible');
    await page.getByRole('button', { name: 'Siguiente' }).click();

    await expect(page.getByTestId('step-title')).toHaveText('Entrega y pago');
    await page.getByTestId('pickup-location').fill('Kiosco del patio');
    await page.getByTestId('pickup-hours').fill('7:00 a 12:00');
    await page.getByRole('button', { name: 'Siguiente' }).click();

    // STO-001-S03: the step between delivery and opening.
    await expect(page.getByTestId('step-title')).toHaveText('Encargados');
    await page.getByRole('button', { name: 'Siguiente' }).click();

    await expect(page.getByTestId('step-title')).toHaveText('Productos y apertura');
    await expect(page.getByRole('button', { name: 'Abrir ahora' })).toBeDisabled();
    await expect(page.getByTestId('open-missing')).toContainText('Falta: un producto visible con inventario');
    await page.getByRole('button', { name: 'Guardar como borrador' }).click();

    await expect(page).toHaveURL(/\/store\/manage$/);
    const row = storeRow(page, annex);
    await expect(row.getByTestId('store-status')).toHaveText('Borrador');
    await expect(row).toContainText(`skooltrak.com/store/${newAnnexLink}`);

    await asParent(browser, async (parent) => {
      await parent.goto(`/store/${data.store.annex.slug}`);
      await expect(parent.getByTestId('store-unavailable')).toContainText('Esta tienda no está disponible.');
      await parent.goto(`/store/${newAnnexLink}`);
      await expect(parent.getByTestId('store-unavailable')).toBeVisible();
    });
  });

  test('a draft is previewed as a family would see it @FR-STO-001.5', async ({ page, request }) => {
    const row = await schoolRow(request, await bearerFor(request, personas.admin.email), annex);
    await page.goto(`/store/manage/${row.schoolId}/configuracion`);
    await expect(page.getByTestId('store-status')).toHaveText('Borrador');
    await page.getByRole('link', { name: 'Ver como familia' }).click();
    await expect(page).toHaveURL(new RegExp(`/store/${newAnnexLink}$`));
    await expect(page.getByTestId('store-draft')).toContainText('Borrador · las familias aún no la ven');
    await expect(page.getByTestId('store-pickup')).toContainText('Retiro en Kiosco del patio · 7:00 a 12:00');
  });
});

test.describe('Opening, pausing and resuming (admin)', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('a draft store with its products opens from Configuración @FR-STO-001.6', async ({ page, request }) => {
    const headers = await bearerFor(request, personas.admin.email);
    const row = await schoolRow(request, headers, main);
    const base = `/api/v1/store/manage/schools/${row.schoolId}`;
    // Switched off and on again: a draft, with "Polo E2E" kept (BR-STO-001.7).
    await request.put(`${base}/enabled`, { headers, data: { enabled: false } });
    await request.put(`${base}/enabled`, { headers, data: { enabled: true } });

    await page.goto(`/store/manage/${row.schoolId}/configuracion`);
    await expect(page.getByTestId('store-status')).toHaveText('Borrador');
    await page.getByRole('button', { name: 'Abrir tienda' }).click();
    await expect(page.getByTestId('store-status')).toHaveText('Abierta');
    await page.goto('/store/manage');
    await expect(storeRow(page, main).getByTestId('store-status')).toHaveText('Abierta');
  });

  test('pausing shows the message to families, blocks buying, and Reanudar brings it back @FR-STO-001.6 @FR-STO-001.20', async ({
    page,
    browser,
    request,
  }) => {
    const headers = await bearerFor(request, personas.admin.email);
    const row = await schoolRow(request, headers, main);
    const next = new Date();
    next.setMonth(next.getMonth() + 1);
    const returnDay = [
      next.getFullYear(),
      String(next.getMonth() + 1).padStart(2, '0'),
      String(next.getDate()).padStart(2, '0'),
    ].join('-');

    await page.goto(`/store/manage/${row.schoolId}/configuracion`);
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'Los pedidos abiertos se siguen entregando.' });
    await dialog.getByTestId('pause-message').fill('Volvemos después de vacaciones');
    await dialog.getByTestId('pause-date').fill(returnDay);
    await dialog.getByRole('button', { name: 'Pausar tienda' }).click();
    await expect(page.getByTestId('store-status')).toContainText('En pausa · hasta');

    await page.goto('/store/manage');
    await expect(storeRow(page, main).getByTestId('store-status')).toContainText('En pausa · hasta');

    await asParent(browser, async (parent) => {
      await parent.goto(`/store/${data.store.slug}`);
      const banner = parent.getByTestId('store-paused');
      await expect(banner).toContainText('Volvemos después de vacaciones');
      await expect(banner).toContainText('En pausa hasta el');
      await parent.getByText(data.store.product.name).first().click();
      await expect(parent.getByRole('button', { name: 'Agregar al carrito' })).toBeDisabled();

      await page.goto(`/store/manage/${row.schoolId}/configuracion`);
      await page.getByRole('button', { name: 'Reanudar' }).click();
      await expect(page.getByTestId('store-status')).toHaveText('Abierta');

      await parent.reload();
      await expect(parent.getByRole('button', { name: 'Agregar al carrito' })).toBeEnabled();
      await parent.getByRole('button', { name: 'Agregar al carrito' }).click();
      await expect(parent.getByText('Añadido al carrito')).toBeVisible();
    });

    // Leave the guardian's cart as it was.
    const parentHeaders = await bearerFor(request, personas.parent.email);
    await request.post('/api/v1/store/cart/clear', { headers: parentHeaders, data: { schoolId: row.schoolId } });
  });

  test('renaming shows in the store header, and a taken link is refused @FR-STO-001.7', async ({
    page,
    browser,
    request,
  }) => {
    const row = await schoolRow(request, await bearerFor(request, personas.admin.email), main);
    await page.goto(`/store/manage/${row.schoolId}/configuracion`);

    await page.getByTestId('store-name').fill('Tienda del Colegio E2E');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Cambios guardados.')).toBeVisible();

    await asParent(browser, async (parent) => {
      await parent.goto(`/store/${data.store.slug}`);
      await expect(parent.getByRole('heading', { name: 'Tienda del Colegio E2E', level: 1 })).toBeVisible();
    });

    await page.getByTestId('store-slug').fill(newAnnexLink);
    await expect(page.getByText('Ese enlace ya está en uso.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    expect((await schoolRow(request, await bearerFor(request, personas.admin.email), main)).slug).toBe(data.store.slug);
  });
});

test.describe('Who may manage a store @FR-STO-001.7', () => {
  test('a teacher and a staff member get 403 on settings, link check and status', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const { schoolId } = await schoolRow(request, admin, main);
    const base = '/api/v1/store/manage';
    for (const persona of [personas.teacher, personas.staff]) {
      const headers = await bearerFor(request, persona.email);
      expect((await request.get(`${base}/schools/${schoolId}/settings`, { headers })).status()).toBe(403);
      expect(
        (await request.patch(`${base}/schools/${schoolId}/settings`, { headers, data: { name: 'X' } })).status(),
      ).toBe(403);
      expect(
        (await request.get(`${base}/slug-availability?schoolId=${schoolId}&slug=libre`, { headers })).status(),
      ).toBe(403);
      expect(
        (
          await request.post(`${base}/schools/${schoolId}/status`, {
            headers,
            data: { status: 'PAUSED', pauseMessage: 'Hola' },
          })
        ).status(),
      ).toBe(403);
    }
  });
});
