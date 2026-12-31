import { PrismaClient } from '@generated/prisma';
import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { e2eDatabaseUrl } from '../../scripts/e2e-env';
import { data, personas } from '../support/fixtures';
import { bearer, cleanUp, courseId, fits, signIn, tappable } from './quiz-helpers';

/**
 * ACA-004-S04 — a student takes a quiz.
 * docs/product/slices/ACA-004-S04-take-a-quiz.md
 *
 * `student` (Spanish) is in "7°A E2E", in the course of `teacher`; the English student is in "7°S", in the
 * course of the English teacher. Every test writes and schedules quizzes of its own through the API.
 *
 * A quiz with an attempt can't be deleted through the API (BR-ACA-004.6), so the attempts are removed in the
 * e2e database first. The same way makes a time run out: the shortest time limit is a minute and a closing
 * time is in whole minutes, so the test brings an attempt's deadline near in the database. The server and
 * the page then run as always: the next save brings the new deadline and the real clock reaches it.
 */
const english = data.englishStudent;

const TEXTS = {
  es: {
    open: 'Abiertos ahora',
    upcoming: 'Próximos',
    past: 'Anteriores',
    start: 'Comenzar',
    continue: 'Continuar',
    handedIn: 'Entregado',
    one: 'Solo tienes un intento.',
    saved: 'Guardado',
    offline: 'Sin conexión. Tus respuestas se guardarán cuando vuelva.',
    true: 'Verdadero',
    written: (n: number) => `Tu respuesta a la pregunta ${n}`,
    numberOf: (n: number, total: number) => `Pregunta ${n} de ${total}`,
    question: (n: number) => `Pregunta ${n}`,
    jump: (n: number, answered: boolean) => `Pregunta ${n}, ${answered ? 'respondida' : 'sin responder'}`,
    previous: 'Anterior',
    next: 'Siguiente',
    handIn: 'Entregar',
    summary: (n: number, total: number) => `Respondiste ${n} de ${total} preguntas`,
    handedTitle: 'Quiz entregado',
    timeRanOut: 'Se acabó el tiempo: se entregó lo que tenías guardado.',
    lastMinute: 'Queda menos de 1 minuto',
    back: 'Volver a los quizzes',
    notFound: 'Quiz no encontrado',
    schedule: 'Programación',
    layout: 'De una en una',
    save: 'Guardar',
    quizSaved: 'Quiz guardado',
  },
  en: {
    open: 'Open now',
    upcoming: 'Upcoming',
    past: 'Past',
    start: 'Start',
    continue: 'Continue',
    handedIn: 'Handed in',
    one: 'You only get one attempt.',
    saved: 'Saved',
    offline: 'No connection. Your answers will be saved when it’s back.',
    true: 'True',
    written: (n: number) => `Your answer to question ${n}`,
    numberOf: (n: number, total: number) => `Question ${n} of ${total}`,
    question: (n: number) => `Question ${n}`,
    jump: (n: number, answered: boolean) => `Question ${n}, ${answered ? 'answered' : 'not answered'}`,
    previous: 'Previous',
    next: 'Next',
    handIn: 'Hand in',
    summary: (n: number, total: number) => `You answered ${n} of ${total} questions`,
    handedTitle: 'Quiz handed in',
    timeRanOut: 'Time ran out, so what you had saved was handed in.',
    lastMinute: 'Less than 1 minute left',
    back: 'Back to quizzes',
    notFound: 'Quiz not found',
    schedule: 'Schedule',
    layout: 'One at a time',
    save: 'Save',
    quizSaved: 'Quiz saved',
  },
};

type Language = keyof typeof TEXTS;

const PEOPLE: Record<Language, { student: string; teacher: string; course: string; group: string }> = {
  es: {
    student: personas.student.email,
    teacher: personas.teacher.email,
    course: data.courses.teacherOwn.name,
    group: data.classGroups.related,
  },
  en: { student: english.email, teacher: english.teacher.email, course: english.course.name, group: english.group },
};

const choices = (...texts: string[]) => texts.map((option, i) => ({ option, isCorrect: i === 0 }));

