import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { removeColumns } from '../support/grades';

/**
 * ASM-002-S02: admins close and reopen a period.
 * docs/product/slices/ASM-002-S02-close-and-reopen-periods.md
 *
 * Seeded (see `data.closablePeriod`): "Periodo E2E cierre" ended 10 days ago, so with the default 5
 * grace days it is "En revisión"; "Periodo E2E" is in progress ("Abierto"). The suite closes and
 * reopens the first and changes the school's grace days; `afterAll` puts both back (reopened, 5 days)
 * and deletes the column it created, so no other spec sees a closed period.
 *
 * Not covered here: a custom role holding CLOSE_PERIODS and an admin of another organization (no such
 * personas are seeded); the Nest unit tests cover both (periods/period-closure.spec.ts).
 */

test.describe.configure({ mode: 'serial' });

type Bearer = { Authorization: string };
type Row = { id: string; name: string; state: 'OPEN' | 'IN_REVIEW' | 'CLOSED'; closedAt: string | null; closedBy: { name: string } | null };
type Book = {
  periodId: string;
  canEdit: boolean;
  periods: { id: string; name: string; state: string; closedAt: string | null }[];
  buckets: { id: string; columns: { id: string }[] }[];
  rows: { student: { id: string }; cells: { gradeId: string; score: number | null; updatedAt: string | null }[] }[];
};

const CLOSABLE = data.closablePeriod.name;
const CLOSED = `El periodo ${CLOSABLE} está cerrado`;
const LOCKED = `El periodo ${CLOSABLE} ya no admite cambios. Pide a la administración que lo modifique.`;
const REASON = 'Corrección de nota de Ana';
const COLUMN = 'Examen cierre E2E';
const DATE_TEXT = /\d{1,2} de \p{L}+/u;
/** The whole text is `pattern`. Playwright does not trim for a regex, and templates may pad the text with spaces. */
const wholeText = (pattern: string) => new RegExp(`^\\s*${pattern}\\s*$`, 'u');

async function bearerFor(request: APIRequestContext, email: string): Promise<Bearer> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function book(request: APIRequestContext, headers: Bearer, courseId: string, periodId?: string) {
  const res = await request.get(`/api/v1/gradebook/${courseId}`, { headers, params: periodId ? { periodId } : {} });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as Book;
}

/** Opens the school page on its Periodos tab and returns the row of one period. */
async function periodRow(page: Page, schoolId: string, name: string) {
  await page.goto(`/schools/${schoolId}`);
  await page.getByRole('tab', { name: 'Periodos' }).click();
  return page.getByRole('row').filter({ hasText: name });
}

