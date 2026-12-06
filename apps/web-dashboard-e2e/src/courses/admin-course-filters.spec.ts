import { expect, Page, test } from '@playwright/test';
import { data, personas, storageStatePath } from '../support/fixtures';

/**
 * ACA-002-S01: the admin course list filters by grade, plan, subject and teacher.
 * ACA-002-S02: area and "Necesitan atención" chips with counts, and the Estudiantes column.
 * ACA-002-S03: the view (filters, search, sort, page) lives in the URL.
 * docs/product/slices/ACA-002-S01-filter-menu.md, ACA-002-S02-chips-with-counts.md. Read-only.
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
    await page.getByRole('button', { name: /^Filtros/ }).click();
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
    await expect(chip(page, /^Sin docente, 1 curso$/)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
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

  const chip = (page: Page, name: RegExp | string) => page.getByRole('button', { name });

  test('area chips with counts narrow the list @FR-ACA-002.5', async ({ page }) => {
    const { math, science } = data.courseFilters.areas;
    await expect(chip(page, /^Todas, 3 cursos$/)).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, new RegExp(`^${math}, 1 curso$`))).toBeVisible();
    await expect(chip(page, new RegExp(`^${science}, 1 curso$`))).toBeVisible();
    await expect(chip(page, /^Otras, 1 curso$/)).toBeVisible();

    await chip(page, new RegExp(`^${math}, 1 curso$`)).click();
    await expect(chip(page, new RegExp(`^${math}, 1 curso$`))).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, MATH)).toBeVisible();
    await expect(row(page, SCIENCE)).toHaveCount(0);
    await expect(row(page, HISTORY)).toHaveCount(0);
    // The pressed chip is the only sign of the area; "Limpiar filtros" is there to undo it.
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();

    await chip(page, /^Otras, 1 curso$/).click();
    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, MATH)).toHaveCount(0);

    await chip(page, /^Todas, 3 cursos$/).click();
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toHaveCount(0);
    for (const name of [MATH, SCIENCE, HISTORY]) await expect(row(page, name)).toBeVisible();
  });

  test('setup gaps list the courses that need attention and toggle @FR-ACA-002.6', async ({ page }) => {
    const noTeacher = chip(page, /^Sin docente, 1 curso$/);
    const noStudents = chip(page, /^Sin estudiantes, 2 cursos$/);
    const noSchedule = chip(page, /^Sin horario, 1 curso$/);
    await expect(noTeacher).toBeVisible();
    await expect(noStudents).toBeVisible();
    await expect(noSchedule).toBeVisible();

    await noSchedule.click();
    await expect(noSchedule).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, MATH)).toHaveCount(0);
    await expect(row(page, SCIENCE)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
    // The quick chip is the only sign of the filter: no duplicate chip in the toolbar.
    await expect(page.getByRole('button', { name: /^Quitar filtro/ })).toHaveCount(0);

    await noSchedule.click();
    await expect(noSchedule).toHaveAttribute('aria-pressed', 'false');
    for (const name of [MATH, SCIENCE, HISTORY]) await expect(row(page, name)).toBeVisible();

    await noStudents.click();
    await expect(row(page, SCIENCE)).toBeVisible();
    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, MATH)).toHaveCount(0);

    // "Sin docente" is the teacher filter set to "none" (BR .5).
    await noTeacher.click();
    await expect(noTeacher).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, HISTORY)).toBeVisible();
    await expect(row(page, SCIENCE)).toHaveCount(0);
  });

  test('counts follow the other filters @FR-ACA-002.7', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: OTHER_GRADE });
    await closeMenu(page);

    // Only Historia (10°) is left: no area, no teacher, no students, no timetable.
    await expect(row(page, HISTORY)).toBeVisible();
    await expect(chip(page, /^Otras, 1 curso$/)).toBeVisible();
    await expect(chip(page, new RegExp(`^${data.courseFilters.areas.math}, `))).toHaveCount(0);
    await expect(chip(page, /^Sin estudiantes, 1 curso$/)).toBeVisible();
    await expect(chip(page, /^Sin horario, 1 curso$/)).toBeVisible();
  });

  test('the Estudiantes column counts and sorts @FR-ACA-002.8', async ({ page }) => {
    const students = (name: string) => row(page, name).getByRole('cell').nth(6);
    await expect(students(MATH)).toHaveText(String(data.relatedStudents.length));
    await expect(students(SCIENCE)).toHaveText('0');

    await page.getByRole('button', { name: 'Estudiantes', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: 'Estudiantes' })).toHaveAttribute('aria-sort', 'ascending');
    await expect(page.getByRole('row').nth(3)).toContainText(MATH);
    await page.getByRole('button', { name: 'Estudiantes', exact: true }).click();
    await expect(page.getByRole('row').nth(1)).toContainText(MATH);
  });
  test('reload keeps the view @FR-ACA-002.9', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: GRADE });
    await closeMenu(page);
    await page.getByRole('searchbox', { name: 'Buscar por nombre o código' }).fill('a');
    await page.getByRole('button', { name: 'Docente', exact: true }).click();
    await page.getByRole('button', { name: 'Docente', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: 'Docente' })).toHaveAttribute('aria-sort', 'descending');
    await expect(page).toHaveURL(/search=a/);
    await expect(page).toHaveURL(/orderBy=teacher/);
    await expect(page).toHaveURL(/orderDirection=desc/);
    await expect(page).toHaveURL(/degreeId=/);

    const url = page.url();
    await page.reload();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('searchbox', { name: 'Buscar por nombre o código' })).toHaveValue('a');
    await expect(page.getByRole('columnheader', { name: 'Docente' })).toHaveAttribute('aria-sort', 'descending');
    await expect(page.getByText(`Grado: ${GRADE}`, { exact: true })).toBeVisible();
    await expect(row(page, HISTORY)).toHaveCount(0);
  });

  test('default values stay out of the URL @FR-ACA-002.9', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: GRADE });
    await closeMenu(page);
    await expect(page).toHaveURL(/degreeId=/);

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(row(page, HISTORY)).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/courses$/);
  });

  test('Back undoes the last filter change @FR-ACA-002.9', async ({ page }) => {
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: GRADE });
    await closeMenu(page);
    await expect(page).toHaveURL(/degreeId=/);
    await openMenu(page);
    await pick(page, 'Docente', personas.teacher.firstName, new RegExp(personas.teacher.firstName));
    await closeMenu(page);
    await expect(page).toHaveURL(/teacherId=/);
    await expect(row(page, SCIENCE)).toHaveCount(0);

    await page.goBack();
    await expect(page).not.toHaveURL(/teacherId=/);
    await expect(page).toHaveURL(/degreeId=/);
    await expect(page.getByText(`Grado: ${GRADE}`, { exact: true })).toBeVisible();
    await expect(page.getByText(/^Docente: /)).toHaveCount(0);
    await expect(row(page, SCIENCE)).toBeVisible();
  });

  test('invalid values in the URL fall back @FR-ACA-002.9', async ({ page }) => {
    await page.goto('/admin/courses?orderBy=nope&pageSize=7&page=0');
    await expect(row(page, MATH)).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Nombre', exact: true })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    await expect(page).toHaveURL(/\/admin\/courses$/);
  });
});
