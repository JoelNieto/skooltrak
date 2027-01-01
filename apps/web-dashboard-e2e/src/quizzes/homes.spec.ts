import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { database, fits, Language, signIn, tappable } from './quiz-helpers';
import { close, grade, handIn, headersOf, makeQuiz, makeSchool, removeSchools, School } from './quiz-school';

/**
 * ACA-004-S08 — quizzes on the homes, in the course and in the notifications.
 * docs/product/slices/ACA-004-S08-homes-notifications.md
 *
 * Each test makes a school of its own (see `quiz-school.ts`) and removes it. The teacher's home and the course
 * page follow their reader's language.
 */
const TEXTS = {
  es: {
    schedule: 'Programar',
    opens: 'Abre',
    closes: 'Cierra',
    scheduled: 'Quiz programado',
    unread: (title: string) => `Sin leer: Nuevo quiz: «${title}»`,
    read: (title: string) => `Nuevo quiz: «${title}»`,
    results: (title: string) => `Sin leer: Resultados de «${title}»`,
    published: 'Tu docente publicó los resultados: ya puedes ver tu puntaje.',
    viewAll: 'Ver todos',
    start: (title: string) => `Comenzar ${title}`,
    continue: (title: string) => `Continuar ${title}`,
    newQuiz: 'Nuevo quiz',
    courseColumn: 'Curso',
    search: 'Buscar por título',
    pending: 'Pendientes',
    toGrade: /Calificar 2 respuestas/,
    waiting: '2 por calificar',
    scheduleOne: /Programar 1 quiz Sin horario/,
    one: 'Programar 1 quiz',
    scheduleTwo: /Programar 2 quizzes/,
  },
  en: {
    schedule: 'Schedule',
    opens: 'Opens',
    closes: 'Closes',
    scheduled: 'Quiz scheduled',
    unread: (title: string) => `Unread: New quiz: “${title}”`,
    read: (title: string) => `New quiz: “${title}”`,
    results: (title: string) => `Unread: Results for “${title}”`,
    published: 'Your teacher published the results. You can see your score now.',
    viewAll: 'View all',
    start: (title: string) => `Start ${title}`,
    continue: (title: string) => `Continue ${title}`,
    newQuiz: 'New quiz',
    courseColumn: 'Course',
    search: 'Search by title',
    pending: 'To do',
    toGrade: /Grade 2 answers/,
    waiting: '2 to grade',
    scheduleOne: /Schedule 1 quiz Not scheduled/,
    one: 'Schedule 1 quiz',
    scheduleTwo: /Schedule 2 quizzes/,
  },
} as const;

const DAY = 24 * 60 * 60_000;

/** A time some days from now, as the school's clock (America/Panama, without daylight saving) writes it. */
const inDays = (days: number) => new Date(Date.now() + days * DAY - 5 * 60 * 60_000).toISOString().slice(0, 16);

const FAR = '2099-01-12T09:00';

const pending = (page: Page, language: Language) => page.getByRole('region', { name: TEXTS[language].pending });

