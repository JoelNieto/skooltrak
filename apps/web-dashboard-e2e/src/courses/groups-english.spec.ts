import { expect, Page, test } from '@playwright/test';
import { signIn, token } from '../support/english-teacher';
import { data } from '../support/fixtures';

/**
 * LOC-001-S16 part 3 — the group list, a group and a habit evaluation, in English.
 * docs/product/slices/LOC-001-S16-courses-files-groups.md
 *
 * The teacher of `data.englishGradebook`, who is the group's homeroom teacher. The group's schedule has its own spec,
 * `schedule-english.spec.ts`.
 */
const fx = data.englishGradebook;
const [NORA] = fx.students;
const nora = `${NORA.firstName} ${NORA.lastName}`;

/** Words of these screens in Spanish. What people wrote here has none of them. */
const SPANISH =
  /\b(inicio|grupos?|estudiantes?|cursos?|h[aá]bitos?|actitudes|consejero|entregas?|canal|per[ií]odo|criterio|evaluaci[oó]n|comentarios|guardar|leyenda|deficiente|satisfactorio|buscar|todas|abrir|sin|nombre|profesor|plan de estudio|fecha|reintentar|cargando|seleccione|selecciona)\b/i;

async function expectEnglishIn(page: Page, ...selectors: string[]): Promise<void> {
  for (const selector of selectors) {
    const text = await page.locator(selector).first().evaluate((element: HTMLElement) => {
      const labelled = [element, ...element.querySelectorAll('[aria-label],[placeholder],[title]')];
      return [
        element.innerText,
        ...labelled.flatMap((el) => ['aria-label', 'placeholder', 'title'].map((name) => el.getAttribute(name) ?? '')),
      ].join('\n');
    });
    expect(
      text.split('\n').filter((line) => SPANISH.test(line)),
      `Spanish in ${selector}`,
    ).toEqual([]);
  }
}

test.describe('Groups and habits in English (LOC-001-S16)', () => {
  test.use({ locale: 'en-US' });

  test('reads the list and a group, and saves a habit evaluation @FR-LOC-001.7', async ({ page, request }) => {
    await signIn(page, request);
    await page.goto('/groups');

    await expect(page.getByRole('heading', { level: 1, name: 'Groups' })).toBeVisible();
    await expect(page).toHaveTitle('Groups | Skooltrak');
    await expect(page.getByRole('columnheader', { name: 'Homeroom teacher' })).toBeVisible();
    await expect(page.getByRole('link', { name: fx.group })).toBeVisible();
    await expectEnglishIn(page, 'main');

    await page.getByRole('link', { name: fx.group }).click();
    await expect(page.getByRole('heading', { level: 1, name: fx.group })).toBeVisible();
    await expect(page).toHaveTitle(`${fx.group} | Skooltrak`);
    await expect(page.getByText('Homeroom teacher:')).toBeVisible();
    await expect(page.getByText('4 students')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Due this week' })).toBeVisible();
    await expect(page.getByText('This group doesn’t have a channel yet.')).toBeVisible();
    await expectEnglishIn(
      page,
      'header:has(h1)',
      '[role="tablist"]',
      '[aria-labelledby="group-home-due"]',
      '[aria-labelledby="group-home-channel"]',
    );

    await page.getByRole('tab', { name: 'Students' }).click();
    await expect(page.getByRole('searchbox', { name: 'Search students' })).toBeVisible();
    await expect(page.getByRole('link', { name: nora })).toBeVisible();
    await expectEnglishIn(page, 'app-group-students');

    await page.getByRole('tab', { name: 'Courses' }).click();
    await expect(page.getByRole('searchbox', { name: 'Search courses' })).toBeVisible();
    await expectEnglishIn(page, 'app-group-courses');

    await page.getByRole('tab', { name: 'Habits and attitudes' }).click();
    const period = page.getByLabel('Period');
    const metric = page.getByLabel('Evaluation criterion');
    await expect(metric).toBeVisible();
    const choose = async () => {
      const value = await period.locator('option', { hasText: fx.periods.open }).getAttribute('value');
      await period.selectOption(value);
      await metric.selectOption({ label: fx.habit });
    };
    await choose();
    const row = page.getByRole('row').filter({ hasText: nora });
    await row.getByRole('radio', { name: 'S' }).check();
    await row.getByPlaceholder('Optional comments').fill('Siempre a tiempo');
    await expectEnglishIn(page, 'app-group-habits');

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Evaluations saved')).toBeVisible();

    // Read back what was saved.
    await page.reload();
    await page.getByRole('tab', { name: 'Habits and attitudes' }).click();
    await choose();
    await expect(row.getByRole('radio', { name: 'S' })).toBeChecked();
    await expect(row.getByPlaceholder('Optional comments')).toHaveValue('Siempre a tiempo');
  });

  test('is refused a habit evaluation of another group in English @FR-LOC-001.9', async ({ request }) => {
    const response = await request.get('/api/v1/habit-evaluations/by-group?classGroupId=nope&periodId=nope', {
      headers: { authorization: `Bearer ${await token(request, fx.teacher.email)}`, 'accept-language': 'en' },
    });

    expect(response.status()).toBe(404);
    expect(((await response.json()) as { message: string }).message).toBe('Group not found');
  });
});
