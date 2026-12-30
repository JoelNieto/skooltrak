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

/** The six screens, each opened and waited for until its own content is there. */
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
    // The screen's own texts are what this checks; the seeded quiz is opened by its address in the next step.
    open: async (page) => {
      await page.goto('/quizzes');
      await expect(heading(page, 'Quizzes')).toBeVisible();
      await expect(page.getByRole('searchbox', { name: 'Search by title, course or teacher' })).toBeVisible();
    },
  },
  {
    name: 'quiz',
    title: 'Quizzes',
    open: async (page) => {
      await page.goto(`/quizzes/${student.quiz.id}`);
      await expect(heading(page, student.quiz.title)).toBeVisible();
      await expect(page.getByText(student.quiz.question)).toBeVisible();
      await expect(page.getByText('Single choice')).toBeVisible();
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
    test(`reads the six screens at ${width}px @FR-LOC-001.7 @BR-LOC-001.8`, async ({ page }) => {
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
