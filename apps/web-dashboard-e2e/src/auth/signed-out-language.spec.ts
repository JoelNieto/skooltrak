import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';
import { emailedLinks } from '../support/emails';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';

/**
 * LOC-001-S05 — the signed-out pages in the browser's language, and the ES / EN switch.
 * docs/product/slices/LOC-001-S05-signed-out-pages.md
 *
 * Each test has a browser of its own, so no choice is left for another. The suite's locale is `es-PA`.
 */
const fx = data.signedOutLanguage;
test.use({ storageState: { cookies: [], origins: [] } });

/** Every signed-out page that needs no token, plus an address that doesn't exist: its path and a text of it. */
const PAGES = [
  ['/login', 'Bienvenido de nuevo'],
  ['/register', 'Crea tu Cuenta'],
  ['/forgot-password', 'Recuperar contraseña'],
  ['/reset-password', 'El enlace es inválido o ha expirado. Solicita uno nuevo.'],
  ['/accept-invitation/no-such-invitation', 'Inicia sesión para continuar'],
  ['/invitacion/no-such-token', 'Este enlace ya no es válido'],
  ['/auth/magic-link', 'Acceso sin contraseña'],
  ['/auth/magic-link-callback', 'Enlace inválido: falta el token.'],
  ['/onboarding/connect-child', 'Código QR inválido: falta el token.'],
  ['/no-such-page', 'Página no encontrada'],
] as const;

const html = (page: Page) => page.locator('html');
const press = (page: Page, language: 'Español' | 'English') =>
  page.getByRole('button', { name: language, exact: true }).click();

/** The login form is rendered by the browser only, so once it is there the page answers clicks. */
async function openLogin(page: Page, emailLabel: string) {
  await page.goto('/login');
  await expect(page.getByLabel(emailLabel)).toBeVisible();
}

