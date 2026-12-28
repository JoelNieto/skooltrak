import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { signIn, openAccount, openMore } from './mobile-helpers';

/**
 * MOB-001-S02: choose my school. The picker lists schools (decided 2026-12-02); choosing one makes
 * its organization the session's active one and brands the app with the school.
 * docs/product/slices/MOB-001-S02-choose-my-school.md
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const marta = data.multiSchoolGuardian;
const [north, south] = marta.schools;

async function phoneHeaders(request: APIRequestContext, email: string): Promise<Record<string, string>> {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

type Orgs = { id: string; name: string; active: boolean; schools: { name: string; children: { name: string }[] }[] }[];

async function primaryColour(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.style.getPropertyValue('--app-school-primary'));
}

test('a guardian with one school skips the picker and sees the school @FR-MOB-001.6 @FR-MOB-001.7', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('active-school')).toContainText(data.school);
  await expect(page.getByTestId('switch-school')).toHaveCount(0);
});

test('a guardian with two schools picks one, the app takes its branding, and can switch @FR-MOB-001.6 @FR-MOB-001.7', async ({
  page,
}) => {
  await signIn(page, marta.email);
  await expect(page).toHaveURL(/\/schools$/);
  const picker = page.getByTestId('school-picker');
  await expect(picker.getByRole('button', { name: new RegExp(north.school) })).toContainText(`${north.child} ${marta.lastName}`);
  await expect(picker.getByRole('button', { name: new RegExp(south.school) })).toContainText(`${south.child} ${marta.lastName}`);

  await picker.getByRole('button', { name: new RegExp(south.school) }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('active-school')).toContainText(south.school);
  expect(await primaryColour(page)).toBe(south.primaryColor);

  await page.getByTestId('switch-school').click();
  await expect(page).toHaveURL(/\/schools$/);
  await page.getByTestId('school-picker').getByRole('button', { name: new RegExp(north.school) }).click();
  await expect(page.getByTestId('active-school')).toContainText(north.school);
  expect(await primaryColour(page)).toBe(north.primaryColor);

  // FR-MOB-003.23: with several schools, the Más grid changes school too.
  await openMore(page);
  await page.getByTestId('more-schools').click();
  await expect(page).toHaveURL(/\/schools$/);
  await page.getByTestId('school-picker').getByRole('button', { name: new RegExp(north.school) }).click();
  await expect(page).toHaveURL(/\/home$/);

  // FR .6: the app remembers the last choice; signing in again opens that school directly.
  await openAccount(page);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(await primaryColour(page)).toBe('');
  await page.getByLabel('Correo electrónico').fill(marta.email);
  await page.getByLabel('Contraseña').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('active-school')).toContainText(north.school);
});

test('the active organization is decided on the server and limited to my own @BR-MOB-001.3', async ({ request }) => {
  const headers = await phoneHeaders(request, marta.email);
  const mine = (await (await request.get(`${API}/v1/me/organizations`, { headers })).json()) as Orgs;
  expect(mine.map((o) => o.name).sort()).toEqual([north.organization, south.organization].sort());
  const southOrg = mine.find((o) => o.name === south.organization);

  const set = await request.post(`${API}/v1/organizations/active`, { headers, data: { organizationId: southOrg?.id } });
  expect(set.ok(), await set.text()).toBeTruthy();
  const after = (await (await request.get(`${API}/v1/me/organizations`, { headers })).json()) as Orgs;
  expect(after.find((o) => o.active)?.name).toBe(south.organization);

  // Paula's organization isn't Marta's: refused, and the active one doesn't change.
  const paula = await phoneHeaders(request, personas.parent.email);
  const paulaOrgs = (await (await request.get(`${API}/v1/me/organizations`, { headers: paula })).json()) as Orgs;
  expect(paulaOrgs.map((o) => o.name)).toEqual([data.organization]);
  const foreign = await request.post(`${API}/v1/organizations/active`, {
    headers,
    data: { organizationId: paulaOrgs[0].id },
  });
  expect(foreign.status()).toBe(403);
  const unchanged = (await (await request.get(`${API}/v1/me/organizations`, { headers })).json()) as Orgs;
  expect(unchanged.find((o) => o.active)?.name).toBe(south.organization);
});

test('the list needs a session', async ({ request }) => {
  expect((await request.get(`${API}/v1/me/organizations`)).status()).toBe(401);
});
