import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';

/**
 * LOC-001-S02 — a school admin sets the organization's default language.
 * docs/product/slices/LOC-001-S02-organization-default.md
 *
 * These tests change the default of an organization of their own (`languageOrganization`), run one at a time
 * and start each from Spanish.
 */
const fx = data.languageOrganization;
const URL = '/api/v1/organizations/current/language';

const option = (page: Page, name: string, group = 'Idioma predeterminado') =>
  page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true });
const menu = (page: Page, name = 'Menú principal') => page.getByRole('navigation', { name });
const followers = (page: Page) => page.getByTestId('language-followers');

async function accessToken(request: APIRequestContext, email: string) {
  const response = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(response.ok()).toBeTruthy();
  return ((await response.json()) as { accessToken: string }).accessToken;
}

const bearer = async (request: APIRequestContext, email: string) => ({
  Authorization: `Bearer ${await accessToken(request, email)}`,
});

async function setDefault(request: APIRequestContext, defaultLanguage: 'es' | 'en') {
  const response = await request.patch(URL, {
    headers: await bearer(request, fx.admin.email),
    data: { defaultLanguage },
  });
  expect(response.ok()).toBeTruthy();
}

async function savedDefault(request: APIRequestContext, email: string = fx.admin.email) {
  const response = await request.get(URL, { headers: await bearer(request, email) });
  expect(response.ok()).toBeTruthy();
  return ((await response.json()) as { defaultLanguage: string }).defaultLanguage;
}

async function signIn(page: Page, request: APIRequestContext, email: string, path: string) {
  const token = await accessToken(request, email);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), token);
  await page.goto(path);
}

test.describe.configure({ mode: 'serial' });

test.describe('Organization default language (LOC-001-S02)', () => {
  test.beforeEach(async ({ request }) => setDefault(request, 'es'));
  test.afterAll(async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    await setDefault(request, 'es');
    await request.dispose();
  });

  test('shows the current default and how many follow it, under General @FR-LOC-001.3', async ({ page, request }) => {
    await signIn(page, request, fx.admin.email, '/admin');
    await page
      .getByRole('navigation', { name: 'Secciones de administración' })
      .getByRole('link', { name: 'Organización' })
      .click();

    await expect(page).toHaveURL(/\/admin\/organization$/);
    await expect(option(page, 'Español')).toHaveAttribute('aria-pressed', 'true');
    await expect(option(page, 'English')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Lo ven las personas que no han elegido un idioma en su perfil.')).toBeVisible();
    await expect(followers(page)).toHaveText('2 personas siguen el idioma predeterminado.');
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });

  test('switches the admin to English on save, without a reload @FR-LOC-001.3 @FR-LOC-001.4', async ({
    page,
    request,
  }) => {
    await signIn(page, request, fx.admin.email, '/admin/organization');
    await expect(option(page, 'Español')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    await option(page, 'English').click();
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(page.getByText('Default language updated')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(menu(page, 'Main menu').getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(option(page, 'English', 'Default language')).toHaveAttribute('aria-pressed', 'true');
    await expect(followers(page)).toHaveText('2 people follow the default language.');
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
    expect(await savedDefault(request)).toBe('en');
  });

  test('a teacher with no language of their own sees the new default @FR-LOC-001.4', async ({ page, request }) => {
    await setDefault(request, 'en');

    await signIn(page, request, fx.teacher.email, '/profile');

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(menu(page, 'Main menu').getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(option(page, "Use the organization's language (English)", 'Language')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('a teacher who chose Spanish stays in Spanish @FR-LOC-001.4', async ({ page, request }) => {
    await setDefault(request, 'en');

    await signIn(page, request, fx.spanishTeacher.email, '/profile');

    await expect(option(page, 'Español', 'Idioma')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(menu(page).getByRole('link', { name: 'Inicio' })).toBeVisible();
  });

  test('keeps the section from a teacher @BR-LOC-001.6', async ({ page, request }) => {
    await signIn(page, request, fx.teacher.email, '/admin/organization');

    await expect(page).toHaveURL(/\/home$/);
    await expect(menu(page).getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(menu(page).getByRole('link', { name: 'Administración' })).toHaveCount(0);

    const headers = await bearer(request, fx.teacher.email);
    expect((await request.get(URL, { headers })).status()).toBe(403);
    expect((await request.patch(URL, { headers, data: { defaultLanguage: 'en' } })).status()).toBe(403);
    expect(await savedDefault(request)).toBe('es');
  });

  test('changes only the active organization, and needs one @BR-LOC-001.6', async ({ request }) => {
    await setDefault(request, 'en');

    expect(await savedDefault(request, personas.admin.email)).toBe('es');

    // The platform admin passes the permission check and belongs to no organization.
    const headers = await bearer(request, data.orgInvitation.sysadmin.email);
    expect((await request.get(URL, { headers })).status()).toBe(403);
    expect((await request.patch(URL, { headers, data: { defaultLanguage: 'es' } })).status()).toBe(403);
    expect(await savedDefault(request)).toBe('en');
  });

  test('refuses another value with 400 and keeps the default @FR-LOC-001.3', async ({ request }) => {
    const headers = await bearer(request, fx.admin.email);

    for (const defaultLanguage of ['fr', null]) {
      const response = await request.patch(URL, { headers, data: { defaultLanguage } });
      expect(response.status()).toBe(400);
    }
    expect(await savedDefault(request)).toBe('es');
  });

  test('keeps the selection and the language when saving fails @FR-LOC-001.3', async ({ page, request }) => {
    await signIn(page, request, fx.admin.email, '/admin/organization');
    await expect(option(page, 'Español')).toHaveAttribute('aria-pressed', 'true');
    await page.route(`**${URL}`, (route) =>
      route.request().method() === 'PATCH' ? route.fulfill({ status: 500, json: {} }) : route.continue(),
    );

    await option(page, 'English').click();
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(page.getByText('No se pudo guardar el idioma predeterminado')).toBeVisible();
    await expect(option(page, 'English')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(menu(page).getByRole('link', { name: 'Inicio' })).toBeVisible();
    expect(await savedDefault(request)).toBe('es');
  });
});