/** Without JavaScript, what is on the page is what the server rendered. */
async function expectServedLogin(
  browser: Browser,
  locale: string,
  expected: { lang: string; heading: string; title: string },
) {
  const context = await browser.newContext({
    locale,
    javaScriptEnabled: false,
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const response = await page.goto('/login');

  const vary = response!.headers()['vary'];
  expect(vary).toContain('Accept-Language');
  expect(vary).toContain('Cookie');
  await expect(html(page)).toHaveAttribute('lang', expected.lang);
  await expect(page.getByRole('heading', { name: expected.heading })).toBeVisible();
  await expect(page).toHaveTitle(expected.title);
  await context.close();
}

async function savedLanguage(request: APIRequestContext, email: string, password: string) {
  const login = await request.post('/api/v1/auth/login', { data: { email, password } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  const me = await request.get('/api/v1/auth/me', { headers: { Authorization: `Bearer ${accessToken}` } });
  return ((await me.json()) as { language: string | null }).language;
}

test.describe('A browser set to English', () => {
  test.use({ locale: 'en-US' });

  test('gets /login in English from the server @FR-LOC-001.5 @BR-LOC-001.3', async ({ browser }) => {
    await expectServedLogin(browser, 'en-US', { lang: 'en', heading: 'Welcome back', title: 'Sign in | Skooltrak' });
  });

  test('is still in English once the browser takes over @FR-LOC-001.5', async ({ page }) => {
    await openLogin(page, 'Email');

    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(html(page)).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle('Sign in | Skooltrak');
  });

  test('stays in Spanish after ES is pressed, on a reload and on every signed-out page @BR-LOC-001.3', async ({
    page,
  }) => {
    await openLogin(page, 'Email');
    await press(page, 'Español');
    await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();

    for (const [path, text] of PAGES) {
      await page.goto(path);
      await expect(page.getByText(text).first(), path).toBeVisible();
      await expect(html(page), path).toHaveAttribute('lang', 'es');
      await expect(page.getByRole('button', { name: 'English', exact: true }), path).toBeVisible();
    }
  });

  test('saves no choice for a sign-up without the switch @BR-LOC-001.2', async ({ page, request }) => {
    await signUp(page, request, { press: false });
  });
});

test.describe('A browser set to French', () => {
  test.use({ locale: 'fr-FR' });

  test('gets /login in Spanish from the server @BR-LOC-001.3', async ({ browser }) => {
    await expectServedLogin(browser, 'fr-FR', {
      lang: 'es',
      heading: 'Bienvenido de nuevo',
      title: 'Inicio de sesión | Skooltrak',
    });
  });

  test('is still in Spanish once the browser takes over @BR-LOC-001.3', async ({ page }) => {
    await openLogin(page, 'Correo electrónico');

    await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();
    await expect(html(page)).toHaveAttribute('lang', 'es');
  });
});

test.describe('A browser set to Spanish', () => {
  test('changes /register to English in place, keeping the typed email @FR-LOC-001.5', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Correo electrónico').fill('typed.e2e@skooltrak.test');
    await expect(page).toHaveTitle('Registro | Skooltrak');
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    await press(page, 'English');

    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page).toHaveTitle('Sign up | Skooltrak');
    await expect(html(page)).toHaveAttribute('lang', 'en');
    await expect(page.getByLabel('Email')).toHaveValue('typed.e2e@skooltrak.test');
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  });

  test("reads an invitation in its organization's language, English @BR-LOC-001.3", async ({ page }) => {
    await page.goto(`/invitacion/${fx.token}`);

    await expect(page.getByRole('heading', { name: `Welcome to ${fx.organization}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create account and continue' })).toBeVisible();
    await expect(html(page)).toHaveAttribute('lang', 'en');
  });

  // No other spec changes this teacher's language, and their organization's default is Spanish.
  test("shows the organization's Spanish after signing in with EN pressed @BR-LOC-001.2", async ({ page }) => {
    await openLogin(page, 'Correo electrónico');
    await press(page, 'English');

    await page.getByLabel('Email').fill(personas.otherTeacher.email);
    await page.locator('input[autocomplete="current-password"]').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    const menu = page.getByRole('navigation', { name: 'Menú principal' });
    await expect(menu.getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(html(page)).toHaveAttribute('lang', 'es');
  });

  test('saves English for a sign-up with EN pressed @BR-LOC-001.2', async ({ page, request }) => {
    await signUp(page, request, { press: true });
  });

  test('saves English with the first password when EN is pressed @BR-LOC-001.2', async ({ page, request }) => {
    const { email } = fx.pendingInvitee;
    const password = 'Secreta.e2e.123';
    // The email file outlives a run: wait for the new link, not one of an earlier run.
    const before = emailedLinks(email, '/reset-password').length;
    const asked = await request.post('/api/v1/auth/create-invitation-access-link', { data: { email } });
    expect(await asked.json()).toEqual({ sent: true });
    await expect.poll(() => emailedLinks(email, '/reset-password').length).toBeGreaterThan(before);

    await page.goto(emailedLinks(email, '/reset-password').slice(-1)[0]);
    await expect(page.getByRole('heading', { name: 'Nueva contraseña' })).toBeVisible();
    await press(page, 'English');
    await page.getByPlaceholder('At least 8 characters').fill(password);
    await page.getByPlaceholder('Repeat the new password').fill(password);
    await page.getByRole('button', { name: 'Save new password' }).click();

    await expect(page.getByText('Password updated')).toBeVisible();
    expect(await savedLanguage(request, email, password)).toBe('en');
  });
});

/** Signs up a new address through its emailed link, then checks what was saved on the account. */
async function signUp(page: Page, request: APIRequestContext, options: { press: boolean }) {
  // New on every run, so a retry starts from no account.
  const email = `signup.${options.press ? 'pressed' : 'untouched'}.${Date.now()}@skooltrak.test`;
  const password = 'Secreta.e2e.123';
  const asked = await request.post('/api/v1/auth/send-verification-link', { data: { email } });
  expect(asked.ok()).toBeTruthy();
  await expect.poll(() => emailedLinks(email, '/register').length).toBeGreaterThan(0);

  await page.goto(emailedLinks(email, '/register')[0]);
  // The untouched sign-up runs in an English browser, the other one in a Spanish browser.
  if (options.press) {
    await expect(page.getByRole('heading', { name: 'Completa tu Registro' })).toBeVisible();
    await press(page, 'English');
  }
  await expect(page.getByRole('heading', { name: 'Finish signing up' })).toBeVisible();
  await page.locator('#firstName').fill('Nina');
  await page.locator('#lastName').fill('Nueva');
  await page.locator('#password').fill(password);
  await page.locator('#confirmPassword').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/onboarding/);
  expect(await savedLanguage(request, email, password)).toBe(options.press ? 'en' : null);
}
