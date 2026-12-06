import { expect, Page, test } from '@playwright/test';
import { data, personas, storageStatePath } from '../support/fixtures';

/**
 * DSG-001-S09 — the ⌘K command palette: admins and teachers search pages, students, courses and groups;
 * office staff pages and groups; families get none (FR-DSG-001.13, BR-DSG-001.5).
 * docs/product/slices/DSG-001-S09-command-palette.md
 *
 * "Nico" is the child of the multi-school guardian in Organización Norte E2E, a different organization
 * from the admin's: it must never come back from the student list.
 */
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

test.describe('Command palette @FR-DSG-001.13 @BR-DSG-001.5', () => {
  test.describe('as admin', () => {
    test.use({ storageState: storageStatePath('admin') });

    test('jumps to a student @FR-DSG-001.13', async ({ page }) => {
      await openPalette(page);
      await page.keyboard.type('Ana');
      const student = group(page, 'Alumnos').getByRole('option', { name: /Ana E2E/ });
      await expect(student).toBeVisible();
      await expect(student).toContainText(data.classGroups.related);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/students\/[^/]+$/);
      await expect(palette(page)).toBeHidden();
    });

    test('never shows records of another organization @BR-DSG-001.5', async ({ page }) => {
      await openPalette(page);
      await page.keyboard.type('Nico');
      // The search has answered once the empty state shows.
      await expect(palette(page).getByTestId('command-palette-empty')).toHaveText('Sin resultados para «Nico»');
      await expect(group(page, 'Alumnos')).toHaveCount(0);
    });

    test('works from the keyboard @FR-DSG-001.13', async ({ page }) => {
      await openPalette(page);
      await page.keyboard.type('Ana');
      await expect(group(page, 'Alumnos').getByRole('option', { name: /Ana E2E/ })).toBeVisible();
      await page.keyboard.press('ArrowDown');
      await expect(palette(page).getByRole('option', { selected: true })).toHaveCount(1);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/students\/[^/]+$/);

      await page.goto('/home');
      const trigger = page.getByTestId('command-palette-trigger');
      await trigger.focus();
      await page.keyboard.press(SHORTCUT);
      await expect(palette(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(palette(page)).toBeHidden();
      await expect(trigger).toBeFocused();
    });
  });

  test.describe('as teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('finds their own course and a page @FR-DSG-001.13', async ({ page }) => {
      await openPalette(page);
      const field = palette(page).getByRole('combobox', { name: 'Buscar' });
      await field.fill('Mate');
      await expect(
        group(page, 'Cursos').getByRole('option', { name: new RegExp(data.courses.teacherOwn.name) }),
      ).toBeVisible();

      await field.fill('Asig');
      await expect(group(page, 'Páginas').getByRole('option', { name: /Asignaciones/ })).toBeVisible();
    });
  });

  test.describe('as office staff', () => {
    test.use({ storageState: storageStatePath('staff') });

    test('sees only what they may open @BR-DSG-001.5', async ({ page }) => {
      await openPalette(page);
      await page.keyboard.type('7°A');
      await expect(
        group(page, 'Grupos').getByRole('option', { name: new RegExp(data.classGroups.related) }),
      ).toBeVisible();
      await expect(group(page, 'Alumnos')).toHaveCount(0);
      await expect(group(page, 'Cursos')).toHaveCount(0);
    });
  });

  test.describe('as parent', () => {
    test.use({ storageState: storageStatePath('parent') });

    test("families don't get the palette @FR-DSG-001.13", async ({ page }) => {
      await page.goto('/home');
      await expect(page.getByRole('heading', { name: new RegExp(personas.parent.firstName) })).toBeVisible();
      await page.keyboard.press(SHORTCUT);
      await expect(palette(page)).toHaveCount(0);
      await expect(page.getByTestId('command-palette-trigger')).toHaveCount(0);
    });
  });
});
