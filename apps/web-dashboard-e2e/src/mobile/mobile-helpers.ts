import { expect, Page } from '@playwright/test';
import { E2E_PASSWORD } from '../support/fixtures';

/** Signs in through the app's sign-in screen and returns the session token the API issued. */
export async function signIn(page: Page, email: string, password = E2E_PASSWORD): Promise<string | null> {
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
export async function navigateInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((url) => {
    history.pushState({}, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, path);
}
