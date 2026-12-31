import { expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S10 — a student's screens in English.
 * docs/product/slices/LOC-001-S10-student-screens.md
 *
 * `englishStudent` is this spec's own: they read English, in an organization of their own that `prepare-db.ts`
 * gives a course, a weekly schedule, an assignment, a quiz and one attendance record. Nothing here changes
 * what is seeded.
 */
const student = data.englishStudent;

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page, request }) => {
  const login = await request.post('/api/v1/auth/login', { data: { email: student.email, password: E2E_PASSWORD } });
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
      await expect(heading(page, `Hi, ${student.firstName}`)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Upcoming assignments and assessments' })).toBeVisible();
      await expect(page.getByRole('link', { name: student.assignment.title })).toBeVisible();
    },
  },
  {
    name: 'assignments',
    title: 'Assignments',
    open: async (page) => {
      await page.goto('/assignments');
      await expect(heading(page, 'Assignments')).toBeVisible();
      await expect(page.getByRole('link', { name: student.assignment.title })).toBeVisible();
    },
  },
  {
    name: 'assignment',
    title: 'Assignments',
    open: async (page) => {
      await page.goto(`/assignments/${student.assignment.key}`);
      await expect(heading(page, student.assignment.title)).toBeVisible();
      await expect(page.getByText(student.assignment.details)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Your submission' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Choose file' })).toBeVisible();
    },
  },
  {
    name: 'quizzes',
    title: 'Quizzes',
    // ACA-004-S04: their own list. The quizzes specs schedule some for them while this runs, so it shows as
    // many as the API answers; the draft of their course is never one.
    open: async (page) => {
      const mine = page.waitForResponse((r) => r.url().endsWith('/api/v1/me/quizzes'));
      await page.goto('/quizzes');
      const { data: quizzes } = (await (await mine).json()) as { data: { title: string }[] };
      await expect(heading(page, 'Quizzes')).toBeVisible();
      await expect(page.getByTestId('student-quiz')).toHaveCount(quizzes.length);
      if (!quizzes.length) await expect(page.getByText('You don’t have any quizzes yet')).toBeVisible();
      expect(quizzes.map((quiz) => quiz.title)).not.toContain(student.quiz.title);
      await expect(page.getByText(student.quiz.title)).toHaveCount(0);
      await expect(page.getByRole('searchbox')).toHaveCount(0);
      // The menu is off screen on a phone, but its entry is there.
      await expect(page.locator('#sidebar').getByRole('link', { name: 'Quizzes' })).toHaveCount(1);
    },
  },
  {
    name: 'attendance',
    title: 'Attendance',
    open: async (page) => {
      await page.goto('/student/attendance');
      await expect(heading(page, 'My attendance')).toBeVisible();
      await expect(page.getByText(student.attendanceNote)).toBeVisible();
      await expect(page.getByText('Present', { exact: true })).toBeVisible();
    },
  },
];

test.describe('A student’s screens in English (LOC-001-S10)', () => {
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
    await page.goto(`/assignments/${student.hidden.id}`);
    await expect(page.getByText('You don’t have access to these assignments')).toBeVisible();
  });

  test('lands on the assignments from the old Entregas address', async ({ page }) => {
    await page.goto('/student/assignments');
    await expect(page).toHaveURL(/\/assignments$/);
    await expect(heading(page, 'Assignments')).toBeVisible();
  });
});
