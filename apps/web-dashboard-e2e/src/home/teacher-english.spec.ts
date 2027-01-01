import { expect, Page, test } from '@playwright/test';
import { data } from '../support/fixtures';
import { attendanceTraffic, expectEnglish, signIn, switchLanguage } from '../support/english-teacher';

/**
 * LOC-001-S15 — the teacher's home in English.
 * docs/product/slices/LOC-001-S15-teacher-screens.md
 *
 * `data.englishGradebook` schedules the course at 00:00 and 23:30 every day. The response's clock is moved to noon, so
 * the teacher is between classes at any hour. The spec takes the early class's attendance once per seeded database.
 */
test.describe.configure({ mode: 'serial' });

const fx = data.englishGradebook;
const [, OMAR] = fx.students;

const day = (page: Page) => page.getByRole('region', { name: 'Your day' });

async function openHome(page: Page): Promise<void> {
  await page.route('**/api/v1/home/teacher/today*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), time: '12:00' } });
  });
  await page.goto('/home');
}

test.describe('Teacher home in English @FR-LOC-001.7', () => {
  test.beforeEach(async ({ page, request }) => signIn(page, request));

  test('the day, the numbers, what waits, the week and the messages', async ({ page }) => {
    await openHome(page);

    await expect(page).toHaveTitle('Home | Skooltrak');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Good afternoon, ${fx.teacher.firstName}`);
    await expect(day(page).getByText('You’re free until 11:30 PM')).toBeVisible();
    await expect(
      day(page).getByText(new RegExp(`^${fx.group}\\. Block \\d+, 11:30\\sPM to 11:59\\sPM\\.`)),
    ).toBeVisible();
    await expect(day(page)).toContainText('2 classes today. You’ve taught 1. 1 left.');
    await expect(day(page)).toContainText('1 without attendance:');
    await expect(page.getByText('Submissions to review')).toBeVisible();
    await expect(page.getByRole('region', { name: 'This week’s assignments' })).toContainText(fx.assignment.title);
    await expect(page.getByRole('region', { name: 'This week’s assignments' })).toContainText('Homework');
    await expect(page.getByRole('region', { name: 'Messages from guardians' })).toContainText(fx.familyMessage);
    await expect(page.getByRole('img', { name: /^Chart coming soon: Histogram\./ })).toBeVisible();
    await expectEnglish(page, 'the home', 'app-teacher-home');
  });

  test('takes attendance, keeping the marks through a language switch and saving once', async ({ page }) => {
    await openHome(page);
    const seen = attendanceTraffic(page);
    await day(page)
      .getByRole('button', { name: `Take attendance for ${fx.group}` })
      .click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'New attendance' })).toBeVisible();
    const omar = dialog.getByRole('row').filter({ hasText: OMAR.firstName });
    await omar.getByRole('button', { name: 'Late arrival' }).click();
    await omar.getByRole('textbox').fill(fx.comment);
    await expectEnglish(page, 'taking attendance', 'dialog[open]');
    const asked = seen.length;

    await switchLanguage(page, 'es', 'app-attendance-form');
    await expect(dialog.getByRole('heading', { name: 'Nueva asistencia' })).toBeVisible();
    await expect(omar.getByRole('button', { name: 'Tardanza' })).toHaveAttribute('aria-pressed', 'true');
    await expect(omar.getByRole('textbox')).toHaveValue(fx.comment);
    await switchLanguage(page, 'en', 'app-attendance-form');
    await expect(omar.getByRole('button', { name: 'Late arrival' })).toHaveAttribute('aria-pressed', 'true');
    await expect(omar.getByRole('textbox')).toHaveValue(fx.comment);
    expect(seen).toHaveLength(asked);

    await dialog.getByRole('button', { name: 'Save' }).dblclick();
    await expect(page.getByText('Attendance saved')).toBeVisible();
    await expect(day(page)).not.toContainText('without attendance');
    expect(seen.filter((r) => r.startsWith('POST'))).toHaveLength(1);
    await expectEnglish(page, 'the home with attendance taken', 'app-teacher-home');
  });

  test('says a card couldn’t load and tries again', async ({ page }) => {
    await page.route('**/api/v1/home/teacher/summary*', (route) => route.fulfill({ status: 500, json: {} }));
    await openHome(page);
    await expect(page.getByText('Couldn’t load your to-do list.')).toBeVisible();
    await expectEnglish(page, 'a failed summary', 'app-teacher-home');

    await page.unroute('**/api/v1/home/teacher/summary*');
    await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Couldn’t load your to-do list.')).toHaveCount(0);
  });
});