const groupOf = async (request: APIRequestContext, school: School, quizId: string) => {
  const headers = await headersOf(request, school.teacher);
  const read = await request.get(`/api/v1/quizzes/${quizId}`, { headers });
  return ((await read.json()) as { groups: { id: string }[] }).groups[0].id;
};

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const phone = width === 390;

    test.describe(`quizzes on the homes, ${language} at ${width}px`, () => {
      const tag = () => test.info().testId;
      const school = (lang: Language = language) => makeSchool(lang, tag());

      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await removeSchools(tag());
      });
      test.afterEach(async () => removeSchools(tag()));

      test('tells a student of a quiz and shows what is open or soon on their home @FR-ACA-004.21', async ({
        page,
        request,
      }) => {
        test.setTimeout(90_000);
        const made = await school();
        const title = `Abierto ${language} ${width}`;
        const soon = `Pronto ${language} ${width}`;
        const later = `Lejano ${language} ${width}`;
        const id = await makeQuiz(request, made, title, null);

        // The teacher schedules it on the screen.
        await signIn(page, request, made.teacher);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        await page.getByRole('button', { name: t.schedule, exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel(t.opens).fill('2020-01-12T08:00');
        await dialog.getByLabel(t.closes).fill(FAR);
        await dialog.getByRole('button', { name: t.schedule, exact: true }).click();
        await expect(page.getByText(t.scheduled).last()).toBeVisible();
        await makeQuiz(request, made, soon, { opensAt: inDays(3), closesAt: FAR });
        await makeQuiz(request, made, later, { opensAt: inDays(8), closesAt: FAR });

        // The student's notification, a link to the quiz.
        const [ana] = made.students;
        await signIn(page, request, ana);
        await page.goto('/notifications');
        const notice = page.getByRole('link', { name: t.unread(title) });
        await expect(notice).toHaveAttribute('href', new RegExp(`^/quizzes/${id}/take`));
        if (phone) {
          await fits(page);
          await tappable(notice);
        }
        await notice.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/take`));
        await page.goto('/notifications');
        await expect(page.getByRole('link', { name: t.read(title), exact: true })).toBeVisible();

        // The home: what is open and what opens this week, not what opens later.
        await page.goto('/home');
        const section = page.getByRole('region', { name: 'Quizzes' });
        const rows = section.getByRole('listitem');
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0)).toContainText(title);
        await expect(rows.nth(0)).toContainText(t.closes);
        await expect(rows.nth(1)).toContainText(soon);
        await expect(rows.nth(1)).toContainText(t.opens);
        await expect(rows.nth(1).getByRole('link')).toHaveCount(1);
        await expect(section).not.toContainText(later);
        const start = section.getByRole('link', { name: t.start(title) });
        const viewAll = section.getByRole('link', { name: t.viewAll });
        await expect(viewAll).toHaveAttribute('href', '/quizzes');
        if (phone) {
          await fits(page);
          await tappable(start);
          await tappable(viewAll);
          await tappable(rows.nth(1).getByRole('link', { name: soon }));
        }

        const headers = await headersOf(request, ana);
        expect((await request.post(`/api/v1/me/quizzes/${id}/attempt`, { headers, data: {} })).ok()).toBeTruthy();
        await page.reload();
        await section.getByRole('link', { name: t.continue(title) }).click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/take$`));
      });

      test('tells a student that results are out, without the score @FR-ACA-004.21', async ({ page, request }) => {
        const made = await school();
        const title = `Resultados ${language} ${width}`;
        const id = await makeQuiz(request, made, title);
        const [ana] = made.students;
        await handIn(request, ana, id, 'La mitad');
        await grade(request, made, id, 'Ana', 4);
        await close(id);
        const published = await request.post(
          `/api/v1/quizzes/${id}/schedules/${await groupOf(request, made, id)}/publish`,
          { headers: await headersOf(request, made.teacher), data: {} },
        );
        expect(published.ok()).toBeTruthy();

        await signIn(page, request, ana);
        await page.goto('/notifications');
        const notice = page.getByRole('link', { name: t.results(title) });
        await expect(notice).toContainText(t.published);
        // The whole message: nothing of the score is in it.
        await expect(notice.getByText(t.published)).toHaveText(`Fracciones 7°. ${t.published}`);
        if (phone) {
          await fits(page);
          await tappable(notice);
        }
        await notice.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/take`));
        // Nothing left to start, so the home has no quiz section.
        await page.goto('/home');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('#work-title')).toBeVisible();
        await expect(page.getByRole('region', { name: 'Quizzes' })).toHaveCount(0);
      });

      test('says on the teacher’s home what waits to be graded and scheduled @FR-ACA-004.20', async ({
        page,
        request,
      }) => {
        test.setTimeout(90_000);
        const made = await school();
        const graded = await makeQuiz(request, made, `Calificar ${language} ${width}`);
        const [ana, beto] = made.students;
        await handIn(request, ana, graded, 'La mitad');
        await handIn(request, beto, graded, 'No sé');
        const draft = await makeQuiz(request, made, `Borrador ${language} ${width}`, null);

        await signIn(page, request, made.teacher);
        await page.goto('/home');
        const list = pending(page, language);
        const toGrade = list.getByRole('link', { name: t.toGrade });
        const toSchedule = list.getByRole('link', { name: t.scheduleOne });
        await expect(toGrade).toContainText(t.waiting);
        await expect(list.getByRole('link').last()).toContainText(t.one);
        if (phone) {
          await fits(page);
          await tappable(toGrade);
          await tappable(toSchedule);
        }
        await toGrade.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${graded}/grade(\\?|$)`));
        await page.goto('/home');
        await toSchedule.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${draft}\\?tab=schedule$`));

        // With two without a schedule, the list of drafts.
        await makeQuiz(request, made, `Otro ${language} ${width}`, null);
        await page.goto('/home');
        await list.getByRole('link', { name: t.scheduleTwo }).click();
        await expect(page).toHaveURL(/\/quizzes\?state=DRAFT$/);
        await expect(page.getByTestId('quiz-row')).toHaveCount(2);
      });

      test('has the course’s quizzes in the course, for its teacher only @FR-ACA-004.20', async ({ page, request }) => {
        const made = await school();
        const title = `Curso ${language} ${width}`;
        const id = await makeQuiz(request, made, title, null);

        await signIn(page, request, made.teacher);
        await page.goto(`/courses/${made.courseId}`);
        const tab = page.getByRole('tab', { name: 'Quizzes' });
        if (phone) await tappable(tab);
        await tab.click();
        const row = page.getByTestId('quiz-row');
        await expect(row).toContainText(title);
        await expect(page.getByRole('columnheader', { name: t.courseColumn, exact: true })).toHaveCount(0);
        await expect(row.getByRole('link', { name: title })).toHaveAttribute('href', `/quizzes/${id}`);
        // The tab is linked to, and what is searched stays out of the course's address.
        await page.goto(`/courses/${made.courseId}?section=quizzes`);
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('searchbox')).toHaveAttribute('placeholder', t.search);
        await page.getByRole('searchbox').fill('nada de esto');
        await expect(row).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(`/courses/${made.courseId}\\?section=quizzes$`));
        await page.getByRole('searchbox').fill('');
        await expect(row).toHaveCount(1);

        const create = page.locator('app-course-quizzes').getByRole('link', { name: t.newQuiz, exact: true });
        if (phone) {
          await fits(page);
          await tappable(create);
        }
        await create.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/new\\?course=${made.courseId}$`));
        await expect(page.locator('[data-field="course"] input')).toHaveValue('Fracciones 7° · Notas');
        await expect(page.getByTestId('quiz-save-state')).toHaveText('');

        await signIn(page, request, made.students[0]);
        await page.goto(`/courses/${made.courseId}?section=quizzes`);
        await expect(page.getByRole('tablist').getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('tab', { name: 'Quizzes' })).toHaveCount(0);
      });
    });
  }
}
