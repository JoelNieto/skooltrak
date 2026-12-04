import { expect, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * MOB-001-S08: screens move like a phone app. Read-only: nothing is sent.
 * docs/product/slices/MOB-001-S08-screen-transitions.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;

/** Records every kind of move the app marks on <html data-nav>. */
async function recordMoves(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const w = window as unknown as { __moves: string[] };
    w.__moves = [];
    new MutationObserver(() => w.__moves.push(document.documentElement.dataset['nav'] ?? '')).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-nav'],
    });
  });
  return () => page.evaluate(() => (window as unknown as { __moves: string[] }).__moves);
}

async function openCourse(page: Page) {
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: course }).click();
  await expect(page.getByTestId('course-detail')).toBeVisible();
}

test('a course slides in and back out, and tabs cross-fade @FR-MOB-001.17', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  const moves = await recordMoves(page);

  await page.getByTestId('courses-tab').click();
  await openCourse(page);
  await page.goBack();
  await expect(page.getByRole('region', { name: 'Materias' })).toBeVisible();
  await page.getByTestId('messages-tab').click();
  await expect(page.getByRole('list', { name: 'Conversaciones' })).toBeVisible();

  // Choosing a child on Cursos changes only the query, which doesn't move (none) and isn't counted.
  await expect.poll(async () => (await moves()).filter((m) => m !== 'none')).toEqual(['tab', 'forward', 'back', 'tab']);
});

test('with reduce motion on, screens change at once @FR-MOB-001.17', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  const moves = await recordMoves(page);

  await page.getByTestId('courses-tab').click();
  await openCourse(page);
  await expect.poll(async () => [...new Set(await moves())]).toEqual(['none']);
});
