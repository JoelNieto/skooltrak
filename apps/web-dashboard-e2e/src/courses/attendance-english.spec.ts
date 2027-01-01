import { expect, Page, test } from '@playwright/test';
import { data } from '../support/fixtures';
import { expectEnglish, signIn, token } from '../support/english-teacher';

/**
 * LOC-001-S15 — attendance in a course's tab, in English.
 * docs/product/slices/LOC-001-S15-teacher-screens.md
 *
 * Takes, corrects and deletes the attendance of a day ten days ago, which nothing else uses.
 */
test.describe.configure({ mode: 'serial' });

const fx = data.englishGradebook;
const [NORA] = fx.students;

const past = new Date(Date.now() - 10 * 86_400_000);
const date = past.toISOString().slice(0, 10);
const written = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
}).format(past);

let courseId: string;

async function openTab(page: Page): Promise<void> {
  await page.goto(`/courses/${courseId}`);
  // The course page itself is still Spanish (LOC-001-S16).
  await page.getByRole('tab', { name: 'Asistencia' }).click();
  await expect(page.getByRole('button', { name: 'New attendance' })).toBeEnabled();
}

const session = (page: Page) => page.getByRole('row').filter({ hasText: written });
const rowAction = async (page: Page, action: string) => {
  await session(page)
    .getByRole('button', { name: `Actions for ${fx.group}` })
    .click();
  await page.getByRole('menuitem', { name: action }).click();
};

async function take(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New attendance' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Date').fill(date);
  await dialog.getByLabel('Group').selectOption({ label: fx.group });
  await expect(dialog.getByRole('row').filter({ hasText: NORA.firstName })).toBeVisible();
  await dialog.getByRole('row').filter({ hasText: NORA.firstName }).getByRole('button', { name: 'Absent' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
}

test.describe('Attendance in a course, in English @FR-LOC-001.9', () => {
  test.beforeAll(async ({ request }) => {
    const headers = { Authorization: `Bearer ${await token(request, fx.teacher.email)}` };
    const courses = (await (
      await request.get('/api/v1/courses', { headers, params: { search: fx.course.name, pageSize: 10 } })
    ).json()) as { data: { id: string }[] };
    courseId = courses.data[0].id;
  });
  test.beforeEach(async ({ page, request }) => signIn(page, request));

  test('taking it updates the list, and taking it twice says why not', async ({ page }) => {
    await openTab(page);
    await take(page);
    await expect(page.getByText('Attendance saved')).toBeVisible();
    await expect(session(page)).toBeVisible();
    await expect(session(page).getByRole('cell').nth(3)).toHaveText('1');
    await expectEnglish(page, 'the list', 'app-course-attendance');

    await take(page);
    await expect(page.getByText('Attendance for this course and group was already taken on that date')).toBeVisible();
    await expectEnglish(page, 'a second session of the day', 'dialog[open]');
  });

  test('its detail and a correction', async ({ page }) => {
    await openTab(page);
    await rowAction(page, 'See details');
    await expect(page.getByRole('heading', { name: `Attendance - ${written}` })).toBeVisible();
    await expectEnglish(page, 'the detail', 'app-course-attendance dialog');
    await page.getByRole('button', { name: 'Close' }).first().click();

    await rowAction(page, 'Edit');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Edit attendance' })).toBeVisible();
    await dialog
      .getByRole('row')
      .filter({ hasText: NORA.firstName })
      .getByRole('button', { name: 'Late arrival' })
      .click();
    await expectEnglish(page, 'correcting attendance', 'dialog[open]');
    await dialog.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Attendance updated')).toBeVisible();
    await expect(session(page).getByRole('cell').nth(3)).toHaveText('0');
    await expect(session(page).getByRole('cell').nth(4)).toHaveText('1');
  });

  test('a delete that fails says so, and deleting removes the row', async ({ page }) => {
    await openTab(page);
    await page.route('**/api/v1/attendance/sessions/*', (route) =>
      route.request().method() === 'DELETE' ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
    );
    await rowAction(page, 'Delete');
    const confirm = page.getByRole('dialog');
    await expect(confirm).toContainText('Delete this attendance?');
    await expectEnglish(page, 'the delete confirmation', 'dialog[open]');
    await confirm.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Couldn’t delete the attendance.')).toBeVisible();
    await expect(session(page)).toBeVisible();

    await page.unroute('**/api/v1/attendance/sessions/*');
    await rowAction(page, 'Delete');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(session(page)).toHaveCount(0);
  });
});
