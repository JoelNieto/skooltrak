import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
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
 * ACA-004-S05 — scores and results.
 * docs/product/slices/ACA-004-S05-results.md
 *
 * The student of each language hands quizzes in; the teacher reads how the group did and publishes. A closing
 * time must be in the future when it is saved, so the tests close a group in the e2e database. The English
 * course has a second group with no students, which stays open while the student's closes.
 */
const TEXTS = {
  es: {
    start: 'Comenzar',
    handIn: 'Entregar',
    handedTitle: 'Quiz entregado',
    yourScore: 'Tu puntaje',
    later: 'Verás las respuestas correctas cuando el quiz cierre para todos los grupos',
    waiting: 'Tu docente publicará los resultados',
    score: (score: string) => `Puntaje: ${score}`,
    missed: 'No presentado',
    right: 'Correcta',
    wrong: 'Incorrecta',
    unanswered: 'Sin responder',
    results: 'Resultados',
    schedule: 'Programación',
    showAnswers: 'Mostrar las respuestas correctas',
    save: 'Guardar',
    quizSaved: 'Quiz guardado',
    of: (n: number, total: number) => `${n} de ${total}`,
    notStarted: 'Sin empezar',
    toBeGraded: 'Por calificar',
    correct: (percent: string) => `${percent} correctas`,
    notClosed: 'El grupo aún no ha cerrado',
    publish: 'Publicar resultados',
    published: 'Resultados publicados',
    withdraw: 'Retirar resultados',
    withdrawn: 'Resultados retirados',
    back: 'Volver a los resultados',
    change: (group: string) => `Cambiar horario de ${group}`,
    closes: 'Cierra',
    submit: 'Programar',
    reopenTitle: 'Respuestas ya visibles',
    reopen: 'Programar de todos modos',
    scheduled: 'Quiz programado',
  },
  en: {
    start: 'Start',
    handIn: 'Hand in',
    handedTitle: 'Quiz handed in',
    yourScore: 'Your score',
    later: 'You’ll see the right answers once the quiz has closed for every group',
    waiting: 'Your teacher will publish the results',
    score: (score: string) => `Score: ${score}`,
    missed: 'Not taken',
    right: 'Correct',
    wrong: 'Incorrect',
    unanswered: 'Not answered',
    results: 'Results',
    schedule: 'Schedule',
    showAnswers: 'Show the right answers',
    save: 'Save',
    quizSaved: 'Quiz saved',
    of: (n: number, total: number) => `${n} of ${total}`,
    notStarted: 'Not started',
    toBeGraded: 'To be graded',
    correct: (percent: string) => `${percent} correct`,
    notClosed: 'The group hasn’t closed yet',
    publish: 'Publish results',
    published: 'Results published',
    withdraw: 'Take back results',
    withdrawn: 'Results taken back',
    back: 'Back to results',
    change: (group: string) => `Change times for ${group}`,
    closes: 'Closes',
    submit: 'Schedule',
    reopenTitle: 'Answers already visible',
    reopen: 'Schedule anyway',
    scheduled: 'Quiz scheduled',
  },
};

const CLOSED = QUESTIONS.slice(0, 3);

/** Hands the quiz in as the student, through the API: the first right, the second wrong, the third left. */
async function handIn(request: APIRequestContext, language: Language, quizId: string, written = '') {
  const headers = { Authorization: `Bearer ${await bearer(request, PEOPLE[language].student)}` };
  const started = await request.post(`/api/v1/me/quizzes/${quizId}/attempt`, { headers, data: {} });
  expect(started.ok()).toBeTruthy();
  const { attempt, questions } = (await started.json()) as {
    attempt: { id: string };
    questions: { id: string; type: string; options: { id: string; text: string }[] }[];
  };
  const url = `/api/v1/me/quiz-attempts/${attempt.id}`;
  const option = (n: number, text: string) => questions[n].options.find((o) => o.text === text)?.id;
  const answers = [
    [questions[0].id, { optionIds: [option(0, 'Dos')] }],
    [questions[1].id, { optionIds: [option(1, 'Cinco')] }],
    ...(written ? [[questions[3].id, { optionIds: [], text: written }]] : []),
  ] as [string, object][];
  for (const [question, body] of answers) {
    expect((await request.put(`${url}/answers/${question}`, { headers, data: body })).ok()).toBeTruthy();
  }
  expect((await request.post(`${url}/submit`, { headers, data: {} })).ok()).toBeTruthy();
}

/** The student's group closed a minute ago; the other groups stay as they are. */
async function close(language: Language, quizId: string) {
  const { count } = await database((prisma) =>
    prisma.quizSchedule.updateMany({
      where: { quizId, classGroup: { name: PEOPLE[language].group } },
      data: { closesAt: new Date(Date.now() - 60_000) },
    }),
  );
  expect(count).toBe(1);
}

