import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { removeColumns } from '../support/grades';

/**
 * ASM-002-S01: the teacher grade lock.
 * docs/product/slices/ASM-002-S01-teacher-grade-lock.md
 *
 * Seeded: the current period ("Periodo E2E") closes in 10 days, so with the default 5 grace days it
 * is "Abierto" until 15 days from now; "Periodo E2E vencido" ended 30 days ago and is "En revisión".
 * The clock cannot be moved here, so the deadline-day boundary is covered by the Nest unit tests.
 *
 * Runs in the `after` project: the admin creates a published column in the review period (and the
 * teacher's attempts to change it fail), then `afterAll` unpublishes and deletes it.
 */

test.describe.configure({ mode: 'serial' });

type Bearer = { Authorization: string };
type Book = {
  course: { id: string };
  periodId: string;
  canEdit: boolean;
  periods: { id: string; name: string; state: 'OPEN' | 'IN_REVIEW'; gradeDeadline: string }[];
  buckets: { id: string; columns: { id: string; title: string }[] }[];
  rows: { student: { id: string; firstName: string }; cells: { gradeId: string; score: number | null; updatedAt: string | null }[] }[];
};

const LOCKED = `El periodo ${data.reviewPeriod.name} ya no admite cambios. Pide a la administración que lo modifique.`;
const COLUMN = 'Examen vencido E2E';