/** One question of each type. */
const QUESTIONS = [
  { type: 'SINGLE_CHOICE', question: '<p>¿Cuánto es 1 + 1?</p>', points: 1, options: choices('Dos', 'Tres') },
  { type: 'MULTIPLE_CHOICE', question: '<p>¿Cuáles son pares?</p>', points: 2, options: choices('Cuatro', 'Cinco') },
  { type: 'TRUE_FALSE', question: '<p>El cero es par.</p>', points: 1, options: choices('TRUE', 'FALSE') },
  { type: 'TEXT', question: '<p>Explica por qué.</p>', points: 1, options: [] },
];

interface Wanted {
  title: string;
  opensAt?: string;
  oneAtATime?: boolean;
  timeLimitMinutes?: number | null;
}

/** Writes a quiz and schedules it for the student's group, as the teacher. Returns its id. */
async function scheduledQuiz(
  request: APIRequestContext,
  language: Language,
  { title, opensAt = '2020-01-12T08:00', oneAtATime = false, timeLimitMinutes = 30 }: Wanted,
) {
  const { teacher, course, group } = PEOPLE[language];
  const id = await courseId(request, teacher, course);
  const headers = { Authorization: `Bearer ${await bearer(request, teacher)}` };
  const created = await request.post('/api/v1/quizzes', {
    headers,
    data: { title, courseId: id, questions: QUESTIONS, oneAtATime, timeLimitMinutes },
  });
  expect(created.ok()).toBeTruthy();
  const quiz = (await created.json()) as { id: string; groups: { id: string; name: string }[] };
  const scheduled = await request.put(`/api/v1/quizzes/${quiz.id}/schedules`, {
    headers,
    data: {
      classGroupIds: [quiz.groups.find((each) => each.name === group)?.id],
      opensAt,
      closesAt: '2099-01-12T09:00',
    },
  });
  expect(scheduled.ok()).toBeTruthy();
  return quiz.id;
}

