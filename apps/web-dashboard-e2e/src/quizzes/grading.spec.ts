import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { personas } from '../support/fixtures';
import {
  bearer,
  database,
  fits,
  Language,
  PEOPLE,
  QUESTIONS,
  remove,
  scheduledQuiz,
  signIn,
  tappable,
} from './quiz-helpers';

/**
 * ACA-004-S06 — grading written answers, changing points and correcting the answer key.
 * docs/product/slices/ACA-004-S06-grade-answers.md
 *
 * The student of each language hands quizzes in through the API. A second student's attempt is written in the
 * e2e database, which the API grades when the teacher reads it. A closing time must be in the future when it
 * is saved, so the tests close a group there too.
 */
const TEXTS = {
  es: {
    grade: 'Calificar respuestas',
    review: 'Revisar respuestas escritas',
    all: 'Todos los puntos',
    points: /^Puntos \(de 0 a/,
    comment: 'Comentario para el estudiante',
    saveNext: 'Guardar y seguir',
    done: (group: string) => `Calificaste todas las respuestas de ${group}`,
    back: 'Volver a los resultados',
    publish: 'Publicar resultados',
    published: 'Resultados publicados',
    teacherComment: 'Comentario de tu docente',
    written: 'Tus respuestas escritas',
    teacherSees: 'Tu docente verá tus respuestas.',
    change: 'Cambiar puntos de la pregunta 1',
    reason: 'Motivo del cambio',
    needsReason: 'Escribe el motivo del cambio, entre 3 y 300 caracteres',
    save: 'Guardar',
    history: 'Historial de cambios',
    saved: 'Calificación guardada',
    fix: 'Cambiar la respuesta correcta de la pregunta 1',
    continue: 'Continuar',
    effect: 'Cambian los puntos de 1 respuesta: 1 baja',
    regrade: 'Cambiar y volver a calificar',
    fixed: 'Respuesta correcta cambiada',
    name: 'Título',
    quizSaved: 'Quiz guardado',
    changed: 'Otra persona cambió esta respuesta: ahora tiene 2 puntos',
    schedule: 'Programación',
    secondQuestion: 'Pregunta 2',
  },
  en: {
    grade: 'Grade answers',
    review: 'Review written answers',
    all: 'Full points',
    points: /^Points \(0 to/,
    comment: 'Comment for the student',
    saveNext: 'Save and continue',
    done: (group: string) => `You’ve graded every answer of ${group}`,
    back: 'Back to results',
    publish: 'Publish results',
    published: 'Results published',
    teacherComment: 'Your teacher’s comment',
    written: 'Your written answers',
    teacherSees: 'Your teacher will see your answers.',
    change: 'Change points of question 1',
    reason: 'Reason for the change',
    needsReason: 'Give the reason for the change, between 3 and 300 characters',
    save: 'Save',
    history: 'Change history',
    saved: 'Grade saved',
    fix: 'Change the right answer to question 1',
    continue: 'Continue',
    effect: 'The points of 1 answer change: 1 goes down',
    regrade: 'Change and grade again',
    fixed: 'Right answer changed',
    name: 'Title',
    quizSaved: 'Quiz saved',
    changed: 'Someone else changed this answer: it now has 2 points',
    schedule: 'Schedule',
    secondQuestion: 'Question 2',
  },
};

const CLOSED = QUESTIONS.slice(0, 3);
const WRITTEN = [
  QUESTIONS[0],
  { type: 'TEXT', question: '<p>Explica por qué.</p>', points: 3, options: [] },
  { type: 'TEXT', question: '<p>Da un ejemplo.</p>', points: 2, options: [] },
];
/** Marks the students a test makes, to remove them. */
const TEMPORARY = 'e2e-grading-';
const LONG = `Porque se divide en dos partes iguales\n${'yotrapalabramuylarga'.repeat(8)}`;

/** Hands the quiz in as the student: the first option of the first question and the written answers. */
async function handIn(request: APIRequestContext, language: Language, quizId: string, written: string[] = []) {
  const headers = { Authorization: `Bearer ${await bearer(request, PEOPLE[language].student)}` };
  const started = await request.post(`/api/v1/me/quizzes/${quizId}/attempt`, { headers, data: {} });
  expect(started.ok()).toBeTruthy();
  const { attempt, questions } = (await started.json()) as {
    attempt: { id: string };
    questions: { id: string; type: string; options: { id: string; text: string }[] }[];
  };
  const url = `/api/v1/me/quiz-attempts/${attempt.id}`;
  const answers: [string, object][] = [
    [questions[0].id, { optionIds: [questions[0].options.find((o) => o.text === 'Dos')?.id] }],
    ...questions
      .filter((q) => q.type === 'TEXT')
      .slice(0, written.length)
      .map((q, i): [string, object] => [q.id, { optionIds: [], text: written[i] }]),
  ];
  for (const [question, data] of answers) {
    expect((await request.put(`${url}/answers/${question}`, { headers, data })).ok()).toBeTruthy();
  }
  expect((await request.post(`${url}/submit`, { headers, data: {} })).ok()).toBeTruthy();
  return attempt.id;
}

/** Another student of the school who handed in the written answers, after the first by name or before. */
async function alsoHandedIn(language: Language, quizId: string, written: string[]) {
  return database(async (prisma) => {
    const { teacher, group, student } = PEOPLE[language];
    const quiz = await prisma.quiz.findUniqueOrThrow({
      where: { id: quizId },
      include: { schedules: true, questions: { where: { type: 'TEXT' }, orderBy: { position: 'asc' } } },
    });
    const elsewhere = {
      organizationId: quiz.organizationId,
      OR: [{ userId: null }, { user: { email: { notIn: [student, teacher] } } }],
      classGroup: { name: group },
    };
    let other = await prisma.student.findFirst({ where: elsewhere, orderBy: { firstName: 'desc' } });
    // The English group is seeded with one student: a second one for as long as the test.
    if (!other) {
      const own = await prisma.student.findFirstOrThrow({ where: { user: { email: student } } });
      const { organizationId, schoolId, classGroupId, birthDate, gender, householdId } = own;
      other = await prisma.student.create({
        data: {
          firstName: 'Zoe',
          fatherName: 'Grading',
          documentId: `${TEMPORARY}${quizId}`,
          studentCode: `${TEMPORARY}${quizId}`,
          ...{ organizationId, schoolId, classGroupId, birthDate, gender, householdId },
        },
      });
    }
    const now = new Date();
    await prisma.quizAttempt.create({
      data: {
        quizId,
        scheduleId: quiz.schedules[0].id,
        studentId: other.id,
        startedAt: now,
        deadlineAt: now,
        submittedAt: now,
        answers: { create: written.map((text, i) => ({ questionId: quiz.questions[i].id, text })) },
      },
    });
    return `${other.firstName} ${other.fatherName}`;
  });
}

async function close(quizId: string) {
  await database((prisma) =>
    prisma.quizSchedule.updateMany({ where: { quizId }, data: { closesAt: new Date(Date.now() - 60_000) } }),
  );
}

const answerName = (page: Page) => page.getByTestId('grade-answer').getByRole('heading', { level: 2 });
const graded = (page: Page, n: number) => page.locator('app-quiz-graded-question').nth(n - 1);
const score = (page: Page) => page.getByTestId('take-score');

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const phone = width === 390;
    const { student, teacher, group } = PEOPLE[language];

    test.describe(`grading, ${language} at ${width}px`, () => {
      const titleOfThis = () => `Calificar ${language} ${width} ${test.info().testId}`;

      test.beforeEach(async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        await remove(request, language, titleOfThis());
      });
      test.afterEach(async ({ request }) => {
        const made = await database((prisma) =>
          prisma.quiz.findMany({ where: { title: { startsWith: titleOfThis() } }, select: { id: true } }),
        );
        await remove(request, language, titleOfThis());
        await database((prisma) =>
          prisma.student.deleteMany({ where: { documentId: { in: made.map((q) => `${TEMPORARY}${q.id}`) } } }),
        );
      });

      test('grades a group’s answers one after another, publishes, and the student reads them @FR-ACA-004.14 @FR-ACA-004.16', async ({
        page,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis(), questions: WRITTEN });
        await handIn(request, language, id, [LONG, 'La mitad de una naranja']);
        const other = await alsoHandedIn(language, id, ['No sé', 'Un pan']);
        await close(id);

        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}?tab=results`);
        const publishing = page.getByTestId('results-publishing');
        const toGrade = publishing.getByRole('link', { name: t.grade });
        if (phone) await tappable(toGrade);
        await toGrade.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/grade\\?group=.+&question=.+&student=`));
        await expect(answerName(page)).toBeVisible();
        const first = (await answerName(page).textContent())?.trim() as string;
        const address = page.url();
        const points = page.getByRole('textbox', { name: t.points });
        const comment = page.getByRole('textbox', { name: t.comment });
        const save = page.getByRole('button', { name: t.saveNext });
        if (phone) {
          await fits(page);
          await tappable(save);
          await tappable(page.getByRole('button', { name: t.all }));
        }
        // Reloading keeps the place.
        await page.reload();
        await expect(answerName(page)).toHaveText(first);
        expect(page.url()).toBe(address);

        await points.fill('9');
        await points.press('Enter');
        await expect(points).toHaveAttribute('aria-invalid', 'true');
        await points.fill('2,5');
        await comment.fill(`Bien, ${first}`);
        await points.press('Enter');
        await expect(answerName(page)).not.toHaveText(first);
        await expect(answerName(page)).toBeFocused();
        const second = (await answerName(page).textContent())?.trim() as string;
        expect([first, second]).toContain(other);
        await points.fill('1');
        await comment.fill(`Bien, ${second}`);
        await save.click();
        // The next question, and its two answers.
        for (let i = 0; i < 2; i++) {
          await expect(page.getByTestId('grade-question')).toContainText('Da un ejemplo.');
          const name = (await answerName(page).textContent())?.trim() as string;
          await page.getByRole('button', { name: t.all }).click();
          await save.click();
          if (i === 0) await expect(answerName(page)).not.toHaveText(name);
        }
        const done = page.getByTestId('grade-done');
        await expect(done.getByRole('heading', { name: t.done(group) })).toBeVisible();
        if (phone) await fits(page);
        await done.getByRole('link', { name: t.back }).click();

        await expect(publishing.getByRole('link', { name: t.review })).toBeVisible();
        await publishing.getByRole('button', { name: t.publish, exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: t.publish, exact: true }).click();
        await expect(publishing.getByRole('heading', { name: t.published })).toBeVisible();

        // The student: 1 for the closed one, their points of the first question and 2 of the second.
        const own = first === other ? second : first;
        const earned = first === other ? 1 : 2.5;
        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(score(page)).toContainText(`${3 + earned} / 6`);
        await expect(graded(page, 2)).toContainText(`${earned} / 3`);
        await expect(graded(page, 2)).toContainText(t.teacherComment);
        await expect(graded(page, 2)).toContainText(`Bien, ${own}`);
        if (phone) await fits(page);

        // With the right answers off, their written answers still come back.
        const headers = { Authorization: `Bearer ${await bearer(request, teacher)}` };
        const off = await request.patch(`/api/v1/quizzes/${id}`, { headers, data: { showAnswers: false } });
        expect(off.ok()).toBeTruthy();
        await page.reload();
        const written = page.getByTestId('take-written');
        await expect(written.getByRole('heading', { name: t.written })).toBeVisible();
        await expect(written.locator('app-quiz-graded-question')).toHaveCount(2);
        await expect(written.getByRole('heading', { name: t.secondQuestion })).toBeVisible();
        await expect(written).toContainText(`Bien, ${own}`);
        await expect(page.getByText(t.teacherSees)).toHaveCount(0);
        if (phone) await fits(page);
      });

      test('changes an automatic score the student has seen, with a reason and its history @FR-ACA-004.16', async ({
        page,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis(), questions: CLOSED });
        const attempt = await handIn(request, language, id);

        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}/attempts/${attempt}`);
        const change = page.getByRole('button', { name: t.change });
        if (phone) await tappable(change);
        await change.click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('textbox', { name: t.points }).fill('0,5');
        await dialog.getByRole('button', { name: t.save, exact: true }).click();
        await expect(dialog.getByText(t.needsReason)).toBeVisible();
        await dialog.getByRole('textbox', { name: t.reason }).fill('Faltó justificar');
        if (phone) await fits(page);
        await dialog.getByRole('button', { name: t.save, exact: true }).click();
        await expect(page.getByText(t.saved).last()).toBeVisible();
        await expect(page.getByTestId('attempt-score')).toContainText('0.5 / 4');
        await expect(graded(page, 1).getByTestId('graded-by-hand')).toBeVisible();
        const history = graded(page, 1).getByTestId('graded-history');
        await expect(history.getByText('Faltó justificar')).toBeHidden();
        await history.getByText(t.history).click();
        await expect(history).toContainText(`1 → 0.5`);
        await expect(history).toContainText('Faltó justificar');
        if (phone) await fits(page);

        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(score(page)).toContainText('0.5 / 4');
        await expect(page.getByText(t.history)).toHaveCount(0);
        await expect(page.getByText('Faltó justificar')).toHaveCount(0);
      });

      test('corrects a wrong answer key and grades again @FR-ACA-004.16', async ({ page, request }) => {
        const title = titleOfThis();
        const id = await scheduledQuiz(request, language, { title, questions: CLOSED });
        await handIn(request, language, id);

        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}?tab=questions`);
        const fix = page.getByRole('button', { name: t.fix });
        if (phone) {
          await fits(page);
          await tappable(fix);
        }
        const name = page.getByRole('textbox', { name: t.name });
        await name.fill(`${title} (2)`);
        await fix.click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('radio', { name: 'Dos' })).toBeChecked();
        await dialog.getByRole('radio', { name: 'Tres' }).check();
        await dialog.getByRole('button', { name: t.continue }).click();
        await expect(dialog).toContainText(t.effect);
        await dialog.getByRole('textbox', { name: t.reason }).fill('Marqué la que no era');
        if (phone) await fits(page);
        await dialog.getByRole('button', { name: t.regrade }).click();
        await expect(page.getByText(t.fixed).last()).toBeVisible();
        await expect(name).toHaveValue(`${title} (2)`);

        // A later save keeps the new key.
        await page.getByRole('button', { name: t.save, exact: true }).click();
        await expect(page.getByText(t.quizSaved).last()).toBeVisible();
        await page.reload();
        await expect(name).toHaveValue(`${title} (2)`);
        await fix.click();
        await expect(dialog.getByRole('radio', { name: 'Tres' })).toBeChecked();

        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(score(page)).toContainText('0 / 4');
      });

      test('tells the second of two people what the answer has now @FR-ACA-004.14', async ({ page, request }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis(), questions: WRITTEN });
        await handIn(request, language, id, ['Porque sí']);

        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}/grade`);
        const points = page.getByRole('textbox', { name: t.points });
        await points.fill('1');

        // Meanwhile, someone else: the administrator of the school, or the teacher from another device.
        const other = language === 'es' ? personas.admin.email : teacher;
        const headers = { Authorization: `Bearer ${await bearer(request, other)}` };
        const read = await request.get(`/api/v1/quizzes/${id}/to-grade`, { headers });
        const [answer] = ((await read.json()) as { answers: { id: string; version: string }[] }).answers;
        const saved = await request.patch(`/api/v1/quiz-answers/${answer.id}`, {
          headers,
          data: { points: 2, version: answer.version },
        });
        expect(saved.ok()).toBeTruthy();

        const save = page.getByRole('button', { name: t.saveNext });
        await save.click();
        await expect(page.getByTestId('score-changed')).toContainText(t.changed);
        await expect(points).toHaveValue('1');
        if (phone) await fits(page);
        await save.click();
        // Nothing was waiting before this save, so it stays on the answer.
        await expect(page.getByText(t.saved).last()).toBeVisible();
        await expect(page.getByTestId('grade-done')).toHaveCount(0);
        const after = await request.get(`/api/v1/quizzes/${id}/to-grade`, { headers });
        expect(((await after.json()) as { answers: { points: number }[] }).answers[0].points).toBe(1);
      });
    });
  }
}
