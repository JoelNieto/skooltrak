import { expect, Page, test } from '@playwright/test';
import { E2E_PASSWORD, personas } from '../support/fixtures';
import { E2E_API_PORT, E2E_WEB_PORT } from '../../scripts/e2e-env';

/**
 * MOB-001-S01: sign in and out on the phone. The app's web layer runs in a phone-sized browser; on a
 * real phone the token goes to the Keychain/Keystore, here it stays in memory (BR-MOB-001.1).
 */

const API = `http://localhost:${E2E_API_PORT}`;

async function signIn(page: Page, email: string, password = E2E_PASSWORD): Promise<string | null> {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/auth/sign-in/email'));
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  const body = (await (await response).json().catch(() => null)) as { token?: string } | null;
  return body?.token ?? null;
}

/**
 * Navigates inside the running app (a reload would drop the in-memory session the browser build
 * uses instead of the phone's secure storage).
 */
async function navigateInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((url) => {
    history.pushState({}, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, path);
}

test.describe('Mobile sign-in', () => {
  test('a guardian signs in with their web credentials and lands in the family app @FR-MOB-001.2 @FR-MOB-001.3', async ({
    page,
    context,
  }) => {
    const token = await signIn(page, personas.parent.email);
    expect(token).toBeTruthy();

    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { name: `Hola, ${personas.parent.firstName}` })).toBeVisible();

    // BR-MOB-001.1: the credential is never written to web storage, and no cookie session is used.
    const webStorage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(webStorage).not.toContain(token as string);
    const cookies = await context.cookies();
    expect(cookies.filter((c) => c.name.includes('session_token'))).toEqual([]);
  });

  test('the API accepts the session as a bearer token, and sign-out ends it on the server @FR-MOB-001.4 @BR-MOB-001.2', async ({
    page,
    request,
  }) => {
    const token = await signIn(page, personas.parent.email);
    await expect(page).toHaveURL(/\/home$/);

    const before = await request.get(`${API}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(before.status()).toBe(200);
    expect(((await before.json()) as { email: string }).email).toBe(personas.parent.email);

    await page.getByTestId('account-link').click();
    await expect(page.getByTestId('account')).toContainText(personas.parent.email);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);

    const after = await request.get(`${API}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(after.status()).toBe(401);

    // Back in the app, the family screens are closed again.
    await navigateInApp(page, '/home');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('wrong credentials explain what happened @FR-MOB-001.2', async ({ page }) => {
    await signIn(page, personas.parent.email, 'not-the-password');
    await expect(page.getByTestId('sign-in-error')).toHaveText('Correo o contraseña incorrectos.');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('"¿Olvidaste tu contraseña?" opens the web page @FR-MOB-001.5', async ({ page, context }) => {
    await page.goto('/sign-in');
    const popup = context.waitForEvent('page');
    await page.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click();
    await expect(await popup).toHaveURL(`http://localhost:${E2E_WEB_PORT}/forgot-password`);
  });

  for (const persona of ['teacher', 'admin', 'student', 'staff'] as const) {
    test(`a ${personas[persona].role} sees the web-only screen and no school data @FR-MOB-001.8`, async ({ page }) => {
      await signIn(page, personas[persona].email);
      await expect(page).toHaveURL(/\/web-only$/);
      await expect(page.getByRole('heading', { name: 'Disponible en la web' })).toBeVisible();

      // The family app stays closed to them.
      await navigateInApp(page, '/home');
      await expect(page).toHaveURL(/\/web-only$/);

      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await expect(page).toHaveURL(/\/sign-in$/);
    });
  }
});
