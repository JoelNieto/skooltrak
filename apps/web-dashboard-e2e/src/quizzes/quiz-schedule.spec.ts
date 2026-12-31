import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { bearer, cleanUp, courseId, fits, rowOf, signIn, tappable } from './quiz-helpers';

/**
 * ACA-004-S03 — a teacher schedules a quiz.
 * docs/product/slices/ACA-004-S03-schedule.md
 *
 * `teacher` (Spanish) has one course with one group; the English teacher's course has two. Every test
 * writes quizzes with titles of its own and deletes them. The school's timezone is America/Panama.
 */
const english = data.englishStudent;

const TEXTS = {
  es: {
    questions: 'Preguntas',
    schedule: 'Programación',
    action: 'Programar',
    changeFor: (group: string) => `Cambiar horario de ${group}`,
    removeFor: (group: string) => `Quitar el horario de ${group}`,
    remove: 'Quitar',
    none: 'Sin programar',
    opens: 'Abre',
    closes: 'Cierra',
    submit: 'Programar',
    saveAndSubmit: 'Guardar y programar',
    done: 'Quiz programado',
    replaces: 'Se reemplazará el horario de',
    cancel: 'Cancelar',
    removed: 'Horario quitado',
    order: 'El cierre debe ser después de la apertura',
    timeLimit: 'Tiempo límite',
    title: 'Título',
    course: 'Curso',
    courseLocked: 'Para cambiar el curso, quita antes los horarios.',
    missing: 'Pregunta 1: Falta marcar la respuesta correcta',
    questionText: 'Texto de la pregunta 1',
    states: { DRAFT: 'Borrador', SCHEDULED: 'Programado', OPEN: 'Abierto' },
    filters: 'Filtros',
    state: 'Estado',
    openFilter: 'Abiertos',
    closedFilter: 'Cerrados',
  },
  en: {
    questions: 'Questions',
    schedule: 'Schedule',
    action: 'Schedule',
    changeFor: (group: string) => `Change times for ${group}`,
    removeFor: (group: string) => `Remove the schedule of ${group}`,
    remove: 'Remove',
    none: 'Not scheduled',
    opens: 'Opens',
    closes: 'Closes',
    submit: 'Schedule',
    saveAndSubmit: 'Save and schedule',
    done: 'Quiz scheduled',
    replaces: 'This replaces the current times of',
    cancel: 'Cancel',
    removed: 'Schedule removed',
    order: 'The closing time must be after the opening time',
    timeLimit: 'Time limit',
    title: 'Title',
    course: 'Course',
    courseLocked: 'To change the course, remove the schedules first.',
    missing: 'Question 1: No correct answer is marked',
    questionText: 'Text of question 1',
    states: { DRAFT: 'Draft', SCHEDULED: 'Scheduled', OPEN: 'Open' },
    filters: 'Filters',
    state: 'Status',
    openFilter: 'Open',
    closedFilter: 'Closed',
  },
};

type Language = keyof typeof TEXTS;

const AUTHORS: Record<Language, { email: string; course: string; groups: string[] }> = {
  es: { email: personas.teacher.email, course: data.courses.teacherOwn.name, groups: [data.classGroups.related] },
  en: { email: english.teacher.email, course: english.course.name, groups: [english.group, english.otherGroup] },
};

/** A quiz of one question; incomplete without a correct option. Returns its id. */
async function oneQuestion(
  request: APIRequestContext,
  { email, course }: { email: string; course: string },
  title: string,
  complete = true,
) {
  const id = await courseId(request, email, course);
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const question = {
    type: 'SINGLE_CHOICE',
    question: '<p>¿Cuánto es 1 + 1?</p>',
    points: 1,
    options: [
      { option: 'Dos', isCorrect: complete },
      { option: 'Tres', isCorrect: false },
    ],
  };
  const response = await request.post('/api/v1/quizzes', {
    headers,
    data: { title, courseId: id, questions: [question] },
  });
  expect(response.ok()).toBeTruthy();
  return ((await response.json()) as { id: string }).id;
}

