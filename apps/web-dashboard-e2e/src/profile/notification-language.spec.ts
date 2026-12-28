import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S06 — notifications in the reader's language.
 * docs/product/slices/LOC-001-S06-notifications.md
 *
 * `notificationReader` is this spec's own: she changes her saved language, and `prepare-db.ts` gives her two
 * notifications saved with their values and one made before them.
 */
const reader = data.notificationReader;
const URL = '/api/v1/auth/me/language';

const SPANISH = [
  'Nico Lectora obtuvo 4.0 en «Ensayo del río» de Ciencias Naturales.',
  'Nico Lectora ausente en Ciencias Naturales el 3 de diciembre.',
  'Nico Lectora obtuvo 3.5 en «Mapa de Panamá» de Ciencias Naturales.',
];

async function setLanguage(request: APIRequestContext, language: 'es' | 'en' | null) {
  const login = await request.post('/api/v1/auth/login', { data: { email: reader.email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  const response = await request.patch(URL, { headers: { Authorization: `Bearer ${accessToken}` }, data: { language } });
  expect(response.ok()).toBeTruthy();
}

const rows = (page: Page, list: 'Notificaciones' | 'Notifications') =>
  page.getByRole('list', { name: list }).getByRole('button');

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Notifications in my language (LOC-001-S06)', () => {
  test.beforeEach(async ({ request }) => setLanguage(request, null));
  test.afterAll(async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    await setLanguage(request, null);
    await request.dispose();
  });

  test('reads in English what arrived in Spanish @FR-LOC-001.10 @BR-LOC-001.9', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(reader.email);
    await page.locator('input[autocomplete="current-password"]').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).not.toHaveURL(/\/login/);

    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeVisible();
    await expect(rows(page, 'Notificaciones')).toHaveCount(3);
    for (const [i, text] of SPANISH.entries()) await expect(rows(page, 'Notificaciones').nth(i)).toContainText(text);

    await page.goto('/profile');
    const saved = page.waitForResponse((r) => r.url().endsWith(URL) && r.request().method() === 'PATCH');
    await page.getByRole('group', { name: 'Idioma', exact: true }).getByRole('button', { name: 'English', exact: true }).click();
    expect((await saved).ok()).toBeTruthy();

    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    await expect(page).toHaveTitle('Notifications | Skooltrak');
    await expect(page.getByText('3 unread')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeVisible();

    const english = rows(page, 'Notifications');
    await expect(english.nth(0)).toContainText('New grade');
    // @BR-LOC-001.8: the assignment's and subject's names are as they were typed.
    await expect(english.nth(0)).toContainText('Nico Lectora got 4.0 on “Ensayo del río” in Ciencias Naturales.');
    await expect(english.nth(0)).toContainText('Dec 5, 2026');
    await expect(english.nth(1)).toContainText('Absence recorded');
    await expect(english.nth(1)).toContainText('Nico Lectora was absent from Ciencias Naturales on December 3.');
    // @BR-LOC-001.9: the one made before has only its Spanish text.
    await expect(english.nth(2)).toContainText('Nueva calificación');
    await expect(english.nth(2)).toContainText(SPANISH[2]);
  });
});