async function bearerFor(request: APIRequestContext, email: string): Promise<Bearer> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function courseId(request: APIRequestContext, headers: Bearer) {
  const list = (await (
    await request.get('/api/v1/courses', { headers, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  const course = list.data.find((c) => c.name === data.courses.teacherOwn.name);
  if (!course) throw new Error('teacher course not seeded');
  return course.id;
}

async function book(request: APIRequestContext, headers: Bearer, id: string, periodId?: string) {
  const res = await request.get(`/api/v1/gradebook/${id}`, { headers, params: periodId ? { periodId } : {} });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as Book;
}

test.describe('Period lock @FR-ASM-002.1 @FR-ASM-002.2 @FR-ASM-002.3', () => {
  let teacher: Bearer;
  let admin: Bearer;
  let id: string;
  let reviewId: string;
  let columnId: string | undefined;

  test.beforeAll(async ({ request }) => {
    teacher = await bearerFor(request, personas.teacher.email);
    admin = await bearerFor(request, personas.admin.email);
    id = await courseId(request, teacher);
    const current = await book(request, teacher, id);
    const review = current.periods.find((p) => p.name === data.reviewPeriod.name);
    if (!review) throw new Error('review period not seeded');
    reviewId = review.id;
  });

  test.afterAll(async ({ request }) => {
    await removeColumns(request, [columnId]);
  });

  test.describe('teacher UI', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('an open period shows "Abierto" and its deadline, and can be graded @FR-ASM-002.1', async ({ page, request }) => {
      const current = await book(request, teacher, id);
      const open = current.periods.find((p) => p.id === current.periodId);
      expect(open?.state).toBe('OPEN');
      expect(current.canEdit).toBe(true);

      await page.goto(`/courses/${id}`);
      await page.getByRole('tab', { name: 'Libro de calificaciones' }).click();
      await expect(page.getByTestId('period-state')).toHaveText('Abierto');
      await expect(page.getByTestId('period-deadline')).toHaveText(/^Puedes calificar hasta el \d{1,2} de \p{L}+$/u);
      await expect(page.getByRole('button', { name: 'Nueva calificación' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Guardar borrador' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Publicar calificaciones' })).toBeVisible();
    });

    test('a period in review is read-only for the teacher, who can still export @FR-ASM-002.2 @BR-ASM-002.2', async ({ page }) => {
      await page.goto(`/courses/${id}`);
      await page.getByRole('tab', { name: 'Libro de calificaciones' }).click();
      await page.getByLabel('Periodo').selectOption(reviewId);

      await expect(page.getByTestId('period-state')).toHaveText('En revisión');
      await expect(page.getByTestId('period-deadline')).toHaveCount(0);
      await expect(page.getByText('Periodo en revisión: solo la administración puede modificar calificaciones')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Nueva calificación' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Guardar borrador' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Publicar calificaciones' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeVisible();
    });
  });

  test('the API refuses every teacher write in a period in review with 409, and 403 wins for others @BR-ASM-002.2', async ({
    request,
  }) => {
    // The admin may create a published column there (FR-ASM-002.3).
    const open = await book(request, admin, id);
    const bucketId = open.buckets[0].id;
    const created = await request.post('/api/v1/grades', {
      headers: admin,
      data: { title: COLUMN, courseId: id, bucketId, periodId: reviewId, date: new Date().toISOString(), published: true },
    });
    expect(created.ok()).toBeTruthy();
    columnId = ((await created.json()) as { id: string }).id;

    const review = await book(request, teacher, id, reviewId);
    expect(review.canEdit).toBe(false);
    expect(review.periods.find((p) => p.id === reviewId)?.state).toBe('IN_REVIEW');
    const ana = review.rows[0];
    // A new column already has an empty row per enrolled student (with its `updatedAt`): send the real
    // one, so only the lock can refuse the save.
    const anaCell = (b: Book) => b.rows.find((r) => r.student.id === ana.student.id)?.cells.find((c) => c.gradeId === columnId);
    const before = anaCell(review);
    expect(before).toBeTruthy();
    expect(before?.score).toBeNull();
    const cell = { gradeId: columnId, studentId: ana.student.id, score: 4, updatedAt: before?.updatedAt };

    const attempts = {
      cells: await request.put(`/api/v1/gradebook/${id}/cells`, { headers: teacher, data: { periodId: reviewId, cells: [cell] } }),
      publish: await request.post(`/api/v1/gradebook/${id}/publish`, { headers: teacher, data: { gradeIds: [columnId] } }),
      createGrade: await request.post('/api/v1/grades', {
        headers: teacher,
        data: { title: 'Otra', courseId: id, bucketId, periodId: reviewId, date: new Date().toISOString() },
      }),
      patchGrade: await request.patch('/api/v1/grades', { headers: teacher, data: { id: columnId, title: 'Cambio' } }),
      deleteGrade: await request.delete(`/api/v1/grades/${columnId}`, { headers: teacher }),
      createCell: await request.post('/api/v1/student-grades', {
        headers: teacher,
        data: { gradeId: columnId, studentId: ana.student.id, score: 4 },
      }),
    };
    for (const [name, res] of Object.entries(attempts)) {
      expect(res.status(), name).toBe(409);
      expect(((await res.json()) as { message: string }).message, name).toBe(LOCKED);
    }

    // Nothing was saved: the student's cell is as it was before the attempts.
    const after = await book(request, admin, id, reviewId);
    expect(after.buckets.flatMap((b) => b.columns).map((c) => c.title)).toEqual([COLUMN]);
    expect(anaCell(after)).toEqual(before);
    expect(anaCell(after)).toHaveProperty('score', null);

    // A teacher of another course gets 403, not 409.
    const other = await bearerFor(request, personas.otherTeacher.email);
    const refused = await request.put(`/api/v1/gradebook/${id}/cells`, { headers: other, data: { periodId: reviewId, cells: [cell] } });
    expect(refused.status()).toBe(403);
  });

  test('the admin corrects a published score in review, with a reason @FR-ASM-002.3', async ({ request }) => {
    expect(columnId).toBeTruthy();
    const review = await book(request, admin, id, reviewId);
    expect(review.canEdit).toBe(true);
    const row = review.rows[0];
    const res = await request.put(`/api/v1/gradebook/${id}/cells`, {
      headers: admin,
      data: {
        periodId: reviewId,
        reason: 'Corrección de la administración',
        cells: [{ gradeId: columnId, studentId: row.student.id, score: 3, updatedAt: row.cells[0].updatedAt }],
      },
    });
    expect(res.ok()).toBeTruthy();
    const { cells } = (await res.json()) as { cells: { studentGradeId: string; score: number }[] };
    expect(cells[0].score).toBe(3);

    // A first save of a published cell writes a revision (BR-ASM-001.8).
    const history = await request.get(`/api/v1/gradebook/cells/${cells[0].studentGradeId}/history`, { headers: admin });
    expect(history.ok()).toBeTruthy();
    const { revisions } = (await history.json()) as { revisions: { reason: string }[] };
    expect(revisions.map((r) => r.reason)).toEqual(['Corrección de la administración']);
  });
});
