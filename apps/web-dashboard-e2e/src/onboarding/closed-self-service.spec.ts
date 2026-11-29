import { APIRequestContext, expect, request as playwrightRequest, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';

/**
 * IAM-001-S02 — self-service organization creation is closed.
 * docs/product/slices/IAM-001-S02-close-self-service.md
 *
 * Fixtures: `data.orgInvitation.prospect` signed up without an invitation (step `choose-path`).
 */
const fx = data.orgInvitation;

async function api(token?: string): Promise<APIRequestContext> {
  return playwrightRequest.newContext({
    baseURL: `http://localhost:${E2E_API_PORT}`,
    extraHTTPHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

async function login(email: string): Promise<string> {
  const ctx = await api();
  const res = await ctx.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  const { accessToken } = await res.json();
  await ctx.dispose();
  return accessToken;
}

test.describe('Prospect without an invitation', () => {
  test('choose-path offers joining a school or linking a child, never creating one @FR-IAM-001.17', async ({ page }) => {
    const token = await login(fx.prospect.email);
    await page.addInitScript((t) => localStorage.setItem('access_token', t), token);

    await page.goto('/onboarding/choose-path');
    await expect(page.getByRole('heading', { name: 'Encuentra tu escuela' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Unirme a una escuela/ })).toHaveAttribute('href', '/onboarding/join-school');
    await expect(page.getByRole('link', { name: /Tengo un código de mi hijo/ })).toHaveAttribute(
      'href',
      '/onboarding/verify-parent',
    );
    await expect(page.getByText('Crear una Escuela')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Solicitar una demostración' })).toHaveAttribute(
      'href',
      /^mailto:info@skooltrak\.com\?subject=/,
    );

    await page.goto('/onboarding/create-school');
    await expect(page).toHaveURL(/\/onboarding\/choose-path$/);
  });

  test('the legacy create-school endpoint refuses and creates nothing @FR-IAM-001.17', async () => {
    const ctx = await api(await login(fx.prospect.email));
    const res = await ctx.post('/api/v1/auth/create-school-with-organization', {
      data: { schoolName: 'Escuela Propia E2E', schoolShortName: 'EPE2E' },
    });
    expect(res.status()).toBe(403);
    expect((await res.json()).message).toBe('La creación de organizaciones es por invitación.');
    await ctx.dispose();

    const platform = await api(await login(fx.sysadmin.email));
    const orgs = await (await platform.get('/api/v1/organizations')).json();
    expect(orgs.some((o: { name: string }) => o.name === 'Escuela Propia E2E')).toBe(false);
    await platform.dispose();
  });
});

test.describe('Organization CRUD is platform-only', () => {
  test('a school admin gets 403 on every organization CRUD route @FR-IAM-001.17', async () => {
    const ctx = await api(await login(personas.admin.email));
    expect((await ctx.get('/api/v1/organizations')).status()).toBe(403);
    expect((await ctx.post('/api/v1/organizations', { data: { name: 'X', description: 'Y' } })).status()).toBe(403);
    expect((await ctx.patch('/api/v1/organizations', { data: { id: 'x', name: 'X' } })).status()).toBe(403);
    expect((await ctx.delete('/api/v1/organizations/x')).status()).toBe(403);
    expect((await ctx.get('/api/v1/organizations/x')).status()).toBe(403);
    await ctx.dispose();
  });
});
