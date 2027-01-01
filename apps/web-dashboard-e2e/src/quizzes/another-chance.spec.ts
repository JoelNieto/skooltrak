import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { fits, Language, signIn, tappable } from './quiz-helpers';
import { close, headersOf, makeQuiz, makeSchool, removeSchools } from './quiz-school';

/**
 * ACA-004-S09 — another chance or more time for one student.
 * docs/product/slices/ACA-004-S09-another-chance.md
 *
 * Each test makes a school of its own (see `quiz-school.ts`) and removes it. Its students are Ana, Beto and
 * Carla, all "Notas".
 */
const TEXTS = {
  es: {
    chance: 'Dar otra oportunidad a Carla Notas',
    chanceAna: 'Dar otra oportunidad a Ana Notas',
    time: 'Dar más tiempo a Carla Notas',
    changeChance: 'Cambiar la oportunidad de Carla Notas',
    changeTime: 'Cambiar el tiempo de Carla Notas',
    closes: 'Cierra para este estudiante',
    groupClosed: 'El grupo cerró',
    minutes: 'Minutos extra',
    reason: 'Motivo',
    save: 'Guardar',
    chanceSaved: 'Otra oportunidad guardada',
    timeSaved: 'Más tiempo guardado',
    chanceRemoved: 'Oportunidad quitada',
    remove: 'Quitar',
    ask: '¿Quitar esta oportunidad? El estudiante ya no podrá usarla.',
    until: 'Otra oportunidad hasta',
    missed: 'No presentado',
    extended: 'Tienes más tiempo',
    newChance: 'Otra oportunidad',
    gaveTime: 'Tu docente te dio más tiempo.',
    limit: (n: number) => `Tiempo límite: ${n} minutos`,
    minutesMore: (n: number) => `+${n} minutos`,
    notice: (title: string) => `Sin leer: Más tiempo para «${title}»`,
    noticeAgain: (title: string) => `Sin leer: Otra oportunidad: «${title}»`,
    start: 'Comenzar',
    startFor: (title: string) => `Comenzar ${title}`,
    handIn: 'Entregar',
    handed: 'Quiz entregado',
    counts: 'Tienes otra oportunidad. Este intento cuenta en lugar del anterior desde que lo comiences',
    previous: 'Puntaje anterior: 10 / 10',
    newAttempt: 'El intento nuevo cuenta en lugar del anterior desde que lo comience',
    answersWait: 'Nadie verá las respuestas correctas hasta que pase este cierre.',
    answersOut: 'Los estudiantes ya pudieron ver las respuestas correctas de este quiz.',
    attempt: (n: number) => `Intento ${n}`,
    superseded: 'Este intento ya no cuenta: el estudiante comenzó otro después. Se conserva para consulta.',
    change: 'Cambiar puntos',
    written: 'Tu respuesta a la pregunta 2',
  },
  en: {
    chance: 'Give another chance to Carla Notas',
    chanceAna: 'Give another chance to Ana Notas',
    time: 'Give more time to Carla Notas',
    changeChance: 'Change the chance for Carla Notas',
    changeTime: 'Change extra time for Carla Notas',
    closes: 'Closes for this student',
    groupClosed: 'The group closed',
    minutes: 'Extra minutes',
    reason: 'Reason',
    save: 'Save',
    chanceSaved: 'Another chance saved',
    timeSaved: 'More time saved',
    chanceRemoved: 'Chance removed',
    remove: 'Remove',
    ask: 'Remove this chance? The student won’t be able to use it.',
    until: 'Another chance until',
    missed: 'Not taken',
    extended: 'You have more time',
    newChance: 'Another chance',
    gaveTime: 'Your teacher gave you more time.',
    limit: (n: number) => `Time limit: ${n} minutes`,
    minutesMore: (n: number) => `+${n} minutes`,
    notice: (title: string) => `Unread: More time for “${title}”`,
    noticeAgain: (title: string) => `Unread: Another chance: “${title}”`,
    start: 'Start',
    startFor: (title: string) => `Start ${title}`,
    handIn: 'Hand in',
    handed: 'Quiz handed in',
    counts: 'You have another chance. This attempt counts in place of the one before as soon as you start it',
    previous: 'Previous score: 10 / 10',
    newAttempt: 'The new attempt counts in place of the one before as soon as the student starts it',
    answersWait: 'No one will see the right answers until this closing time has passed.',
    answersOut: 'Students may have already seen the right answers to this quiz.',
    attempt: (n: number) => `Attempt ${n}`,
    superseded: 'This attempt no longer counts. The student started another one later. It’s kept for reference.',
    change: 'Change points',
    written: 'Your answer to question 2',
  },
};