const card = (page: Page, group: string) => page.getByTestId('quiz-group').filter({ hasText: group });
const scheduled = (page: Page) =>
  page.waitForResponse((r) => r.url().includes('/schedules') && ['PUT', 'DELETE'].includes(r.request().method()));

async function fillTimes(page: Page, language: Language, opens: string, closes: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(TEXTS[language].opens).fill(opens);
  await dialog.getByLabel(TEXTS[language].closes).fill(closes);
}

async function submit(page: Page, name: string) {
  const saved = scheduled(page);
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'Europe/Madrid' });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const author = AUTHORS[language];
    const phone = width === 390;

    test.describe(`scheduling a quiz, ${language} at ${width}px`, () => {
      const titleOfThis = () => `Horario ${language} ${width} ${test.info().testId}`;

      test.beforeEach(async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        await signIn(page, request, author.email);
      });
      test.afterEach(async ({ request }) => cleanUp(request, author.email, titleOfThis()));

      test('schedules the groups, changes one, filters the list and removes @FR-ACA-004.6 @FR-ACA-004.7 @FR-ACA-004.1 @BR-ACA-004.4', async ({
        page,
        request,
      }) => {
        const title = titleOfThis();
        const id = await oneQuestion(request, author, title);
        const [first] = author.groups;
        const last = author.groups[author.groups.length - 1];
        await page.goto(`/quizzes/${id}`);

        // The tab is in the address: Back returns to the questions and a reload keeps the place.
        await page.getByRole('tab', { name: t.schedule }).click();
        await expect(page).toHaveURL(/\?tab=schedule$/);
        await page.goBack();
        await expect(page.getByRole('tab', { name: t.questions })).toHaveAttribute('aria-selected', 'true');
        await page.goForward();
        await page.reload();
        await expect(page.getByRole('tab', { name: t.schedule })).toHaveAttribute('aria-selected', 'true');
        for (const group of author.groups) await expect(card(page, group)).toContainText(t.none);
        // The computer is in another timezone than the school.
        await expect(page.getByText('America/Panama')).toBeVisible();

        const main = page.getByRole('button', { name: t.action, exact: true });
        await main.click();
        const dialog = page.getByRole('dialog');
        for (const group of author.groups) await expect(dialog.getByRole('checkbox', { name: group })).toBeChecked();
        await fillTimes(page, language, '2099-01-12T09:00', '2099-01-12T08:00');
        await dialog.getByRole('button', { name: t.submit, exact: true }).click();
        await expect(dialog.getByText(t.order)).toBeVisible();
        await fillTimes(page, language, '2099-01-12T08:00', '2099-01-12T09:00');
        if (phone) {
          await fits(page);
          await tappable(dialog.getByRole('button', { name: t.submit, exact: true }));
          await tappable(dialog.locator('label', { has: page.getByRole('checkbox') }).first());
        }
        await submit(page, t.submit);
        await expect(page.getByText(t.done).last()).toBeVisible();
        await expect(main).toBeFocused();

        for (const group of author.groups) {
          await expect(card(page, group)).toContainText(/8:00.*9:00/);
          await expect(card(page, group).getByText(t.states.SCHEDULED, { exact: true })).toBeVisible();
        }
        // The badges are as tall as their text: the icon doesn't stick out.
        for (const badge of await page.locator('app-quiz-state-badge:visible [uiBadge]').all()) {
          const pill = (await badge.boundingBox())?.height ?? 0;
          const icon = (await badge.locator('svg').boundingBox())?.height ?? Infinity;
          expect(icon).toBeLessThan(pill);
          expect(pill).toBeLessThanOrEqual(26);
        }

        // Opened again from the main button, each scheduled group says its times, and ticking it replaces them.
        await main.click();
        const replaces = dialog.getByTestId('schedule-replaces');
        await expect(replaces).toHaveText('');
        for (const group of author.groups) {
          const box = dialog.getByRole('checkbox', { name: group });
          await expect(box).not.toBeChecked();
          await expect(box).toHaveAccessibleName(/8:00.*9:00/);
          await box.check();
        }
        await expect(replaces).toContainText(t.replaces);
        for (const group of author.groups) await expect(replaces).toContainText(group);
        await expect(dialog.getByText('America/Panama')).toBeVisible();
        if (phone) await fits(page);
        await dialog.getByRole('button', { name: t.cancel, exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByRole('heading', { level: 1 }).locator('..')).toContainText(t.states.SCHEDULED);
        if (phone) {
          await fits(page);
          await tappable(page.getByRole('button', { name: t.changeFor(first) }));
          await tappable(page.getByRole('button', { name: t.removeFor(first) }));
          await tappable(page.getByRole('tab', { name: t.questions }));
        }

        // One group opens now; the others keep their times.
        await page.getByRole('button', { name: t.changeFor(last) }).click();
        await expect(dialog.getByRole('checkbox')).toHaveCount(1);
        await expect(dialog.getByLabel(t.opens)).toHaveValue('2099-01-12T08:00');
        await fillTimes(page, language, '2020-01-12T08:00', '2099-01-12T10:00');
        await submit(page, t.submit);
        await expect(card(page, last)).toContainText('10:00');
        await expect(card(page, last).getByText(t.states.OPEN, { exact: true })).toBeVisible();
        if (first !== last) await expect(card(page, first)).toContainText(/8:00.*9:00/);

        // The course of a scheduled quiz stays.
        await page.getByRole('tab', { name: t.questions }).click();
        await expect(page.getByRole('textbox', { name: t.course })).toHaveValue(author.course);
        await expect(page.getByText(t.courseLocked)).toBeVisible();

        await page.goto(`/quizzes?search=${encodeURIComponent(title)}`);
        await expect(rowOf(page, title)).toContainText(t.states.OPEN, { useInnerText: true });
        const filterBy = async (label: string) => {
          await page.getByRole('button', { name: new RegExp(`^${t.filters}`) }).click();
          await page.getByRole('dialog').getByRole('combobox', { name: t.state }).selectOption({ label });
          await page.keyboard.press('Escape');
        };
        await filterBy(t.closedFilter);
        await expect(page).toHaveURL(/state=CLOSED/);
        await expect(rowOf(page, title)).toHaveCount(0);
        await filterBy(t.openFilter);
        await expect(page).toHaveURL(/state=OPEN/);
        await expect(rowOf(page, title)).toHaveCount(1);
        await expect(page.getByText(`${t.state}: ${t.openFilter}`)).toBeVisible();
        if (phone) await fits(page);

        await page.goto(`/quizzes/${id}?tab=schedule`);
        for (const group of author.groups) {
          await page.getByRole('button', { name: t.removeFor(group) }).click();
          const removed = scheduled(page);
          await page.getByRole('dialog').getByRole('button', { name: t.remove, exact: true }).click();
          expect((await removed).ok()).toBeTruthy();
          await expect(card(page, group)).toContainText(t.none);
        }
        await expect(page.getByRole('heading', { level: 1 }).locator('..')).toContainText(t.states.DRAFT);
        await expect(page.getByText(t.removed).last()).toBeVisible();
      });

      test('saves first what is unsaved, time limit included @FR-ACA-004.6', async ({ page, request }) => {
        const title = titleOfThis();
        const id = await oneQuestion(request, author, title);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        await page.getByRole('spinbutton', { name: t.timeLimit }).fill('30');
        await page.getByRole('button', { name: t.action, exact: true }).click();
        await fillTimes(page, language, '2099-01-12T08:00', '2099-01-12T09:00');
        await submit(page, t.saveAndSubmit);

        await page.reload();
        await expect(page.getByRole('spinbutton', { name: t.timeLimit })).toHaveValue('30');
        await expect(card(page, author.groups[0])).toContainText('8:00');
      });

      test('says what an incomplete quiz is missing, with a way to it @FR-ACA-004.6 @BR-ACA-004.2', async ({
        page,
        request,
      }) => {
        const id = await oneQuestion(request, author, titleOfThis(), false);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        const item = page.getByRole('button', { name: t.missing });
        await expect(item).toBeVisible();
        await expect(page.getByRole('button', { name: t.action, exact: true })).toHaveCount(0);
        if (phone) {
          await fits(page);
          await tappable(item);
        }
        await item.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}$`));
        await expect(page.getByRole('textbox', { name: t.questionText })).toBeFocused();
      });
    });
  }
}
