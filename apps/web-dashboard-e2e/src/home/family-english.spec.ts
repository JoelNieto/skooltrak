import { expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S09 — a guardian's screens in English.
 * docs/product/slices/LOC-001-S09-parent-screens.md
 *
 * `englishFamily` is this spec's own: she reads English, and `prepare-db.ts` gives her child a group, a course,
 * a weekly schedule and an overdue charge. Nothing here changes what is seeded.
 */
const family = data.englishFamily;

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page, request }) => {
  const login = await request.post('/api/v1/auth/login', { data: { email: family.email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  await page.goto('/login');
  await page.evaluate((token) => localStorage.setItem('access_token', token), accessToken);
});

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The five screens, each opened and waited for until its own content is there. */
const SCREENS: { name: string; title: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: 'home',
    title: 'Home',
    open: async (page) => {
      await page.goto('/home');
      await expect(heading(page, `Hi, ${family.firstName}`)).toBeVisible();
      await expect(page.getByText('Overdue payment', { exact: true }).first()).toBeVisible();
      await expect(page.getByText(`${family.charge.description} · $75.00`)).toBeVisible();
    },
  },
  {
    name: 'courses',
    title: 'Courses',
    open: async (page) => {
      await page.goto('/courses');
      await expect(heading(page, 'Emil’s courses')).toBeVisible();
      await expect(page.getByText('Every day · Aula 2')).toBeVisible();
      await expect(page.getByText('No teacher assigned')).toBeVisible();
    },
  },
  {
    name: 'schedule',
    title: 'Schedule',
    open: async (page) => {
      await page.goto('/parent/schedule');
      await expect(heading(page, 'Emil’s schedule')).toBeVisible();
      await expect(page.getByText(`· ${family.group} · repeats every week`)).toBeVisible();
    },
  },
  {
    name: 'portal',
    title: 'Portal',
    open: async (page) => {
      await page.goto('/parent/portal');
      await expect(heading(page, 'Parent portal')).toBeVisible();
      await expect(page.getByText(`Group: ${family.group}`)).toBeVisible();
    },
  },
  {
    name: 'progress',
    title: 'Progress',
    // Reached from the portal, which is where the child is chosen.
    open: async (page) => {
      await page.goto('/parent/portal');
      await page.getByRole('button', { name: /^Emil Reader/ }).click();
      await expect(heading(page, 'Student progress')).toBeVisible();
      await expect(page.getByText('Grades by subject')).toBeVisible();
    },
  },
];

test.describe('A guardian’s screens in English (LOC-001-S09)', () => {
  for (const width of [1280, 390]) {
    test(`reads the five screens at ${width}px @FR-LOC-001.7 @BR-LOC-001.8`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const screen of SCREENS) {
        await test.step(screen.name, async () => {
          await screen.open(page);
          await expect(page).toHaveTitle(`${screen.title} | Skooltrak`);
          expect(await overflow(page), `${screen.name} overflows`).toBeLessThanOrEqual(0);
        });
      }
    });
  }

  test('is refused in English @FR-LOC-001.9', async ({ page }) => {
    await page.goto('/parent/portal');
    await page.getByRole('button', { name: 'Add child' }).click();
    await page.getByPlaceholder('Enrollment code').fill('NOT-A-CODE');
    await page.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.getByText('Invalid enrollment code')).toBeVisible();
  });
});
