import { expect, Locator, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * DSG-001-S01: numbers line up and labels read as sentences. Paula (`parent`) on Inicio, a course and
 * Más, with Ana in focus. docs/product/slices/DSG-001-S01-tuned-palette.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;

/** Every element on the page that is rendered and has a computed `text-transform: uppercase`. */
async function uppercaseElements(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.body.querySelectorAll<HTMLElement>('*'))
      .filter((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return style.textTransform === 'uppercase' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
  );
}

async function expectTabular(el: Locator) {
  await expect(el.first()).toBeVisible();
  for (const handle of await el.all()) {
    expect(await handle.evaluate((node) => getComputedStyle(node).fontVariantNumeric)).toContain('tabular-nums');
  }
}

test('Inicio, a course and Más use tabular figures for numbers and no uppercase labels @FR-DSG-001.3 @FR-DSG-001.4', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page
    .getByRole('group', { name: 'Elegir hijo' })
    .getByRole('button', { name: new RegExp(ana) })
    .click();

  // Inicio: KPI tiles and the alert detail (the charge's money).
  await expectTabular(page.getByTestId('kpi').locator('.tile-value'));
  await expectTabular(page.getByRole('region', { name: /^Requiere tu atención/ }).locator('.detail'));
  expect(await uppercaseElements(page)).toEqual([]);

  // A course: average, attendance and entregas, and the due times of its work.
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: course }).click();
  await expect(page.getByTestId('course-detail')).toBeVisible();
  await expectTabular(page.getByRole('region', { name: 'Resumen del curso' }).locator('.value'));
  expect(await uppercaseElements(page)).toEqual([]);

  // Tareas: the due times in each row.
  await page.goBack();
  await page.getByTestId('tareas-link').click();
  await expect(page.getByTestId('tareas')).toBeVisible();
  await expectTabular(page.getByTestId('tareas').locator('.row-sub'));

  // Más.
  await page.getByTestId('account-link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Más' })).toBeVisible();
  expect(await uppercaseElements(page)).toEqual([]);
});
