import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * LOC-001-S01 — a user chooses the interface language in their profile.
 * docs/product/slices/LOC-001-S01-choose-my-language.md
 *
 * The choice is saved on the account, so these tests use a persona of their own (`bilingual`), run one at a
 * time and start each from "no choice". The organization's default is Spanish.
 */
const ORGANIZATION_OPTION = 'Usar el idioma de la organización (Español)';
const IN_PROGRESS = 'Translation is in progress. Some screens are still in Spanish.';
const URL = '/api/v1/auth/me/language';

const languages = (page: Page, name: 'Idioma' | 'Language' = 'Idioma') =>
  page.getByRole('group', { name, exact: true });
const option = (page: Page, name: string, group: 'Idioma' | 'Language' = 'Idioma') =>
  languages(page, group).getByRole('button', { name, exact: true });
const menu = (page: Page, name = 'Menú principal') => page.getByRole('navigation', { name });

async function bearer(request: APIRequestContext) {
  const response = await request.post('/api/v1/auth/login', {
    data: { email: personas.bilingual.email, password: E2E_PASSWORD },
  });
  expect(response.ok()).toBeTruthy();
  const { accessToken } = (await response.json()) as { accessToken: string };
  return { Authorization: `Bearer ${accessToken}` };
}

async function savedLanguage(request: APIRequestContext) {
  const response = await request.get('/api/v1/auth/me', { headers: await bearer(request) });
  return ((await response.json()) as { language: string | null }).language;
}

async function setLanguage(request: APIRequestContext, language: 'es' | 'en' | null) {
  const response = await request.patch(URL, { headers: await bearer(request), data: { language } });
  expect(response.ok()).toBeTruthy();
}

async function openProfile(page: Page) {
  await page.goto('/profile');
  await expect(page.locator('#firstName')).toHaveValue(personas.bilingual.firstName);
}

async function chooseEnglish(page: Page) {
  const saved = page.waitForResponse((r) => r.url().endsWith(URL) && r.request().method() === 'PATCH');
  await option(page, 'English').click();
  expect((await saved).ok()).toBeTruthy();
}

test.describe.configure({ mode: 'serial' });

test.describe('Choose my language (LOC-001-S01)', () => {
  test.use({ storageState: storageStatePath('bilingual') });

  test.beforeEach(async ({ request }) => setLanguage(request, null));
  test.afterAll(async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    await setLanguage(request, null);
    await request.dispose();
  });

  test('offers both languages and the organization default, which is selected @FR-LOC-001.1', async ({ page }) => {
    await openProfile(page);

    await expect(languages(page).getByRole('button')).toHaveText(['Español', 'English', ORGANIZATION_OPTION]);
    await expect(option(page, ORGANIZATION_OPTION)).toHaveAttribute('aria-pressed', 'true');
    await expect(option(page, 'Español')).toHaveAttribute('aria-pressed', 'false');
    await expect(option(page, 'English')).toHaveAttribute('aria-pressed', 'false');
  });

  test('switches at once, without a reload, and keeps the typed text @FR-LOC-001.2', async ({ page }) => {
    await openProfile(page);
    await page.locator('#firstName').fill('Elena María');
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    await chooseEnglish(page);

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(menu(page, 'Main menu').getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Personal information' })).toBeVisible();
    await expect(page.getByLabel('First name')).toHaveValue('Elena María');
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  });

  test('is still English from a browser that has never opened Skooltrak @FR-LOC-001.2', async ({
    browser,
    request,
    baseURL,
  }) => {
    await setLanguage(request, 'en');
    const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();

    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(personas.bilingual.email);
    await page.locator('input[autocomplete="current-password"]').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await expect(menu(page, 'Main menu').getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });

  test('says translation is in progress, and other screens still work in Spanish @FR-LOC-001.15', async ({ page }) => {
    await openProfile(page);
    await chooseEnglish(page);

    await expect(page.getByText(IN_PROGRESS)).toBeVisible();
    // Notifications is under the menu rather than inside it.
    await page.getByRole('link', { name: 'Notifications' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole('heading', { name: 'Notificaciones' })).toBeVisible();
  });

  test('goes back to the organization language @FR-LOC-001.4', async ({ page, request }) => {
    await setLanguage(request, 'en');
    await openProfile(page);
    const back = option(page, "Use the organization's language (Spanish)", 'Language');

    await back.click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(option(page, ORGANIZATION_OPTION)).toHaveAttribute('aria-pressed', 'true');
    await expect(menu(page).getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect.poll(() => savedLanguage(request)).toBeNull();
  });

  test('refuses another language with 400 and saves nothing @FR-LOC-001.1', async ({ request }) => {
    const response = await request.patch(URL, { headers: await bearer(request), data: { language: 'fr' } });

    expect(response.status()).toBe(400);
    expect(await savedLanguage(request)).toBeNull();
  });

  test('refuses a signed-out caller @FR-LOC-001.1', async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });

    expect((await anonymous.patch(URL, { data: { language: 'en' } })).status()).toBe(401);
    await anonymous.dispose();
  });

  test('brings Spanish back with a message when saving fails @FR-LOC-001.2', async ({ page, request }) => {
    await openProfile(page);
    await page.route(`**${URL}`, (route) => route.fulfill({ status: 500, json: {} }));

    await option(page, 'English').click();

    await expect(page.getByText('No se pudo guardar el idioma')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(menu(page).getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(option(page, ORGANIZATION_OPTION)).toHaveAttribute('aria-pressed', 'true');
    expect(await savedLanguage(request)).toBeNull();
  });
});
