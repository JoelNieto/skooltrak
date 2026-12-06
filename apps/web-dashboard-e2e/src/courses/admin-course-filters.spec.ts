import { expect, Page, test } from '@playwright/test';
import { data, personas, storageStatePath } from '../support/fixtures';

/**
 * ACA-002-S01: the admin course list filters by grade, plan, subject and teacher.
 * docs/product/slices/ACA-002-S01-filter-menu.md. Read-only.
 */
const MATH = data.courses.teacherOwn.name; // 7° plan, grade "finance.degree", teacher `teacher`
const SCIENCE = data.courses.otherTeachers.name; // 8° plan, same grade, teacher `otherTeacher`
const HISTORY = data.courseFilters.course.name; // 10° plan, other grade, no teacher
const GRADE = data.finance.degree;
const OTHER_GRADE = data.courseFilters.degree;

test.describe('Admin course filters', () => {
  test.use({ storageState: storageStatePath('admin') });

  const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });
  const menu = (page: Page) => page.getByRole('dialog', { name: 'Filtros' });
  const openMenu = async (page: Page) => {
    await page.getByRole('button', { name: 'Filtros' }).click();
    await expect(menu(page)).toBeVisible();
  };
  const closeMenu = async (page: Page) => {
    await menu(page).getByRole('button', { name: 'Listo' }).click();
    await expect(menu(page)).toBeHidden();
  };
  const pick = async (page: Page, combobox: string, typed: string, option: string | RegExp) => {
    const input = menu(page).getByRole('combobox', { name: combobox });
    await input.fill(typed);
    await page.getByRole('option', { name: option }).click();
  };

  test.beforeEach(async ({ page }) => {
    await page.goto('/admin/courses');
    await expect(row(page, MATH)).toBeVisible();
  });

  test('filtering by grade narrows the courses and the plans @FR-ACA-002.1', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: OTHER_GRADE });
    await closeMenu(page);

    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, MATH)).toHaveCount(0);
    await expect(row(page, SCIENCE)).toHaveCount(0);
    await expect(page.getByText(`Grado: ${OTHER_GRADE}`, { exact: true })).toBeVisible();

    await openMenu(page);
    const plans = menu(page).getByLabel('Plan de estudios').locator('option');
    await expect(plans).toHaveText(['Todos los planes', data.courseFilters.studyPlan]);
  });

  test('changing the grade clears a plan of another grade @FR-ACA-002.1', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: GRADE });
    await menu(page).getByLabel('Plan de estudios').selectOption({ label: data.studyPlans.seventh });
    await closeMenu(page);
    await expect(page.getByText(`Plan: ${data.studyPlans.seventh}`, { exact: true })).toBeVisible();
    await expect(row(page, MATH)).toBeVisible();
    await expect(row(page, SCIENCE)).toHaveCount(0);

    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: OTHER_GRADE });
    await closeMenu(page);
    await expect(page.getByText(/^Plan: /)).toHaveCount(0);
    await expect(row(page, HISTORY)).toBeVisible();
  });

  test('filtering by subject @FR-ACA-002.2', async ({ page }) => {
    await openMenu(page);
    await pick(page, 'Asignatura', 'Histor', data.courseFilters.subject);
    await closeMenu(page);

    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, MATH)).toHaveCount(0);
    await expect(page.getByText(`Asignatura: ${data.courseFilters.subject}`, { exact: true })).toBeVisible();
  });

  test('courses without a teacher @FR-ACA-002.3', async ({ page }) => {
    await openMenu(page);
    await pick(page, 'Docente', 'Sin', 'Sin docente');
    await closeMenu(page);

    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, MATH)).toHaveCount(0);
    await expect(row(page, SCIENCE)).toHaveCount(0);
    await expect(page.getByText('Sin docente', { exact: true })).toBeVisible();
  });

  test('filters combine and clear @FR-ACA-002.4', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: GRADE });
    await pick(page, 'Docente', personas.teacher.firstName, new RegExp(personas.teacher.firstName));
    await closeMenu(page);

    await expect(row(page, MATH)).toBeVisible();
    await expect(row(page, SCIENCE)).toHaveCount(0);
    await expect(row(page, HISTORY)).toHaveCount(0);
    await expect(page.getByText(`Grado: ${GRADE}`, { exact: true })).toBeVisible();
    await expect(page.getByText(new RegExp(`^Docente: ${personas.teacher.firstName}`))).toBeVisible();

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    for (const name of [MATH, SCIENCE, HISTORY]) await expect(row(page, name)).toBeVisible();
  });
});
