import { APIRequestContext, Browser, expect, Locator, Page, test } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { E2E_STORAGE_PATH } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * STO-001-S15 — Product photo upload: Sofía uploads, changes and removes the photo of Polo E2E in its editor; families
 * see it in the catalog and on the product page; a renamed text file and a 3 MB image are refused; a new product asks
 * to be saved first; a manager of another school gets 403. docs/product/slices/STO-001-S15-product-photo.md
 *
 * The e2e API runs with STORAGE_DRIVER=file (see playwright.config.ts): photos are written under
 * dist/.playwright/e2e-storage and served by the API, never to the real R2 bucket. Runs in its own project after
 * `after-store-editor`. Serial. `beforeAll` makes Sofía a manager and clears Polo's photo; `afterAll` clears it again
 * and removes Sofía.
 */
test.describe.configure({ mode: 'serial' });

const main = data.school;
const annex = data.store.annex.name;
const sofia = `${personas.staff.firstName} ${personas.staff.lastName}`;
const { product } = data.store;
const files = join(__dirname, '../support/files');
const POLO_JPG = join(files, 'polo.jpg');
const POLO_PNG = join(files, 'polo-2.png');

type Headers = Record<string, string>;
type Product = { id: string; name: string; imageUrl: string | null; hasPhoto: boolean };

async function bearerFor(request: APIRequestContext, email: string): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function schoolIdOf(request: APIRequestContext, headers: Headers, name: string) {
  const res = await request.get('/api/v1/store/manage/schools', { headers });
  return ((await res.json()) as { schoolId: string; name: string }[]).find((r) => r.name === name)!.schoolId;
}

async function poloOf(request: APIRequestContext, headers: Headers, schoolId: string): Promise<Product> {
  const res = await request.get(`/api/v1/store/admin/products?schoolId=${schoolId}`, { headers });
  expect(res.status()).toBe(200);
  return ((await res.json()) as Product[]).find((p) => p.name === product.name)!;
}