const REASON = 'Estaba con gripe';
const DAY = 24 * 60 * 60_000;

/** A time some days from now, as the school's clock (America/Panama, without daylight saving) writes it. */
const inDays = (days: number) => new Date(Date.now() + days * DAY - 5 * 60 * 60_000).toISOString().slice(0, 16);

const results = (page: Page, quizId: string) => page.goto(`/quizzes/${quizId}?tab=results`);
const rowOf = (page: Page, who: string) => page.getByTestId('results-student').filter({ hasText: `${who} Notas` });
const notes = (page: Page, who: string) => rowOf(page, who).getByTestId('results-note').filter({ visible: true });
const dialogOf = (page: Page) => page.getByRole('dialog');
const takeOf = (quizId: string) => `/quizzes/${quizId}/take`;

/** Starts the quiz as the student through the API, without handing it in. */
async function begin(request: APIRequestContext, email: string, quizId: string) {
  const headers = await headersOf(request, email);
  expect((await request.post(`/api/v1/me/quizzes/${quizId}/attempt`, { headers, data: {} })).ok()).toBeTruthy();
}

const minutesLeft = async (page: Page) =>
  Number(/(\d+):\d\d/.exec((await page.getByTestId('take-clock').textContent()) ?? '')?.[1]);

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const phone = width === 390;

    test.describe(`another chance, ${language} at ${width}px`, () => {
      const tag = () => test.info().testId;
      const school = (lang: Language = language) => makeSchool(lang, tag());
      /** On a phone nothing scrolls sideways and what is pressed is big enough. */
      const onPhone = async (page: Page, ...targets: Parameters<typeof tappable>[0][]) => {
        if (!phone) return;
        await fits(page);
        for (const target of targets) await tappable(target);
      };

      test.beforeEach(async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width, height: 800 });
        await removeSchools(tag());
      });
      test.afterEach(async () => removeSchools(tag()));

      test('gives a chance to who missed a closed quiz, who takes it @FR-ACA-004.22', async ({ page, request }) => {
        const made = await school();
        const title = `Ausente ${language} ${width}`;
        const id = await makeQuiz(request, made, title);
        await close(id);
        const carla = made.students[2];

        await signIn(page, request, made.teacher);
        await results(page, id);
        await expect(rowOf(page, 'Carla')).toContainText(t.missed);
        const give = page.getByRole('button', { name: t.chance });
        await onPhone(page, give);
        await give.click();
        const dialog = dialogOf(page);
        await expect(dialog.getByRole('heading', { name: t.chance })).toBeVisible();
        await expect(dialog).toContainText(t.groupClosed);
        await dialog.getByRole('button', { name: t.save }).click();
        await dialog.getByLabel(t.closes).fill(inDays(1));
        await dialog.getByLabel(t.reason).fill(REASON);
        await onPhone(page, dialog.getByLabel(t.closes), dialog.getByRole('button', { name: t.save }));
        await dialog.getByRole('button', { name: t.save }).click();
        await expect(page.getByText(t.chanceSaved).last()).toBeVisible();
        await expect(dialog).toBeHidden();
        await expect(notes(page, 'Carla').first()).toContainText(t.until);
        const change = page.getByRole('button', { name: t.changeChance });
        await expect(change).toBeFocused();
        await onPhone(page, change);

        await signIn(page, request, carla);
        await page.goto('/notifications');
        const notice = page.getByRole('link', { name: t.notice(title) });
        await expect(notice).toBeVisible();
        await expect(page.locator('body')).not.toContainText(REASON);
        await page.goto('/home');
        const section = page.getByRole('region', { name: 'Quizzes' });
        await expect(section).toContainText(t.extended);
        await expect(page.locator('body')).not.toContainText(REASON);
        await onPhone(page, section.getByRole('link', { name: t.startFor(title) }));
        await page.goto('/quizzes');
        await expect(page.getByTestId('student-quiz')).toContainText(t.extended);
        await onPhone(page);

        await page.getByRole('link', { name: t.startFor(title) }).click();
        await expect(page.getByText(t.gaveTime)).toBeVisible();
        await expect(page.locator('body')).not.toContainText(REASON);
        await onPhone(page);
        await page.getByRole('button', { name: t.start, exact: true }).click();
        await page.getByRole('radio', { name: 'Dos' }).check();
        await page.getByRole('textbox', { name: t.written }).fill('Porque sí');
        await page.getByRole('button', { name: t.handIn }).click();
        await dialogOf(page).getByRole('button', { name: t.handIn }).click();
        await expect(page.getByRole('heading', { name: t.handed })).toBeVisible();

        await signIn(page, request, made.teacher);
        await results(page, id);
        await expect(rowOf(page, 'Carla').getByRole('link', { name: 'Carla Notas' })).toBeVisible();
        await expect(page.getByRole('button', { name: t.chance })).toBeVisible();
      });

      test('counts a second attempt and keeps the first to read @FR-ACA-004.22', async ({ page, request }) => {
        const made = await school();
        const title = `Repetir ${language} ${width}`;
        const id = await makeQuiz(request, made, title, undefined, { written: false });
        const [ana] = made.students;
        const headers = await headersOf(request, ana);
        const started = await request.post(`/api/v1/me/quizzes/${id}/attempt`, { headers, data: {} });
        const { attempt, questions } = (await started.json()) as {
          attempt: { id: string };
          questions: { id: string; options: { id: string; text: string }[] }[];
        };
        const url = `/api/v1/me/quiz-attempts/${attempt.id}`;
        const right = questions[0].options.find((o) => o.text === 'Dos')?.id;
        await request.put(`${url}/answers/${questions[0].id}`, { headers, data: { optionIds: [right] } });
        expect((await request.post(`${url}/submit`, { headers, data: {} })).ok()).toBeTruthy();

        await signIn(page, request, made.teacher);
        await results(page, id);
        await page.getByRole('button', { name: t.chanceAna }).click();
        const dialog = dialogOf(page);
        await expect(dialog).toContainText(t.newAttempt);
        await expect(dialog).toContainText(t.answersWait);
        await dialog.getByLabel(t.reason).fill(REASON);
        await onPhone(page, dialog.getByRole('button', { name: t.save }));
        await dialog.getByRole('button', { name: t.save }).click();
        await expect(page.getByText(t.chanceSaved).last()).toBeVisible();

        await signIn(page, request, ana);
        await page.goto('/notifications');
        await expect(page.getByRole('link', { name: t.noticeAgain(title) })).toBeVisible();
        await page.goto('/quizzes');
        const card = page.getByTestId('student-quiz');
        await expect(card).toContainText(t.newChance);
        await expect(card).toContainText(t.previous);
        await onPhone(page);
        await page.goto('/home');
        await expect(page.getByRole('region', { name: 'Quizzes' })).toContainText(t.previous);
        await onPhone(page);
        await page.goto(takeOf(id));
        await expect(page.getByTestId('take-rules')).toContainText(t.counts);
        await expect(page.getByTestId('take-rules')).toContainText(t.previous);
        await onPhone(page, page.getByRole('button', { name: t.start, exact: true }));
        await page.getByRole('button', { name: t.start, exact: true }).click();
        await expect(page.getByRole('radio', { name: 'Dos' })).not.toBeChecked();
        await page.getByRole('radio', { name: 'Tres' }).check();
        await page.getByRole('button', { name: t.handIn }).click();
        await dialogOf(page).getByRole('button', { name: t.handIn }).click();
        await expect(page.getByTestId('take-score')).toContainText('0 / 10');

        await signIn(page, request, made.teacher);
        await results(page, id);
        const row = rowOf(page, 'Ana');
        await expect(row).toContainText('0 / 10');
        await expect(notes(page, 'Ana').first()).toHaveText(t.attempt(2));
        const earlier = row.getByRole('link', { name: `${t.attempt(1)}: 10 / 10` }).filter({ visible: true });
        await onPhone(page, earlier);
        await earlier.click();
        await expect(page.getByTestId('attempt-superseded')).toHaveText(t.superseded);
        await expect(page.getByTestId('attempt-score')).toContainText('10 / 10');
        await expect(page.getByRole('button', { name: new RegExp(t.change) })).toHaveCount(0);
        await onPhone(page);

        // The answers were out before this chance: the form says so.
        await close(id);
        await results(page, id);
        await page.getByRole('button', { name: t.chanceAna }).click();
        await expect(dialogOf(page)).toContainText(t.answersOut);
        await onPhone(page);
      });

      test('gives more time before starting and while answering @FR-ACA-004.22', async ({ page, request, browser }) => {
        const made = await school();
        const title = `Tiempo ${language} ${width}`;
        const id = await makeQuiz(request, made, title, undefined, { timeLimitMinutes: 20 });
        const [, beto, carla] = made.students;
        await begin(request, beto, id);

        await signIn(page, request, made.teacher);
        await results(page, id);
        await page.getByRole('button', { name: t.time }).click();
        const dialog = dialogOf(page);
        await dialog.getByLabel(t.minutes).fill('10');
        await dialog.getByLabel(t.reason).fill(REASON);
        await onPhone(page, dialog.getByLabel(t.minutes));
        await dialog.getByRole('button', { name: t.save }).click();
        await expect(page.getByText(t.timeSaved).last()).toBeVisible();
        await expect(notes(page, 'Carla')).toHaveText([t.minutesMore(10)]);
        await onPhone(page, page.getByRole('button', { name: t.changeTime }));

        const context = await browser.newContext({ viewport: { width, height: 800 } });
        const student = await context.newPage();
        await signIn(student, request, carla);
        await student.goto(takeOf(id));
        await expect(student.getByText(t.gaveTime)).toBeVisible();
        await expect(student.getByTestId('take-facts')).toContainText(t.limit(30));
        await onPhone(student);
        await student.getByRole('button', { name: t.start, exact: true }).click();
        await expect.poll(() => minutesLeft(student)).toBe(29);

        await results(page, id);
        await page.getByRole('button', { name: t.changeTime }).click();
        await dialog.getByLabel(t.minutes).fill('20');
        await dialog.getByRole('button', { name: t.save }).click();
        await expect(page.getByText(t.timeSaved).last()).toBeVisible();
        // The next save brings the new deadline; what was answered stays.
        await student.getByRole('radio', { name: 'Dos' }).check();
        await expect.poll(() => minutesLeft(student)).toBe(39);
        await expect(student.getByRole('radio', { name: 'Dos' })).toBeChecked();
        await context.close();
      });

      test('changes a chance and takes it back @FR-ACA-004.22', async ({ page, request }) => {
        const made = await school();
        const title = `Quitar ${language} ${width}`;
        const id = await makeQuiz(request, made, title);
        await close(id);
        const carla = made.students[2];

        await signIn(page, request, made.teacher);
        await results(page, id);
        await page.getByRole('button', { name: t.chance }).click();
        const dialog = dialogOf(page);
        await dialog.getByLabel(t.closes).fill(inDays(1));
        await dialog.getByLabel(t.reason).fill(REASON);
        await dialog.getByRole('button', { name: t.save }).click();

        await page.getByRole('button', { name: t.changeChance }).click();
        await expect(dialog.getByLabel(t.reason)).toHaveValue(REASON);
        const later = inDays(3);
        await dialog.getByLabel(t.closes).fill(later);
        await dialog.getByRole('button', { name: t.save }).click();
        await expect(dialog).toBeHidden();
        await page.getByRole('button', { name: t.changeChance }).click();
        await expect(dialog.getByLabel(t.closes)).toHaveValue(later);
        const remove = dialog.getByRole('button', { name: t.remove, exact: true });
        await onPhone(page, remove, dialog.getByRole('button', { name: t.save }));
        await remove.click();
        await expect(dialog).toContainText(t.ask);
        await onPhone(page, remove);
        await remove.click();
        await expect(page.getByText(t.chanceRemoved).last()).toBeVisible();
        await expect(page.getByRole('button', { name: t.chance })).toBeVisible();
        await expect(rowOf(page, 'Carla')).toContainText(t.missed);

        await signIn(page, request, carla);
        await page.goto('/notifications');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('link', { name: t.notice(title) })).toHaveCount(0);
        await page.goto(takeOf(id));
        await expect(page.getByRole('button', { name: t.start, exact: true })).toHaveCount(0);
      });
    });
  }
}
