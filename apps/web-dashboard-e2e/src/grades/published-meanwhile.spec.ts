import { APIRequestContext, expect, test } from '@playwright/test';
import { database, fits, signIn } from '../quizzes/quiz-helpers';
import { headersOf, makeSchool, removeSchools, School } from '../quizzes/quiz-school';

/**
 * ASM-001 BR .8: a column published elsewhere while the teacher is typing. Each test makes a school of its
 * own (see `quizzes/quiz-school.ts`) and removes it.
 */
const TITLE = 'Parcial';
const MESSAGE =
  'Se publicó una calificación mientras escribías. Guarda de nuevo e indica el motivo del cambio.';
const REASON = 'Faltaba un punto';

test.use({ storageState: { cookies: [], origins: [] } });

/** A draft column where Ana has a 3, and the way to publish it as if from somewhere else. */
async function draftColumn(request: APIRequestContext, school: School) {
  const headers = await headersOf(request, school.teacher);
  const url = `/api/v1/gradebook/${school.courseId}`;
  const { periodId } = (await (await request.get(url, { headers })).json()) as { periodId: string };
  const { id: bucketId } = await database((prisma) =>
    prisma.gradeBucket.findFirstOrThrow({ where: { courseId: school.courseId } }),
  );
  const made = await request.post('/api/v1/grades', {
    headers,
    data: { title: TITLE, courseId: school.courseId, bucketId, periodId, date: new Date().toISOString(), published: false },
  });
  expect(made.ok()).toBeTruthy();
  const { id } = (await made.json()) as { id: string };
  const cell = await database((prisma) =>
    prisma.studentGrade.findFirstOrThrow({ where: { gradeId: id, student: { firstName: 'Ana' } } }),
  );
  const saved = await request.put(`${url}/cells`, {
    headers,
    data: {
      periodId,
      cells: [{ gradeId: id, studentId: cell.studentId, score: 3, updatedAt: cell.updatedAt.toISOString() }],
    },
  });
  expect(saved.ok()).toBeTruthy();
  const publish = async () =>
    expect((await request.post(`${url}/publish`, { headers, data: { gradeIds: [id] } })).ok()).toBeTruthy();
  return { id, publish };
}

for (const width of [1280, 390]) {
  test.describe(`a column published while the teacher types, at ${width}px`, () => {
    const tag = () => test.info().testId;

    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await removeSchools(tag());
    });
    test.afterEach(async () => removeSchools(tag()));

    test('keeps the typed score in the gradebook and asks for the reason on the next save @BR-ASM-001.8', async ({
      page,
      request,
    }) => {
      const school = await makeSchool('es', tag());
      const { publish } = await draftColumn(request, school);
      await signIn(page, request, school.teacher);
      await page.goto(`/courses/${school.courseId}`);
      const cell = page.getByRole('textbox', { name: `Ana Notas, ${TITLE}` });
      await expect(cell).toHaveValue('3');

      await publish();
      await cell.fill('4');
      const save = page.getByRole('button', { name: 'Guardar borrador' });
      await save.click();
      await expect(page.getByRole('alert').filter({ hasText: MESSAGE })).toBeVisible();
      await expect(cell).toHaveValue('4');
      await expect(page.getByRole('columnheader', { name: TITLE }).getByText('Borrador')).toHaveCount(0);
      if (width === 390) await fits(page);

      await save.click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: /Motivo del cambio/ }).fill(REASON);
      await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page.getByText('Guardado', { exact: true })).toBeVisible();

      await cell.focus();
      const history = page.getByRole('list', { name: 'Historial de cambios' });
      await expect(history).toContainText('3 → 4');
      await expect(history).toContainText(REASON);
    });

    test('shows the reason field in the score dialog of the grade page @BR-ASM-001.8', async ({ page, request }) => {
      const school = await makeSchool('es', tag());
      const { id, publish } = await draftColumn(request, school);
      await signIn(page, request, school.teacher);
      await page.goto(`/grades/${id}`);
      await page.getByRole('row', { name: /Ana Notas/ }).getByRole('cell').nth(1).click();
      const dialog = page.getByRole('dialog');
      const score = dialog.getByRole('spinbutton', { name: 'Calificacion' });
      await expect(score).toHaveValue('3');
      const reason = dialog.getByRole('textbox', { name: /Motivo del cambio/ });
      await expect(reason).toHaveCount(0);

      await publish();
      await score.fill('4');
      await dialog.getByRole('button', { name: 'Guardar' }).click();
      await expect(page.getByText(MESSAGE)).toBeVisible();
      await expect(score).toHaveValue('4');
      await reason.fill(REASON);
      await dialog.getByRole('button', { name: 'Guardar' }).click();
      await expect(dialog).toHaveCount(0);

      const revisions = await database((prisma) =>
        prisma.studentGradeRevision.findMany({ where: { studentGrade: { gradeId: id } } }),
      );
      expect(revisions.map((r) => [Number(r.previousScore), Number(r.score), r.reason])).toEqual([[3, 4, REASON]]);
    });
  });
}
