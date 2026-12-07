import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * ACA-003-S01: every assignment has a key (course code + number), shown with its title and
 * opened at `/assignments/{key}` for anyone who may see it. Read-only: uses the seeded keys in
 * `data.assignmentKeys`. Creating assignments is in assignment-keys.after.spec.ts.
 *
 * Ana (`student`) is in `teacher`'s course; `outsider` is in the 8° group only. Another
 * organization's key is refused in the Nest unit tests (the e2e database has one organization).
 */

const { project, overdue } = data.assignmentKeys;
const TITLE = data.assignment.title;
const NOT_FOUND = 'Asignación no encontrada';

async function bearer(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

test.describe('Key shown and copied @FR-ACA-003.2', () => {
  test.use({ storageState: storageStatePath('teacher'), permissions: ['clipboard-read', 'clipboard-write'] });

  test('the assignment page shows the key above the title, and Copiar clave copies it', async ({ page }) => {
    await page.goto(`/assignments/${project}`);
    const heading = page.getByRole('heading', { level: 1, name: TITLE });
    await expect(heading).toBeVisible();
    const chip = page.getByLabel('Clave de la asignación');
    await expect(chip).toHaveText(project);
    // Above the title: the chip sits higher on the page than the heading.
    const [chipBox, headingBox] = [await chip.boundingBox(), await heading.boundingBox()];
    expect(chipBox!.y).toBeLessThan(headingBox!.y);

    await page.getByRole('button', { name: 'Copiar clave' }).click();
    await expect(page.getByText('Clave copiada')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(project);
  });

  test('the Asignaciones list shows the key before the title', async ({ page }) => {
    await page.goto('/assignments');
    const row = page.getByRole('row').filter({ hasText: TITLE });
    await expect(row.first()).toContainText(project);
    await expect(row.first()).toContainText(new RegExp(`${project}\\s*${TITLE}`));
  });
});

test.describe('Course page shows keys @FR-ACA-003.2', () => {
  test.use({ storageState: storageStatePath('student') });

  test('Resumen and Asignaciones list the key before the title', async ({ page, request }) => {
    const teacher = await bearer(request, personas.teacher.email);
    const list = (await (
      await request.get('/api/v1/courses', { headers: teacher, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
    ).json()) as { data: { id: string; name: string }[] };
    const id = list.data.find((c) => c.name === data.courses.teacherOwn.name)?.id as string;

    await page.goto(`/courses/${id}`);
    await expect(page.getByRole('region', { name: 'Próximas entregas' })).toContainText(overdue);
    await page.getByRole('tab', { name: /Asignaciones/ }).click();
    const past = page.getByRole('region', { name: 'Pasadas' });
    await expect(past.getByRole('link', { name: new RegExp(data.studentWork.overdue.title) })).toContainText(overdue);
  });
});

test.describe('Open by key @FR-ACA-003.3', () => {
  test.describe('a student of the course', () => {
    test.use({ storageState: storageStatePath('student') });

    test('opens /assignments/{key lower case}', async ({ page }) => {
      await page.goto(`/assignments/${project.toLowerCase()}`);
      await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
      await expect(page.getByLabel('Clave de la asignación')).toHaveText(project);
    });

    test('GET /v1/assignments/by-key/:key resolves it, case-insensitively', async ({ request }) => {
      const headers = await bearer(request, personas.student.email);
      const res = await request.get(`/api/v1/assignments/by-key/${project.toLowerCase()}`, { headers });
      expect(res.status()).toBe(200);
      expect(await res.json()).toMatchObject({ key: project, title: TITLE });
    });
  });

  test.describe('a student with no group in the course', () => {
    test.use({ storageState: storageStatePath('outsider') });

    test('sees "Asignación no encontrada"', async ({ page }) => {
      await page.goto(`/assignments/${project}`);
      await expect(page.getByText(NOT_FOUND)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: TITLE })).toHaveCount(0);
    });

    test('GET /v1/assignments/by-key/:key answers 404, like a key that does not exist', async ({ request }) => {
      const headers = await bearer(request, personas.outsider.email);
      for (const key of [project, 'NOPE-99']) {
        const res = await request.get(`/api/v1/assignments/by-key/${key}`, { headers });
        expect(res.status()).toBe(404);
        expect(await res.json()).toMatchObject({ message: NOT_FOUND });
      }
    });
  });
});