async function database<T>(run: (prisma: PrismaClient) => Promise<T>): Promise<T> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: e2eDatabaseUrl() }) });
  try {
    return await run(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

/** Removes the quizzes of a test, their attempts first. */
async function remove(request: APIRequestContext, language: Language, title: string) {
  await database((prisma) => prisma.quizAttempt.deleteMany({ where: { quiz: { title: { startsWith: title } } } }));
  await cleanUp(request, PEOPLE[language].teacher, title);
}

/** The attempt of a quiz ends this many seconds from now. */
async function endsIn(quizId: string, seconds: number) {
  const { count } = await database((prisma) =>
    prisma.quizAttempt.updateMany({ where: { quizId }, data: { deadlineAt: new Date(Date.now() + seconds * 1000) } }),
  );
  expect(count).toBe(1);
}

const saveState = (page: Page) => page.getByTestId('take-save-state');
const question = (page: Page, n: number) => page.getByTestId('paper-question').nth(n - 1);

async function start(page: Page, language: Language, id: string) {
  await page.goto(`/quizzes/${id}/take`);
  await page.getByRole('button', { name: TEXTS[language].start, exact: true }).click();
  await expect(page.getByTestId('take-bar')).toBeVisible();
}

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const phone = width === 390;

    test.describe(`taking a quiz, ${language} at ${width}px`, () => {
      // Apart from every other run of the same test, so that cleaning up never takes another's.
      const titleOfThis = () => `Tomar ${language} ${width} ${test.info().testId}`;

      test.beforeEach(async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        await remove(request, language, titleOfThis());
        await signIn(page, request, PEOPLE[language].student);
      });
      test.afterEach(async ({ request }) => remove(request, language, titleOfThis()));

      test('finds it, answers every type, keeps the answers and hands it in @FR-ACA-004.8 @FR-ACA-004.9 @FR-ACA-004.10 @FR-ACA-004.12', async ({
        page,
        request,
      }) => {
        const title = `${titleOfThis()} abierto`;
        const later = `${titleOfThis()} después`;
        const id = await scheduledQuiz(request, language, { title });
        const laterId = await scheduledQuiz(request, language, { title: later, opensAt: '2099-01-12T08:00' });

        await page.goto('/quizzes');
        const section = (name: string) => page.locator('section', { has: page.getByRole('heading', { name }) });
        await expect(section(t.open).getByRole('link', { name: title, exact: true })).toBeVisible();
        await expect(section(t.upcoming).getByRole('link', { name: later, exact: true })).toBeVisible();
        if (phone) await fits(page);

        // Not open yet: no way to start it.
        await page.goto(`/quizzes/${laterId}/take`);
        await expect(page.getByTestId('take-rules')).toContainText(t.one);
        await expect(page.getByRole('button', { name: t.start, exact: true })).toHaveCount(0);

        await page.goto('/quizzes');
        await page.getByRole('link', { name: `${t.start} ${title}` }).click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/take$`));
        // Nothing but the quiz on the page, and no question before starting.
        await expect(page.locator('#sidebar')).toHaveCount(0);
        await expect(page.getByTestId('take-rules')).toContainText(t.one);
        await expect(page.getByTestId('paper-question')).toHaveCount(0);
        const begin = page.getByRole('button', { name: t.start, exact: true });
        if (phone) {
          await fits(page);
          await tappable(begin);
        }
        await begin.click();
        await expect(page.getByTestId('take-clock')).toContainText(/(29:\d\d|30:00)/);

        await question(page, 1).getByRole('radio', { name: 'Dos' }).check();
        await question(page, 2).getByRole('checkbox', { name: 'Cuatro' }).check();
        await question(page, 2).getByRole('checkbox', { name: 'Cinco' }).check();
        await question(page, 4)
          .getByRole('textbox', { name: t.written(4) })
          .fill('Porque se divide en dos');
        await expect(saveState(page)).toContainText(t.saved);
        if (phone) {
          await fits(page);
          await tappable(page.getByTestId('take-hand-in'));
          await tappable(question(page, 1).locator('label').first());
        }

        await page.reload();
        await expect(question(page, 1).getByRole('radio', { name: 'Dos' })).toBeChecked();
        await expect(question(page, 2).getByRole('checkbox', { name: 'Cinco' })).toBeChecked();
        await expect(question(page, 4).getByRole('textbox')).toHaveValue('Porque se divide en dos');

        await page.goto('/quizzes');
        await expect(page.getByRole('link', { name: `${t.continue} ${title}` })).toBeVisible();
        await page.getByRole('link', { name: `${t.continue} ${title}` }).click();

        await page.getByTestId('take-hand-in').click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByTestId('submit-summary')).toHaveText(t.summary(3, 4));
        if (phone) await fits(page);
        await dialog.getByRole('button', { name: t.question(3), exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(question(page, 3)).toBeFocused();
        await question(page, 3).getByRole('radio', { name: t.true }).check();

        await page.getByTestId('take-hand-in').click();
        await expect(dialog.getByTestId('submit-summary')).toHaveText(t.summary(4, 4));
        await dialog.getByRole('button', { name: t.handIn, exact: true }).click();
        await expect(page.getByRole('heading', { level: 1, name: t.handedTitle })).toBeVisible();
        await expect(page.getByText(t.summary(4, 4))).toBeVisible();
        await expect(page.getByTestId('paper-question')).toHaveCount(0);
        if (phone) await fits(page);

        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: t.handedTitle })).toBeVisible();
        await page.getByRole('link', { name: t.back }).click();
        const card = section(t.past).getByTestId('student-quiz').filter({ hasText: title });
        await expect(card).toContainText(t.handedIn);
      });

      test('goes through one question at a time, as the teacher chose @FR-ACA-004.23 @FR-ACA-004.10', async ({
        page,
        request,
      }) => {
        const title = titleOfThis();
        const id = await scheduledQuiz(request, language, { title });

        await signIn(page, request, PEOPLE[language].teacher);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        await page.getByRole('radio', { name: t.layout }).check();
        await page.getByRole('button', { name: t.save, exact: true }).click();
        await expect(page.getByText(t.quizSaved).last()).toBeVisible();
        await signIn(page, request, PEOPLE[language].student);
        await start(page, language, id);

        const jump = (n: number, answered: boolean) =>
          page.getByRole('button', { name: t.jump(n, answered), exact: true });
        await expect(page.getByTestId('paper-question')).toHaveCount(1);
        await expect(question(page, 1)).toContainText(t.numberOf(1, 4));
        await expect(jump(1, false)).toHaveAttribute('aria-current', 'step');

        await question(page, 1).getByRole('radio', { name: 'Dos' }).check();
        await expect(jump(1, true)).toBeVisible();
        await page.getByRole('button', { name: t.next }).click();
        await expect(question(page, 1)).toContainText(t.numberOf(2, 4));
        await expect(question(page, 1)).toBeFocused();
        await jump(4, false).click();
        await expect(question(page, 1)).toContainText(t.numberOf(4, 4));
        await question(page, 1).getByRole('textbox').fill('De una en una');
        await page.getByRole('button', { name: t.previous }).click();
        await expect(question(page, 1)).toContainText(t.numberOf(3, 4));
        await expect(jump(4, true)).toBeVisible();
        await expect(saveState(page)).toContainText(t.saved);
        if (phone) {
          await fits(page);
          await tappable(jump(3, false));
          await tappable(page.getByRole('button', { name: t.next }));
        }

        await page.reload();
        await expect(question(page, 1).getByRole('radio', { name: 'Dos' })).toBeChecked();
        await jump(4, true).click();
        await expect(question(page, 1).getByRole('textbox')).toHaveValue('De una en una');
      });

      test('keeps the answers without a connection and saves them when it is back @FR-ACA-004.10', async ({
        page,
        context,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis() });
        await start(page, language, id);

        await context.setOffline(true);
        await question(page, 1).getByRole('radio', { name: 'Dos' }).check();
        await question(page, 4).getByRole('textbox').fill('Escrito sin conexión');
        await expect(saveState(page)).toContainText(t.offline);
        if (phone) await fits(page);

        await context.setOffline(false);
        await expect(saveState(page)).toContainText(t.saved, { timeout: 20_000 });
        await page.reload();
        await expect(question(page, 1).getByRole('radio', { name: 'Dos' })).toBeChecked();
        await expect(question(page, 4).getByRole('textbox')).toHaveValue('Escrito sin conexión');
      });

      test('hands in what was saved when the time runs out @FR-ACA-004.11 @FR-ACA-004.12', async ({
        page,
        request,
      }) => {
        const id = await scheduledQuiz(request, language, { title: titleOfThis() });
        await start(page, language, id);
        await question(page, 1).getByRole('radio', { name: 'Dos' }).check();
        await expect(saveState(page)).toContainText(t.saved);

        await endsIn(id, 15);
        // The answer to this save brings the new deadline to the page.
        await question(page, 2).getByRole('checkbox', { name: 'Cuatro' }).check();
        await expect(page.getByTestId('take-clock')).toContainText(/0:(0\d|1[0-5])/);
        await expect(page.getByTestId('take-time-announcement')).toHaveText(t.lastMinute);
        if (phone) await fits(page);

        await expect(page.getByRole('heading', { level: 1, name: t.handedTitle })).toBeVisible({ timeout: 40_000 });
        await expect(page.getByText(t.timeRanOut)).toBeVisible();
        await expect(page.getByText(t.summary(2, 4))).toBeVisible();
      });
    });
  }
}

test.describe('a student of another group', () => {
  const titleOfThis = () => `Otro grupo ${test.info().testId}`;

  test.afterEach(async ({ request }) => remove(request, 'es', titleOfThis()));

  test('neither sees the quiz nor opens it @FR-ACA-004.8 @BR-ACA-004.19', async ({ page, request }) => {
    const id = await scheduledQuiz(request, 'es', { title: titleOfThis() });
    await signIn(page, request, personas.outsider.email);

    await page.goto('/quizzes');
    await expect(page.getByText('Aún no tienes quizzes')).toBeVisible();
    await expect(page.getByText(titleOfThis())).toHaveCount(0);
    await page.goto(`/quizzes/${id}/take`);
    await expect(page.getByText(TEXTS.es.notFound)).toBeVisible();
  });
});