async function addSofia(request: APIRequestContext, admin: Headers, schoolId: string) {
  const base = `/api/v1/store/manage/schools/${schoolId}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { name: string }[];
  if (current.some((m) => m.name === sofia)) return;
  const candidates = (await (await request.get(`${base}/candidates`, { headers: admin })).json()) as {
    userId: string;
    name: string;
  }[];
  const res = await request.post(base, { headers: admin, data: { userId: candidates.find((c) => c.name === sofia)!.userId } });
  expect(res.ok()).toBeTruthy();
}

/** The files stored for a product by the e2e API (STORAGE_DRIVER=file). */
const storedFiles = (productId: string) => {
  const folder = join(E2E_STORAGE_PATH, 'store-products', productId);
  return existsSync(folder) ? readdirSync(folder) : [];
};

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  await addSofia(request, admin, schoolId);
  const polo = await poloOf(request, admin, schoolId);
  await request.delete(`/api/v1/store/admin/products/${polo.id}/photo`, { headers: admin });
  await request.dispose();
});

test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const admin = await bearerFor(request, personas.admin.email);
  const schoolId = await schoolIdOf(request, admin, main);
  const polo = await poloOf(request, admin, schoolId);
  await request.delete(`/api/v1/store/admin/products/${polo.id}/photo`, { headers: admin });
  const base = `/api/v1/store/manage/schools/${schoolId}/managers`;
  const current = (await (await request.get(base, { headers: admin })).json()) as { userId: string; name: string }[];
  for (const m of current.filter((x) => x.name === sofia)) await request.delete(`${base}/${m.userId}`, { headers: admin });
  await request.dispose();
});

async function asSofia(browser: Browser, use: (page: Page, schoolId: string) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('staff') });
  try {
    const page = await context.newPage();
    const admin = await bearerFor(context.request, personas.admin.email);
    await use(page, await schoolIdOf(context.request, admin, main));
  } finally {
    await context.close();
  }
}

async function asParent(browser: Browser, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: storageStatePath('parent') });
  try {
    await use(await context.newPage());
  } finally {
    await context.close();
  }
}

/** The image really loaded: it came through the API's serve route with the signed-in session. */
const loaded = (img: Locator) => expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

const card = (page: Page) => page.locator('a', { hasText: product.name }).first();

test.describe('The photo of Polo E2E', () => {
  test('Sofía uploads polo.jpg: the editor, Productos and the family see it @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    expect(polo.hasPhoto).toBe(false);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      const preview = page.getByTestId('photo-preview');
      await expect(preview.getByTestId('photo-placeholder')).toBeVisible();
      await expect(page.getByTestId('photo-remove')).toHaveCount(0);
      await page.getByTestId('photo-input').setInputFiles(POLO_JPG);
      await expect(page.getByText('Foto guardada')).toBeVisible();
      await loaded(preview.getByTestId('product-photo'));
      await expect(page.getByText('Cambiar foto')).toBeVisible();

      await page.goto(`/store/manage/${schoolId}/productos`);
      const row = page.getByTestId('product-row').filter({ has: page.getByText(product.name, { exact: true }) });
      await loaded(row.getByTestId('product-photo'));
    });
    expect(storedFiles(polo.id)).toHaveLength(1);
    expect(storedFiles(polo.id)[0]).toMatch(/\.jpg$/);

    await asParent(browser, async (page) => {
      await page.goto(`/store/${data.store.slug}`);
      await loaded(card(page).getByTestId('product-photo'));
      await card(page).click();
      await expect(page).toHaveURL(new RegExp(`/product/${polo.id}$`));
      await loaded(page.getByTestId('product-photo'));
    });
  });

  test('Cambiar foto with polo-2.png shows the new photo and the old file is gone from storage @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);
    const before = storedFiles(polo.id);
    expect(before).toHaveLength(1);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      await expect(page.getByText('Cambiar foto')).toBeVisible();
      await page.getByTestId('photo-input').setInputFiles(POLO_PNG);
      await expect(page.getByText('Foto guardada')).toBeVisible();
      await loaded(page.getByTestId('photo-preview').getByTestId('product-photo'));
    });
    const after = storedFiles(polo.id);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatch(/\.png$/);
    expect(after).not.toContain(before[0]);
  });

  test('Quitar foto: the family sees the placeholder and the file is gone @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      await page.getByTestId('photo-remove').click();
      await expect(page.getByText('Foto quitada')).toBeVisible();
      await expect(page.getByTestId('photo-preview').getByTestId('photo-placeholder')).toBeVisible();
      await expect(page.getByTestId('photo-remove')).toHaveCount(0);
    });
    expect(storedFiles(polo.id)).toEqual([]);
    expect((await poloOf(request, admin, schoolId)).hasPhoto).toBe(false);

    await asParent(browser, async (page) => {
      await page.goto(`/store/${data.store.slug}`);
      await expect(card(page).getByTestId('photo-placeholder')).toBeVisible();
      await expect(card(page).getByTestId('product-photo')).toHaveCount(0);
    });
  });

  test('a renamed text file and a 3 MB image are refused with the exact messages @FR-STO-001.13', async ({ browser, request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const schoolId = await schoolIdOf(request, admin, main);
    const polo = await poloOf(request, admin, schoolId);

    await asSofia(browser, async (page) => {
      await page.goto(`/store/manage/${schoolId}/productos/${polo.id}`);
      // notas.txt renamed to foto.jpg: the browser trusts the name, the API checks the first bytes.
      await page
        .getByTestId('photo-input')
        .setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('Notas de la clase de hoy') });
      await expect(page.getByText('Sube una foto JPG, PNG o WebP.')).toBeVisible();

      const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3 * 1024 * 1024)]);
      await page.getByTestId('photo-input').setInputFiles({ name: 'grande.jpg', mimeType: 'image/jpeg', buffer: big });
      await expect(page.getByText('La foto pesa más de 2 MB.')).toBeVisible();
    });
    expect(storedFiles(polo.id)).toEqual([]);
    expect((await poloOf(request, admin, schoolId)).hasPhoto).toBe(false);

    // The API answers the same without the browser's checks.
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    const renamed = await request.post(`/api/v1/store/admin/products/${polo.id}/photo`, {
      headers: sofiaHeaders,
      multipart: { file: { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('Notas de la clase de hoy') } },
    });
    expect(renamed.status()).toBe(400);
    expect(((await renamed.json()) as { message: string }).message).toBe('Sube una foto JPG, PNG o WebP.');
  });

  test('a new product that is not saved yet says to save it first @FR-STO-001.13', async ({ browser }) => {
    await asSofia(browser, async (page, schoolId) => {
      await page.goto(`/store/manage/${schoolId}/productos/nuevo`);
      await expect(page.getByTestId('photo-save-first')).toHaveText('Guarda el producto para subir una foto.');
      await expect(page.getByTestId('photo-input')).toHaveCount(0);
    });
  });
});

test.describe('Access', () => {
  test('a manager of Colegio E2E gets 403 uploading or removing the photo of a product of the annex @FR-STO-001.13', async ({ request }) => {
    const admin = await bearerFor(request, personas.admin.email);
    const annexId = await schoolIdOf(request, admin, annex);
    const sofiaHeaders = await bearerFor(request, personas.staff.email);
    const created = await request.post('/api/v1/store/admin/products', {
      headers: admin,
      data: { schoolId: annexId, name: 'Foto del anexo E2E', price: 1, active: false, variants: [{ label: 'Única', stock: 1 }] },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    const { id } = (await created.json()) as { id: string };
    try {
      const upload = await request.post(`/api/v1/store/admin/products/${id}/photo`, {
        headers: sofiaHeaders,
        multipart: { file: { name: 'polo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]) } },
      });
      expect(upload.status()).toBe(403);
      expect((await request.delete(`/api/v1/store/admin/products/${id}/photo`, { headers: sofiaHeaders })).status()).toBe(403);
      expect(storedFiles(id)).toEqual([]);
      expect((await request.delete(`/api/v1/store/admin/products/nope/photo`, { headers: admin })).status()).toBe(404);
    } finally {
      await request.delete(`/api/v1/store/admin/products/${id}`, { headers: admin });
    }
  });
});
