import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * ACA-003-S01: a new assignment gets the next key of its course code, also when two are created at
 * once (BR-ACA-003.2). Creates assignments, so it runs after the read-only specs. The teacher
 * creates through the API (the form is covered elsewhere); the page is driven in the browser.
 */

type Bearer = { Authorization: string };
const SEEDED = Object.keys(data.assignmentKeys).length; // MATE2E7 has 4 of them
const PREFIX = data.courses.teacherOwn.code;

async function teacherBearer(request: APIRequestContext): Promise<Bearer> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas.teacher.email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function createAssignment(request: APIRequestContext, headers: Bearer, title: string) {
  const courses = (await (
    await request.get('/api/v1/courses', { headers, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string; teacherId?: string | null }[] };
  const course = courses.data.find((c) => c.name === data.courses.teacherOwn.name)!;
  const res = await request.post('/api/v1/assignments', {
    headers,
    data: {
      title,
      details: '',
      type: 'HOMEWORK',
      date: new Date().toISOString(),
      courseId: course.id,
      schoolId: 'ignored',
      requireSubmission: false,
      teacherId: course.teacherId,
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as { id: string; key: string; keyNumber: number };
}

test.describe('New assignments get keys @FR-ACA-003.1', () => {
  test.use({ storageState: storageStatePath('teacher'), permissions: ['clipboard-read', 'clipboard-write'] });

  test('the key follows the course code and keeps going; the teacher sees and copies it @FR-ACA-003.2', async ({ page, request }) => {
    const headers = await teacherBearer(request);
    const created = await createAssignment(request, headers, 'Guía 4: fracciones');
    expect(created.key).toMatch(new RegExp(`^${PREFIX}-\\d+$`));
    expect(created.keyNumber).toBeGreaterThan(SEEDED);

    await page.goto(`/assignments/${created.id}`);
    await expect(page.getByLabel('Clave de la asignación')).toHaveText(created.key);
    await page.getByRole('button', { name: 'Copiar clave' }).click();
    await expect(page.getByText('Clave copiada')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(created.key);

    // The key is the same by id and by key (any case), and does not change when the title does.
    const patched = await request.patch('/api/v1/assignments', { headers, data: { id: created.id, title: 'Guía 4 (revisada)' } });
    expect(patched.ok()).toBeTruthy();
    const byKey = await request.get(`/api/v1/assignments/by-key/${created.key.toLowerCase()}`, { headers });
    expect(byKey.status()).toBe(200);
    expect(await byKey.json()).toMatchObject({ id: created.id, key: created.key, title: 'Guía 4 (revisada)' });
  });

  test('two assignments created at the same time get different keys', async ({ request }) => {
    const headers = await teacherBearer(request);
    const [a, b] = await Promise.all([
      createAssignment(request, headers, 'Simultánea A'),
      createAssignment(request, headers, 'Simultánea B'),
    ]);
    expect(a.key).not.toBe(b.key);
    expect(Math.abs(a.keyNumber - b.keyNumber)).toBeGreaterThanOrEqual(1);
  });
});