async function chooseAction(page: Page, row: ReturnType<Page['getByRole']>, name: string, action: string) {
  await row.getByRole('button', { name: `Acciones para ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test.describe('Close and reopen a period', () => {
  let admin: Bearer;
  let teacher: Bearer;
  let schoolId: string;
  let year: number;
  let periodId: string;
  let inProgressId: string;
  let courseId: string;
  let columnId: string;

  const closeUrl = (id: string) => `/api/v1/periods/schools/${schoolId}/${id}/close`;
  const reopenUrl = (id: string) => `/api/v1/periods/schools/${schoolId}/${id}/reopen`;
  const setGraceDays = (request: APIRequestContext, days: number) =>
    request.patch('/api/v1/schools', { headers: admin, data: { id: schoolId, gradeGraceDays: days } });
  async function periodsOf(request: APIRequestContext) {
    const res = await request.get(`/api/v1/periods/schools/${schoolId}`, { headers: admin, params: { year: String(year) } });
    expect(res.ok()).toBeTruthy();
    return ((await res.json()) as { periods: Row[] }).periods;
  }

  test.beforeAll(async ({ request }) => {
    admin = await bearerFor(request, personas.admin.email);
    teacher = await bearerFor(request, personas.teacher.email);
    year = new Date().getFullYear();
    const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as { id: string; name: string }[];
    schoolId = schools.find((s) => s.name === data.school)?.id ?? '';
    expect(schoolId).not.toBe('');

    const periods = await periodsOf(request);
    periodId = periods.find((p) => p.name === CLOSABLE)?.id ?? '';
    inProgressId = periods.find((p) => p.name === data.period.name)?.id ?? '';
    expect(periodId).not.toBe('');
    expect(inProgressId).not.toBe('');
    // A run that failed half-way may have left the period closed or the grace days changed.
    await request.post(reopenUrl(periodId), { headers: admin, data: { reason: 'Restablecer datos de prueba' } });
    await setGraceDays(request, 5);

    const list = (await (
      await request.get('/api/v1/courses', { headers: teacher, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
    ).json()) as { data: { id: string; name: string }[] };
    courseId = list.data.find((c) => c.name === data.courses.teacherOwn.name)?.id ?? '';
    expect(courseId).not.toBe('');

    // The admin may create a column in a period in review; the rest of the suite writes to it.
    const current = await book(request, admin, courseId);
    const created = await request.post('/api/v1/grades', {
      headers: admin,
      data: { title: COLUMN, courseId, bucketId: current.buckets[0].id, periodId, date: new Date().toISOString(), published: true },
    });
    expect(created.ok()).toBeTruthy();
    columnId = ((await created.json()) as { id: string }).id;
  });

  test.afterAll(async ({ request }) => {
    await request.post(reopenUrl(periodId), { headers: admin, data: { reason: 'Restablecer datos de prueba' } });
    await setGraceDays(request, 5);
    await removeColumns(request, [columnId]);
  });

  test.describe('admin UI', () => {
    test.use({ storageState: storageStatePath('admin') });

    test('the Periodos tab shows each period state and the grading deadline @FR-ASM-002.5', async ({ page }) => {
      const ended = await periodRow(page, schoolId, CLOSABLE);
      await expect(ended.getByTestId('period-state')).toHaveText('En revisión');
      await expect(ended.getByTestId('period-deadline')).toHaveText(wholeText(`Plazo para calificar: ${DATE_TEXT.source}`));
      const current = page.getByRole('row').filter({ hasText: data.period.name }).filter({ hasNotText: 'vencido' }).filter({ hasNotText: 'cierre' });
      await expect(current.getByTestId('period-state')).toHaveText('Abierto');
    });

    test('closes the ended period after a confirmation @FR-ASM-002.7 @BR-ASM-002.3', async ({ page }) => {
      const row = await periodRow(page, schoolId, CLOSABLE);
      await chooseAction(page, row, CLOSABLE, 'Cerrar periodo');
      const dialog = page.getByRole('dialog').filter({ hasText: 'Cerrar periodo' });
      await expect(dialog).toContainText(CLOSABLE);
      await dialog.getByRole('button', { name: 'Cerrar periodo' }).click();

      await expect(row.getByTestId('period-state')).toHaveText('Cerrado');
      await expect(row.getByTestId('period-closed-by')).toHaveText(
        wholeText(`Cerrado por ${personas.admin.firstName} ${personas.admin.lastName} el ${DATE_TEXT.source}`),
      );
      await expect(row.getByTestId('period-deadline')).toHaveCount(0);
    });
  });

  test('a period in progress cannot be closed, and only holders of CLOSE_PERIODS may close @FR-ASM-002.7 @BR-ASM-002.3 @BR-ASM-002.13', async ({
    request,
  }) => {
    const early = await request.post(closeUrl(inProgressId), { headers: admin });
    expect(early.status()).toBe(409);
    expect(((await early.json()) as { message: string }).message).toBe(`El periodo ${data.period.name} aún no ha terminado`);

    // A teacher gets 403, for close, reopen and history.
    expect((await request.post(closeUrl(periodId), { headers: teacher })).status()).toBe(403);
    expect((await request.post(reopenUrl(periodId), { headers: teacher, data: { reason: REASON } })).status()).toBe(403);
    expect((await request.get(`/api/v1/periods/schools/${schoolId}/${periodId}/history`, { headers: teacher })).status()).toBe(403);
  });

  test('a closed period cannot be closed again @FR-ASM-002.7', async ({ request }) => {
    const again = await request.post(closeUrl(periodId), { headers: admin });
    expect(again.status()).toBe(409);
    expect(((await again.json()) as { message: string }).message).toBe(`El periodo ${CLOSABLE} ya está cerrado`);
  });

  test.describe('teacher UI', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('the teacher sees "Cerrado", the banner and a read-only gradebook @FR-ASM-002.7 @BR-ASM-002.3', async ({ page, request }) => {
      const closed = await book(request, teacher, courseId, periodId);
      expect(closed.canEdit).toBe(false);
      expect(closed.periods.find((p) => p.id === periodId)).toMatchObject({ state: 'CLOSED', closedAt: expect.any(String) });

      await page.goto(`/courses/${courseId}`);
      await page.getByRole('tab', { name: 'Libro de calificaciones' }).click();
      await page.getByLabel('Periodo').selectOption(periodId);
      await expect(page.getByTestId('period-state')).toHaveText('Cerrado');
      await expect(page.getByTestId('period-closed-banner')).toHaveText(wholeText(`Periodo cerrado el ${DATE_TEXT.source}`));
      await expect(page.getByRole('button', { name: 'Nueva calificación' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Guardar borrador' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeVisible();
    });
  });

  test('the admin cannot change grades of a closed period either: 409 on cells, publish and unpublish @FR-ASM-002.7 @BR-ASM-002.3', async ({
    request,
  }) => {
    const closed = await book(request, admin, courseId, periodId);
    expect(closed.canEdit).toBe(false);
    const row = closed.rows[0];
    // The column already has a blank cell per student (ACA-001 BR .15): send its real `updatedAt`.
    const before = row.cells[0];
    expect(before.score).toBeNull();
    const cell = { gradeId: columnId, studentId: row.student.id, score: 4, updatedAt: before.updatedAt };

    const attempts = {
      cells: await request.put(`/api/v1/gradebook/${courseId}/cells`, { headers: admin, data: { periodId, cells: [cell] } }),
      publish: await request.post(`/api/v1/gradebook/${courseId}/publish`, { headers: admin, data: { gradeIds: [columnId] } }),
      unpublish: await request.patch('/api/v1/grades', { headers: admin, data: { id: columnId, published: false } }),
      createGrade: await request.post('/api/v1/grades', {
        headers: admin,
        data: { title: 'Otra', courseId, bucketId: closed.buckets[0]?.id, periodId, date: new Date().toISOString() },
      }),
      deleteGrade: await request.delete(`/api/v1/grades/${columnId}`, { headers: admin }),
      createCell: await request.post('/api/v1/student-grades', {
        headers: admin,
        data: { gradeId: columnId, studentId: row.student.id, score: 4 },
      }),
    };
    for (const [name, res] of Object.entries(attempts)) {
      expect(res.status(), name).toBe(409);
      expect(((await res.json()) as { message: string }).message, name).toBe(CLOSED);
    }
    // Nothing was saved.
    expect((await book(request, admin, courseId, periodId)).rows[0].cells[0]).toEqual(before);
  });

  test.describe('admin UI, reopening', () => {
    test.use({ storageState: storageStatePath('admin') });

    test('a reason shorter than 3 characters is refused by the API with 400 @FR-ASM-002.8 @BR-ASM-002.8', async ({ request }) => {
      const res = await request.post(reopenUrl(periodId), { headers: admin, data: { reason: 'ok' } });
      expect(res.status()).toBe(400);
      expect(JSON.stringify(await res.json())).toContain('Indica el motivo (entre 3 y 300 caracteres)');
      expect((await periodsOf(request)).find((p) => p.id === periodId)?.state).toBe('CLOSED');
    });

    test('reopens with a reason: the period is "En revisión" again and the history lists both @FR-ASM-002.8 @BR-ASM-002.8', async ({
      page,
    }) => {
      const row = await periodRow(page, schoolId, CLOSABLE);
      await chooseAction(page, row, CLOSABLE, 'Reabrir periodo');
      const dialog = page.getByRole('dialog').filter({ hasText: 'Reabrir' });
      await dialog.getByLabel('Motivo').fill('ok');
      await expect(dialog.getByRole('button', { name: 'Reabrir periodo' })).toBeDisabled();
      await dialog.getByLabel('Motivo').fill(REASON);
      await dialog.getByRole('button', { name: 'Reabrir periodo' }).click();
      await expect(row.getByTestId('period-state')).toHaveText('En revisión');

      await chooseAction(page, row, CLOSABLE, 'Historial');
      const events = page.getByTestId('period-history-event');
      await expect(events).toHaveCount(2);
      // Newest first: the reopen with its reason, then the close.
      await expect(events.nth(0)).toContainText('Reabierto');
      await expect(events.nth(0)).toContainText(REASON);
      await expect(events.nth(0)).toContainText(`${personas.admin.firstName} ${personas.admin.lastName}`);
      await expect(events.nth(1)).toContainText('Cerrado');
      await expect(events.nth(1)).toContainText(`${personas.admin.firstName} ${personas.admin.lastName}`);
    });

    test('a period that is not closed cannot be reopened @FR-ASM-002.8', async ({ request }) => {
      const res = await request.post(reopenUrl(periodId), { headers: admin, data: { reason: REASON } });
      expect(res.status()).toBe(409);
      expect(((await res.json()) as { message: string }).message).toBe(`El periodo ${CLOSABLE} no está cerrado`);
    });
  });

  test.describe('grace days', () => {
    test.use({ storageState: storageStatePath('admin') });

    test('the admin changes the days teachers have after a period ends @FR-ASM-002.4', async ({ page, request }) => {
      // 15 days: the period that ended 10 days ago is "Abierto" again, with a deadline 5 days ahead.
      await page.goto(`/schools/${schoolId}`);
      await page.getByRole('tab', { name: 'Periodos' }).click();
      const field = page.getByLabel('Días para calificar después del cierre del periodo');
      await expect(field).toHaveValue('5');
      await field.fill('15');
      await page.getByRole('button', { name: 'Guardar', exact: true }).click();
      const row = page.getByRole('row').filter({ hasText: CLOSABLE });
      await expect(row.getByTestId('period-state')).toHaveText('Abierto');

      // 0 days: it is "En revisión" and its teacher cannot save grades.
      expect((await setGraceDays(request, 0)).ok()).toBeTruthy();
      expect((await periodsOf(request)).find((p) => p.id === periodId)?.state).toBe('IN_REVIEW');
      const review = await book(request, teacher, courseId, periodId);
      expect(review.canEdit).toBe(false);
      const cell = { gradeId: columnId, studentId: review.rows[0].student.id, score: 4, updatedAt: null };
      const saved = await request.put(`/api/v1/gradebook/${courseId}/cells`, { headers: teacher, data: { periodId, cells: [cell] } });
      expect(saved.status()).toBe(409);
      expect(((await saved.json()) as { message: string }).message).toBe(LOCKED);

      // Out of range: 400.
      for (const days of [-1, 61]) {
        const bad = await setGraceDays(request, days);
        expect(bad.status()).toBe(400);
        expect(JSON.stringify(await bad.json())).toContain('Los días deben estar entre 0 y 60');
      }
    });
  });
});
