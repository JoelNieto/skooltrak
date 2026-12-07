import { expect, Page, test } from '@playwright/test';
import { data, storageStatePath } from '../support/fixtures';

/**
 * ACA-003-S05: find an assignment by its key, in the Asignaciones search and in the ⌘K palette.
 * Read-only: uses the seeded keys in `data.assignmentKeys`. Office staff (no VIEW_ASSIGNMENTS) get no
 * Asignaciones group in the palette.
 *
 * The seeded due dates are relative to today, so which keys fall in the current week varies by weekday;
 * the list spec reads what the week shows and goes to the next week for a key that is not in it.
 */
const { project } = data.assignmentKeys;
const TITLE = data.assignment.title;
const COURSE = data.courses.teacherOwn.name;
const SHORTCUT = 'ControlOrMeta+k';

const palette = (page: Page) => page.getByTestId('command-palette');
const group = (page: Page, name: string) => palette(page).getByRole('group', { name, exact: true });

async function openPalette(page: Page) {
  await page.goto('/home');
  await expect(page.getByTestId('command-palette-trigger')).toBeVisible();
  await page.keyboard.press(SHORTCUT);
  await expect(palette(page)).toBeVisible();
  await expect(palette(page).getByRole('combobox', { name: 'Buscar' })).toBeFocused();
}

test.describe('Asignaciones search by key @FR-ACA-003.4', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('the search box takes the key, in any case; a key of another week offers a link to open it', async ({ page }) => {
    await page.goto('/assignments');
    const search = page.getByRole('searchbox', { name: 'Buscar por título, clave, curso o profesor' });
    await expect(search).toBeVisible();
    const badges = page.locator('tbody td:first-child .font-mono');
    await expect(badges.first()).toBeVisible(); // the week has at least one seeded assignment (-2, +1, +3 days)
    const shown = (await badges.allTextContents()).map((k) => k.trim());
    const key = shown[0];

    await search.fill(key.toLowerCase());
    // The search is debounced: wait until every row left is the key typed.
    await expect
      .poll(async () => (await badges.allTextContents()).map((t) => t.trim()))
      .toEqual(expect.arrayContaining([key]));
    await expect
      .poll(async () => (await badges.allTextContents()).every((t) => t.trim().toUpperCase().includes(key)))
      .toBe(true);
    await expect(page.getByTestId('key-outside-week')).toHaveCount(0);

    // Next week does not hold it: the table is empty and the line offers to open it.
    await page.getByRole('button', { name: 'Semana siguiente' }).click();
    await expect(page.getByTestId('key-outside-week')).toHaveText(
      new RegExp(`${key} no está en esta semana\\s*Abrir ${key}`),
    );
    await expect(badges.filter({ hasText: new RegExp(`^${key}$`) })).toHaveCount(0);
    await page.getByRole('link', { name: `Abrir ${key}` }).click();
    await expect(page).toHaveURL(new RegExp(`/assignments/${key}$`));
    await expect(page.getByLabel('Clave de la asignación')).toHaveText(key);
  });

  test('a key that does not exist leads to "Asignación no encontrada"', async ({ page }) => {
    await page.goto('/assignments');
    await page.getByRole('searchbox', { name: 'Buscar por título, clave, curso o profesor' }).fill('nope-99');
    await expect(page.getByTestId('key-outside-week')).toContainText('NOPE-99 no está en esta semana');
    await page.getByRole('link', { name: 'Abrir NOPE-99' }).click();
    await expect(page.getByText('Asignación no encontrada')).toBeVisible();
  });
});

test.describe('⌘K finds assignments by key @FR-ACA-003.5', () => {
  test.describe('as teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('types the key (lower case), sees title and "KEY · course", and Enter opens it', async ({ page }) => {
      await openPalette(page);
      await page.keyboard.type(project.toLowerCase());
      const option = group(page, 'Asignaciones').getByRole('option').first();
      await expect(option).toContainText(TITLE);
      await expect(option).toContainText(`${project} · ${COURSE}`);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/assignments/${project}$`));
      await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
      await expect(palette(page)).toBeHidden();
    });

    test('finds it by a word of the title too', async ({ page }) => {
      await openPalette(page);
      await page.keyboard.type('proyecto');
      await expect(group(page, 'Asignaciones').getByRole('option', { name: new RegExp(TITLE) })).toBeVisible();
    });
  });

  test.describe('as office staff', () => {
    test.use({ storageState: storageStatePath('staff') });

    test('gets no Asignaciones group and makes no request for it', async ({ page }) => {
      const asked: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/api/v1/assignments')) asked.push(r.url());
      });
      await openPalette(page);
      await page.keyboard.type(project.toLowerCase());
      // The search has answered once the empty state shows (staff only search groups).
      await expect(palette(page).getByTestId('command-palette-empty')).toBeVisible();
      await expect(group(page, 'Asignaciones')).toHaveCount(0);
      expect(asked).toEqual([]);
    });
  });
});
