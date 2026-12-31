import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S11 — onboarding for families and students in English.
 * docs/product/slices/LOC-001-S11-onboarding.md
 *
 * The accounts are this spec's own (`data.englishOnboarding`), one per test that changes anything.
 */
const fx = data.englishOnboarding;

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, request: APIRequestContext, email: string): Promise<string> {
  const login = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  await page.goto('/login');
  await page.evaluate((token) => localStorage.setItem('access_token', token), accessToken);
  return accessToken;
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The switch is inside the header, on screen and big enough to tap. */
async function fitsSwitch(page: Page): Promise<void> {
  for (const name of ['Español', 'English']) {
    const box = await page.locator('header').getByRole('button', { name }).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  }
}

async function check(page: Page, title: string, name: string): Promise<void> {
  await expect(heading(page, name)).toBeVisible();
  await expect(page).toHaveTitle(`${title} | Skooltrak`);
  await fitsSwitch(page);
  expect(await overflow(page), `${name} overflows`).toBeLessThanOrEqual(0);
}

/** From the choice of path to the school's roles, as a person goes. */
async function toRoles(page: Page): Promise<void> {
  await page.goto('/onboarding/join-school');
  await page.getByPlaceholder('Search for a school...').fill(fx.school.name);
  await page.getByRole('button', { name: new RegExp(fx.school.name) }).click();
  await expect(heading(page, 'What is your role?')).toBeVisible();
}

test.describe('Onboarding in English (LOC-001-S11)', () => {
  for (const width of [1280, 390]) {
    test(`reads the screens at ${width}px @FR-LOC-001.7 @BR-LOC-001.8`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, request, fx.reader.email);

      await page.goto('/onboarding/choose-path');
      await check(page, 'Choose a path', 'What would you like to do?');
      await expect(page.getByRole('link', { name: /Create a school/ })).toBeVisible();

      await page.getByRole('link', { name: /Join a school/ }).click();
      await check(page, 'Find a school', 'Select your school');
      await page.getByPlaceholder('Search for a school...').fill(fx.school.name);
      const school = page.getByRole('button', { name: new RegExp(fx.school.name) });
      await expect(school).toContainText(fx.organization);
      await expect(school).toContainText(`${fx.school.city}, PA`);
      await school.click();

      await check(page, 'Choose a role', 'What is your role?');
      await expect(page.getByText(`Choose your role at ${fx.school.name}`)).toBeVisible();

      await page.getByRole('button', { name: /^Student/ }).click();
      await check(page, 'Student verification', 'Student verification');
      await page.getByRole('button', { name: 'Back' }).click();

      await page.getByRole('button', { name: /^Parent \/ Guardian/ }).click();
      await check(page, 'Link a child', 'Link your child');
      await expect(page.getByLabel('First name')).toHaveValue(fx.reader.firstName);
      await page.getByRole('button', { name: 'Back' }).click();

      await page.getByRole('button', { name: /^Teacher/ }).click();
      await check(page, 'Confirm request', 'Confirm request');
      await expect(page.getByText(`You’re asking to join ${fx.school.name} as Teacher.`)).toBeVisible();

      await signIn(page, request, fx.waiting.email);
      await page.goto('/onboarding/waiting-approval');
      await check(page, 'Waiting for approval', 'Waiting for approval');
      await expect(page.getByText(`Your request to join ${fx.school.name} as Teacher has been sent.`)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    });
  }

  test('refuses an ID number and an enrollment code in English @FR-LOC-001.9', async ({ page, request }) => {
    await signIn(page, request, fx.reader.email);
    await toRoles(page);

    await page.getByRole('button', { name: /^Student/ }).click();
    await page.getByLabel('ID number').fill('0-000-0000');
    await page.getByRole('button', { name: 'Verify and link' }).click();
    await expect(page.getByText('No pre-registered student was found with this ID number.')).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();

    await page.getByRole('button', { name: /^Parent \/ Guardian/ }).click();
    await page.getByLabel('Enrollment code').fill('NOPE1234');
    await page.getByLabel('ID number').fill('8-1-1');
    await page.getByLabel('Phone').fill('6000-0000');
    await page.getByRole('button', { name: 'Link account' }).click();
    await expect(page.getByText('Invalid enrollment code')).toBeVisible();
  });

  test('switches on screen, keeps what was typed and saves it @FR-LOC-001.1 @BR-LOC-001.2', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const token = await signIn(page, request, fx.switcher.email);
    // A retry starts from no choice again.
    await request.patch('/api/v1/auth/me/language', {
      data: { language: null },
      headers: { Authorization: `Bearer ${token}` },
    });

    await page.goto('/onboarding/verify-student?schoolId=none&schoolName=Colegio');
    await expect(heading(page, 'Verificación de Estudiante')).toBeVisible();
    await page.getByLabel('Documento de Identidad').fill('8-765-4321');
    const saved = page.waitForResponse(
      (response) => response.url().endsWith('/api/v1/auth/me/language') && response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'English' }).click();
    expect((await saved).ok()).toBeTruthy();

    await check(page, 'Student verification', 'Student verification');
    await expect(page.getByLabel('ID number')).toHaveValue('8-765-4321');
    await page.reload();
    await expect(heading(page, 'Student verification')).toBeVisible();
    await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  });

  test.describe('linking a child', () => {
    // The account has no school only once, so a retry could not start over.
    test.describe.configure({ retries: 0 });

    test('keeps and sends the corrected name @FR-LOC-001.7', async ({ page, request }) => {
      await signIn(page, request, fx.guardian.email);
      await toRoles(page);
      await page.getByRole('button', { name: /^Parent \/ Guardian/ }).click();

      await expect(page.getByLabel('First name')).toHaveValue(fx.guardian.firstName);
      await page.getByLabel('First name').fill('Georgina');
      await page.getByLabel('Email').fill('georgina@skooltrak.test');
      await page.getByLabel('Enrollment code').fill(fx.child.enrollmentCode.toLowerCase());
      await page.getByLabel('ID number').fill('8-222-333');
      await page.getByLabel('Phone').fill('6000-0000');
      await expect(page.getByLabel('First name')).toHaveValue('Georgina');

      const linked = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/link-child'));
      await page.getByRole('button', { name: 'Link account' }).click();
      const response = await linked;
      expect(response.request().postDataJSON()).toMatchObject({
        firstName: 'Georgina',
        email: 'georgina@skooltrak.test',
      });
      expect(response.ok(), await response.text()).toBeTruthy();
      await expect(page.getByText('Student linked')).toBeVisible();
      await expect(page).toHaveURL(/\/home$/);
    });
  });
});