/** What the API answers the page from now on, to read what reached it. */
function answersTo(page: Page) {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/me/')) bodies.push(response.text().catch(() => ''));
  });
  return async () => (await Promise.all(bodies)).join('\n');
}

const score = (page: Page) => page.getByTestId('take-score');
const graded = (page: Page, n: number) => page.locator('app-quiz-graded-question').nth(n - 1);
const resultsTab = (page: Page, language: Language) => page.getByRole('tab', { name: TEXTS[language].results });

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const phone = width === 390;
    const { student, teacher, group } = PEOPLE[language];

    test.describe(`scores and results, ${language} at ${width}px`, () => {
      const titleOfThis = () => `Resultados ${language} ${width} ${test.info().testId}`;

      test.beforeEach(async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        await remove(request, language, titleOfThis());
      });
      test.afterEach(async ({ request }) => remove(request, language, titleOfThis()));

      test('reads the score at hand-in, without the right answers while a group can answer @FR-ACA-004.13 @FR-ACA-004.17', async ({
        page,
        request,
      }) => {
        const title = titleOfThis();
        const alsoFor = language === 'en' ? [data.englishStudent.otherGroup] : [];
        const id = await scheduledQuiz(request, language, { title, questions: CLOSED, alsoFor });
        await signIn(page, request, student);
        const received = answersTo(page);

        await page.goto(`/quizzes/${id}/take`);
        await page.getByRole('button', { name: t.start, exact: true }).click();
        await page.getByRole('radio', { name: 'Dos' }).check();
        await page.getByRole('checkbox', { name: 'Cinco' }).check();
        await page.getByTestId('take-hand-in').click();
        await page.getByRole('dialog').getByRole('button', { name: t.handIn, exact: true }).click();
        await expect(page.getByRole('heading', { level: 1, name: t.handedTitle })).toBeVisible();
        await expect(score(page)).toContainText(t.yourScore);
        await expect(score(page)).toContainText('1 / 4');
        await expect(score(page)).toContainText('25%');
        await expect(page.getByText(t.later)).toBeVisible();
        await expect(page.locator('app-quiz-graded-question')).toHaveCount(0);
        if (phone) await fits(page);

        // Their own group has closed; in the English course, the other one is still open.
        if (language === 'en') {
          await close(language, id);
          await page.reload();
          await expect(score(page)).toContainText('1 / 4');
          await expect(page.getByText(t.later)).toBeVisible();
          await expect(page.locator('app-quiz-graded-question')).toHaveCount(0);
        }
        await page.goto('/quizzes');
        await expect(
          page.getByTestId('student-quiz').filter({ hasText: title }).getByTestId('student-quiz-result'),
        ).toHaveText(t.score('1 / 4'));
        if (phone) await fits(page);
        const bodies = await received();
        expect(bodies).toContain('"status":"SCORED"');
        expect(bodies).not.toMatch(/isCorrect|"review"|"earned"/);
      });

      test('reviews each question once closed, and the teacher is warned before opening it again @FR-ACA-004.17', async ({
        page,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis(), questions: CLOSED });
        await handIn(request, language, id);
        await close(language, id);

        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(score(page)).toContainText('1 / 4');
        await expect(graded(page, 1).getByTestId('graded-verdict')).toHaveText(t.right);
        await expect(graded(page, 2).getByTestId('graded-verdict')).toHaveText(t.wrong);
        await expect(graded(page, 3).getByTestId('graded-verdict')).toHaveText(t.unanswered);
        await expect(graded(page, 2).getByTestId('graded-points')).toContainText('0 / 2');
        if (phone) await fits(page);

        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        const change = page.getByRole('button', { name: t.change(group), exact: true });
        await change.click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel(t.closes).fill('2099-01-12T09:00');
        await dialog.getByRole('button', { name: t.submit, exact: true }).click();
        await expect(dialog.getByTestId('schedule-reopens')).toContainText(t.reopenTitle);
        if (phone) await fits(page);
        await dialog.getByRole('button', { name: t.reopen, exact: true }).click();
        await expect(page.getByText(t.scheduled).last()).toBeVisible();
      });

      test('keeps the right answers to itself when the teacher turns them off @FR-ACA-004.17', async ({
        page,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis(), questions: CLOSED });
        await handIn(request, language, id);

        // Also on a quiz a student has started.
        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        const show = page.getByRole('checkbox', { name: t.showAnswers });
        await expect(show).toBeChecked();
        await show.uncheck();
        await page.getByRole('button', { name: t.save, exact: true }).click();
        await expect(page.getByText(t.quizSaved).last()).toBeVisible();
        await page.reload();
        await expect(show).not.toBeChecked();
        if (phone) {
          await fits(page);
          await tappable(page.getByTestId('quiz-show-answers').locator('label'));
        }
        await close(language, id);

        await signIn(page, request, student);
        const received = answersTo(page);
        await page.goto(`/quizzes/${id}/take`);
        await expect(score(page)).toContainText('1 / 4');
        await expect(page.getByText(t.later)).toHaveCount(0);
        await expect(page.locator('app-quiz-graded-question')).toHaveCount(0);
        expect(await received()).not.toMatch(/isCorrect|"review"/);
      });

      test('shows the teacher how the group did, and each attempt @FR-ACA-004.15 @FR-ACA-004.13', async ({
        page,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis() });
        await handIn(request, language, id, 'Porque se divide\nen dos');
        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}`);
        await resultsTab(page, language).click();

        const summary = page.getByTestId('results-summary');
        const rows = page.getByTestId('results-student');
        const handedIn = rows.filter({ has: page.getByRole('link') });
        await expect(handedIn).toHaveCount(1);
        const total = await rows.count();
        await expect(summary).toContainText(t.of(1, total));
        if (language === 'es') {
          await expect(rows.filter({ hasText: 'Beto' })).toContainText(t.notStarted);
          await expect(rows.filter({ hasText: 'Beto' }).getByRole('link')).toHaveCount(0);
        }
        const questions = page.getByTestId('results-question');
        await expect(questions.nth(0)).toContainText(t.correct('100%'));
        await expect(questions.nth(1)).toContainText(t.correct('0%'));
        // Its one answer waits to be graded.
        await expect(questions.nth(3)).toContainText(t.toBeGraded);
        await expect(page.getByTestId('results-publishing').getByRole('button', { name: t.publish })).toBeDisabled();
        if (phone) {
          await fits(page);
          await tappable(handedIn.getByRole('link'));
          await tappable(resultsTab(page, language));
        }

        await handedIn.getByRole('link').click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/attempts/`));
        await expect(page.getByTestId('graded-written')).toHaveText('Porque se divide\nen dos', {
          useInnerText: true,
        });
        await expect(graded(page, 2).getByTestId('graded-verdict')).toHaveText(t.wrong);
        if (phone) {
          await fits(page);
          await tappable(page.getByTestId('attempt-back'));
        }
        await page.getByRole('link', { name: t.back }).click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}\\?tab=results&group=`));
        await expect(page.getByTestId('results-summary')).toBeVisible();
      });

      test('publishes a written quiz once closed, and the student reads the score @FR-ACA-004.17', async ({
        page,
        request,
      }) => {
        const title = titleOfThis();
        const id = await scheduledQuiz(request, language, { title });
        // The written question is left blank: there is nothing to grade.
        await handIn(request, language, id);

        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(page.getByTestId('take-waiting')).toHaveText(t.waiting);
        await expect(score(page)).toHaveCount(0);

        await signIn(page, request, teacher);
        await page.goto(`/quizzes/${id}?tab=results`);
        const publishing = page.getByTestId('results-publishing');
        const publish = publishing.getByRole('button', { name: t.publish, exact: true });
        await expect(publishing).toContainText(t.notClosed);
        await expect(publish).toBeDisabled();

        await close(language, id);
        // Closed, it opens on the results.
        await page.goto(`/quizzes/${id}`);
        await expect(resultsTab(page, language)).toHaveAttribute('aria-selected', 'true');
        if (phone) {
          await fits(page);
          await tappable(publish);
        }
        await publish.click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: t.publish, exact: true }).click();
        await expect(publishing.getByRole('heading', { name: t.published })).toBeVisible();
        await expect(publishing.getByRole('button', { name: t.withdraw })).toHaveCount(0);

        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(score(page)).toContainText('1 / 5');
        await expect(graded(page, 4).getByTestId('graded-verdict')).toHaveText(t.unanswered);

        // Only the Spanish school has an administrator persona.
        if (language !== 'es') return;
        await signIn(page, request, personas.admin.email);
        await page.goto(`/quizzes/${id}?tab=results`);
        await publishing.getByRole('button', { name: t.withdraw, exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: t.withdraw, exact: true }).click();
        await expect(page.getByText(t.withdrawn).last()).toBeVisible();
        await expect(publish).toBeEnabled();

        await signIn(page, request, student);
        await page.goto(`/quizzes/${id}/take`);
        await expect(page.getByTestId('take-waiting')).toBeVisible();
      });

      test('says a quiz nobody took was missed @FR-ACA-004.17', async ({ page, request }) => {
        const title = titleOfThis();
        const id = await scheduledQuiz(request, language, { title });
        await close(language, id);
        await signIn(page, request, student);
        await page.goto('/quizzes');
        await expect(page.getByTestId('student-quiz').filter({ hasText: title })).toContainText(t.missed);
      });
    });
  }
}
