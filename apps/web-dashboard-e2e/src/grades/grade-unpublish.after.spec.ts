import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { removeColumns } from '../support/grades';

/**
 * ASM-001 BR .9: a published grade isn't deleted by anyone; an admin unpublishes it, then deletes it.
 *
 * Makes a published column "Despublicar E2E" in `teacher`'s course and deletes it from its page. Runs in the
 * `after` project, as the other specs that add columns there do.
 */
test.describe.configure({ mode: 'serial' });

const TITLE = 'Despublicar E2E';
const REFUSAL =
  'Esta calificación está publicada: no se puede eliminar. Pide a un administrador que la despublique primero';

async function bearerFor(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let columnId: string | undefined;
let courseId: string;

test.beforeAll(async ({ request }) => {
  const headers = await bearerFor(request, personas.teacher.email);
  const list = (await (
    await request.get('/api/v1/courses', { headers, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  courseId = list.data.find((c) => c.name === data.courses.teacherOwn.name)?.id as string;
  const book = (await (await request.get(`/api/v1/gradebook/${courseId}`, { headers })).json()) as {
    periodId: string;
    buckets: { id: string }[];
  };
  const res = await request.post('/api/v1/grades', {
    headers,
    data: { title: TITLE, courseId, bucketId: book.buckets[0].id, periodId: book.periodId, date: new Date().toISOString(), published: true },
  });
  expect(res.ok()).toBeTruthy();
  columnId = ((await res.json()) as { id: string }).id;
});

// Only when a test failed before deleting it.
test.afterAll(async ({ request }) => {
  await removeColumns(request, [columnId]);
});

test.describe('the teacher', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('has no way to delete a published grade, and the API refuses it @BR-ASM-001.9', async ({ page, request }) => {
    await page.goto(`/grades/${columnId}`);
    const header = page.getByTestId('grade-header');
    await expect(header.getByText('Publicada')).toBeVisible();
    await expect(header.getByRole('button')).toHaveCount(0);

    const headers = await bearerFor(request, personas.teacher.email);
    const refused = await request.delete(`/api/v1/grades/${columnId}`, { headers });
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toBe(REFUSAL);
  });
});

test.describe('an English-speaking admin', () => {
  const fx = data.englishGradebook;

  // Only opens the menu of the English gradebook's published column.
  test('is offered to unpublish it, not to delete it @BR-ASM-001.9', async ({ page, request }) => {
    const headers = await bearerFor(request, fx.admin.email);
    const list = (await (
      await request.get('/api/v1/courses', { headers, params: { search: fx.course.name, pageSize: 10 } })
    ).json()) as { data: { id: string; name: string }[] };
    const course = list.data.find((c) => c.name === fx.course.name);
    const columns = (await (await request.get(`/api/v1/grades/by-course/${course?.id}`, { headers })).json()) as {
      id: string;
      title: string;
    }[];
    const published = columns.find((c) => c.title === fx.columns.published);
    expect(published, 'English gradebook not seeded').toBeTruthy();

    await page.goto('/login');
    await page.evaluate((token) => localStorage.setItem('access_token', token), headers.Authorization.slice('Bearer '.length));
    await page.goto(`/grades/${published?.id}`);
    await page.getByRole('button', { name: 'More actions' }).click();
    await expect(page.getByRole('menuitem', { name: 'Unpublish' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Delete' })).toHaveCount(0);
  });
});

test.describe('the admin', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('unpublishes it from its page, then deletes it @BR-ASM-001.9', async ({ page, request }) => {
    await page.goto(`/grades/${columnId}`);
    const header = page.getByTestId('grade-header');
    const dialog = page.getByRole('dialog');

    await header.getByRole('button', { name: 'Más acciones' }).click();
    await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Despublicar' }).click();
    await expect(dialog).toContainText('Los estudiantes y sus familias dejarán de verla.');
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Calificación despublicada')).toBeVisible();
    await expect(header.getByRole('button', { name: 'Publicar' })).toBeVisible();

    await header.getByRole('button', { name: 'Más acciones' }).click();
    await page.getByRole('menuitem', { name: 'Eliminar' }).click();
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Calificación eliminada correctamente')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/courses/${courseId}$`));

    const headers = await bearerFor(request, personas.admin.email);
    expect((await request.get(`/api/v1/grades/${columnId}`, { headers })).status()).toBe(404);
    columnId = undefined;
  });
});
