import { expect, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * MOB-001-S04: Diana asks to delete her account from Mi cuenta. She is signed out everywhere and
 * told when it will be deleted; signing in again offers to keep it, and keeping it cancels the
 * request, so the spec leaves her as it found her. She is nobody else's persona.
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const diana = data.leavingGuardian;

test('a guardian asks to delete her account, is signed out, and keeps it by signing in again @FR-MOB-001.11 @BR-MOB-001.9', async ({
  page,
  request,
}) => {
  const firstToken = await signIn(page, diana.email);
  await expect(page).toHaveURL(/\/home$/);

  await page.getByTestId('account-link').click();
  await page.getByTestId('delete-account-link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Eliminar mi cuenta');
  await expect(page.getByTestId('delete-account')).toContainText(diana.email);
  await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();

  await expect(page).toHaveURL(/\/account\/deletion-requested\?due=/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recibimos tu solicitud');
  await expect(page.getByTestId('deletion-date')).toContainText(/Tu cuenta se eliminará el \d{1,2} de \w+ de \d{4}/);

  // Signed out everywhere: the session the phone held no longer works.
  expect(firstToken).toBeTruthy();
  const stale = await request.get(`${API}/v1/auth/me`, { headers: { Authorization: `Bearer ${firstToken}` } });
  expect(stale.status()).toBe(401);

  await page.getByRole('link', { name: 'Ir a iniciar sesión' }).click();
  const token = await signIn(page, diana.email);
  await expect(page).toHaveURL(/\/keep-account$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tu cuenta se eliminará el');
  await page.getByRole('button', { name: 'Conservar mi cuenta' }).click();
  await expect(page).toHaveURL(/\/home$/);

  const pending = await request.get(`${API}/v1/me/account-deletion-request`, { headers: { Authorization: `Bearer ${token}` } });
  expect(pending.ok()).toBeTruthy();
  expect(await pending.text()).toBe('');
});

test('only a guardian can ask, from the API too @BR-MOB-001.8', async ({ request }) => {
  const login = await request.post(`${API}/v1/auth/login`, {
    data: { email: personas.teacher.email, password: E2E_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  const refused = await request.post(`${API}/v1/me/account-deletion-request`, { headers: { Authorization: `Bearer ${accessToken}` } });
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { message: string }).message).toBe('Solo las cuentas de acudiente pueden eliminarse desde la app.');
});
