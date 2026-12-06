import { expect, Page, test } from '@playwright/test';
import { data, storageStatePath } from '../support/fixtures';

/**
 * ACA-002-S04: the staff list on /courses filters like /admin/courses. Admins get the full set,
 * teachers the subset (BR-ACA-002.12). Read-only.
 * docs/product/slices/ACA-002-S04-staff-courses-filters.md
 *
 * `teacher` owns Matemáticas 7° (area "Exactas", the grade `finance.degree`); the course list is
 * scoped to it. Seen by the admin: Matemáticas 7°, Ciencias 8° and Historia 10° (no teacher).
 */
const MATH = data.courses.teacherOwn.name;
const SCIENCE = data.courses.otherTeachers.name;
const HISTORY = data.courseFilters.course.name;
const GRADE = data.finance.degree;
const AREA = data.courseFilters.areas.math;

/** A course card's title (the homeroom section's cards use h3). */
const card = (page: Page, name: string) => page.getByRole('heading', { level: 2, name });
const chip = (page: Page, name: RegExp | string) => page.getByRole('button', { name });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Filtros' });
const openMenu = async (page: Page) => {
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await expect(menu(page)).toBeVisible();
};
const closeMenu = async (page: Page) => {
  await menu(page).getByRole('button', { name: 'Listo' }).click();
  await expect(menu(page)).toBeHidden();
};

test.describe('Staff course filters: admin', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('the admin gets the full set and "Sin docente" narrows the cards @FR-ACA-002.10', async ({ page }) => {
    await page.goto('/courses');
    for (const name of [MATH, SCIENCE, HISTORY]) await expect(card(page, name)).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Buscar por nombre o código' })).toBeVisible();

    await openMenu(page);
    for (const label of ['Grado', 'Plan de estudios']) await expect(menu(page).getByLabel(label)).toBeVisible();
    await expect(menu(page).getByRole('combobox', { name: 'Asignatura' })).toBeVisible();
    await expect(menu(page).getByRole('combobox', { name: 'Docente' })).toBeVisible();
    await closeMenu(page);

    await expect(chip(page, /^Todas, 3 cursos$/)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Necesitan atención' })).toBeVisible();

    await chip(page, /^Sin docente, 1 curso$/).click();
    await expect(card(page, HISTORY)).toBeVisible();
    await expect(card(page, MATH)).toHaveCount(0);
    await expect(card(page, SCIENCE)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
  });

  test('a filter with no match shows "Sin resultados" and clears @FR-ACA-002.10', async ({ page }) => {
    await page.goto('/courses');
    await expect(card(page, MATH)).toBeVisible();
    await page.getByRole('searchbox', { name: 'Buscar por nombre o código' }).fill('zzz-no-course');
    await expect(page.getByText('Sin resultados')).toBeVisible();
    await page.getByRole('button', { name: 'Limpiar filtros' }).first().click();
    await expect(card(page, MATH)).toBeVisible();
  });

  test('reload keeps the grade and the page size @FR-ACA-002.9', async ({ page }) => {
    // The e2e school has fewer courses than the smallest page, so the page size stands for the page
    // here; `page` itself is covered by the table query's own tests.
    await page.goto('/courses?pageSize=24');
    await expect(card(page, MATH)).toBeVisible();
    await openMenu(page);
    await menu(page).getByLabel('Grado').selectOption({ label: GRADE });
    await closeMenu(page);
    await expect(card(page, HISTORY)).toHaveCount(0);
    await expect(page).toHaveURL(/degreeId=/);
    await expect(page).toHaveURL(/pageSize=24/);

    await page.reload();
    await expect(page).toHaveURL(/degreeId=/);
    await expect(page).toHaveURL(/pageSize=24/);
    await expect(page.getByText(`Grado: ${GRADE}`, { exact: true })).toBeVisible();
    await expect(card(page, MATH)).toBeVisible();
    await expect(card(page, HISTORY)).toHaveCount(0);
  });
});

test.describe('Staff course filters: teacher', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('the teacher gets the subset: no Docente, no "Necesitan atención" @FR-ACA-002.11', async ({ page }) => {
    await page.goto('/courses');
    await expect(card(page, MATH)).toBeVisible();
    await expect(card(page, HISTORY)).toHaveCount(0);

    await openMenu(page);
    await expect(menu(page).getByLabel('Grado')).toBeVisible();
    await expect(menu(page).getByLabel('Plan de estudios')).toBeVisible();
    await expect(menu(page).getByRole('combobox', { name: 'Asignatura' })).toBeVisible();
    await expect(menu(page).getByRole('combobox', { name: 'Docente' })).toHaveCount(0);
    await closeMenu(page);

    await expect(page.getByRole('group', { name: 'Necesitan atención' })).toHaveCount(0);
    await expect(chip(page, /^Sin docente/)).toHaveCount(0);
    await expect(chip(page, /^Sin estudiantes/)).toHaveCount(0);
  });

  test("the area chips count the teacher's own courses and narrow them @FR-ACA-002.11", async ({ page }) => {
    await page.goto('/courses');
    await expect(chip(page, /^Todas, 1 curso$/)).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, new RegExp(`^${AREA}, 1 curso$`))).toBeVisible();
    // Naturales is Ciencias', a colleague's course: not counted.
    await expect(chip(page, new RegExp(`^${data.courseFilters.areas.science},`))).toHaveCount(0);

    await chip(page, new RegExp(`^${AREA}, 1 curso$`)).click();
    await expect(card(page, MATH)).toBeVisible();
    await chip(page, /^Todas, 1 curso$/).click();
    await expect(card(page, MATH)).toBeVisible();
  });

  test('Cursos de {grupo} is not filtered @FR-ACA-002.11', async ({ page }) => {
    await page.goto('/courses');
    await expect(card(page, MATH)).toBeVisible();
    const section = page.getByRole('region', { name: `Cursos de ${data.classGroups.homeroomOnly}` });
    const had = await section.count();

    // A search that matches nothing of their own: the section stays as it was.
    await page.getByRole('searchbox', { name: 'Buscar por nombre o código' }).fill('zzz-no-course');
    await expect(page.getByText('Sin resultados')).toBeVisible();
    await expect(section).toHaveCount(had);
  });

  test('admin-only keys in the URL are ignored for a teacher @FR-ACA-002.11', async ({ page }) => {
    const sent: string[] = [];
    page.on('request', (req) => {
      if (/\/api\/v1\/courses(\/facets)?\?/.test(req.url())) sent.push(req.url());
    });
    await page.goto('/courses?teacherId=none&needs=no-students');
    // Both would empty the list (Matemáticas has a teacher and students).
    await expect(card(page, MATH)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toHaveCount(0);
    expect(sent.length).toBeGreaterThan(0);
    for (const url of sent) expect(url).not.toMatch(/teacherId|needs/);
  });
});
