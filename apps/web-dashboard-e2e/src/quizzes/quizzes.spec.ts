import { APIRequestContext, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';

/**
 * ACA-004-S01 — a teacher writes a quiz. ACA-004-S02 — they reorder, preview and copy it.
 * docs/product/slices/ACA-004-S01-write-a-quiz.md
 * docs/product/slices/ACA-004-S02-reorder-preview-copy.md
 *
 * `teacher` (Spanish) has one course; the teacher of `englishStudent`'s organization reads English and has two.
 * Every test writes quizzes with titles of its own and deletes them, and never changes the seeded ones.
 */
const english = data.englishStudent;

const TEXTS = {
  es: {
    menu: 'Menú principal',
    newQuiz: 'Nuevo quiz',
    title: 'Título',
    course: 'Curso',
    questionText: 'Texto de la pregunta 1',
    addOption: 'Agregar opción',
    option: (n: number) => `Opción ${n}`,
    correct: (n: number) => `Marcar la opción ${n} como correcta`,
    question: /^Pregunta 1/,
    save: 'Guardar',
    saved: 'Quiz guardado',
    draft: 'Borrador',
    questions: '1 pregunta',
    points: '1 punto',
    more: 'Más acciones',
    delete: 'Eliminar',
  },
  en: {
    menu: 'Main menu',
    newQuiz: 'New quiz',
    title: 'Title',
    course: 'Course',
    questionText: 'Text of question 1',
    addOption: 'Add option',
    option: (n: number) => `Option ${n}`,
    correct: (n: number) => `Mark option ${n} as correct`,
    question: /^Question 1/,
    save: 'Save',
    saved: 'Quiz saved',
    draft: 'Draft',
    questions: '1 question',
    points: '1 point',
    more: 'More actions',
    delete: 'Delete',
  },
};

type Language = keyof typeof TEXTS;

const AUTHORS: Record<Language, { email: string; course: string }> = {
  es: { email: personas.teacher.email, course: data.courses.teacherOwn.name },
  en: { email: english.teacher.email, course: english.course.name },
};

async function bearer(request: APIRequestContext, email: string) {
  const login = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  return accessToken;
}

async function signIn(page: Page, request: APIRequestContext, email: string) {
  const token = await bearer(request, email);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), token);
}

/** Deletes the quizzes a test left behind. */
async function cleanUp(request: APIRequestContext, email: string, title: string) {
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const list = await request.get('/api/v1/quizzes', { headers, params: { search: title, pageSize: 50 } });
  for (const quiz of ((await list.json()) as { data: { id: string }[] }).data) {
    await request.delete(`/api/v1/quizzes/${quiz.id}`, { headers });
  }
}

async function courseId(request: APIRequestContext, email: string, name: string) {
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const list = await request.get('/api/v1/courses', { headers, params: { search: name, pageSize: 10 } });
  const found = ((await list.json()) as { data: { id: string; name: string }[] }).data.find((c) => c.name === name);
  expect(found, `course "${name}" not seeded`).toBeTruthy();
  return found?.id as string;
}

async function createQuiz(request: APIRequestContext, email: string, course: string, title: string) {
  const id = await courseId(request, email, course);
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const response = await request.post('/api/v1/quizzes', { headers, data: { title, courseId: id, questions: [] } });
  expect(response.ok()).toBeTruthy();
}

const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

/** `main` scrolls, not the document, so its own width is checked too. */
const fits = async (page: Page) => {
  await noSidewaysScroll(page);
  expect(await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(0);
};

const tappable = async (target: Locator) => {
  const box = await target.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);
};

const rowOf = (page: Page, title: string) => page.getByTestId('quiz-row').filter({ hasText: title });
const saveButton = (page: Page, language: Language) =>
  page.getByRole('button', { name: TEXTS[language].save, exact: true });

async function save(page: Page, language: Language = 'es') {
  const saved = page.waitForResponse(
    (r) => r.url().includes('/api/v1/quizzes') && ['POST', 'PATCH'].includes(r.request().method()),
  );
  await saveButton(page, language).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(page.getByText(TEXTS[language].saved).last()).toBeVisible();
  // The message shows before a new quiz takes its address.
  await expect(page).toHaveURL(/\/quizzes\/(?!new)[a-z0-9]+$/);
}

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const author = AUTHORS[language];
    const title = `Recorrido ${language} ${width}`;

    test.describe(`writing a quiz, ${language} at ${width}px`, () => {
      test.beforeEach(async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        await signIn(page, request, author.email);
      });
      test.afterEach(async ({ request }) => cleanUp(request, author.email, title));

      test('creates it from the menu, reopens it, moves the answer and deletes it @FR-ACA-004.1 @FR-ACA-004.2 @FR-ACA-004.3 @BR-ACA-004.6', async ({
        page,
      }) => {
        await page.goto('/home');
        if (width < 1024) await page.locator('#sidebar-toggle').click();
        await page.getByRole('navigation', { name: t.menu }).getByRole('link', { name: 'Quizzes' }).click();
        await expect(page.getByRole('heading', { level: 1, name: 'Quizzes' })).toBeVisible();

        await page.getByTestId('page-header').getByRole('button', { name: t.newQuiz }).click();
        await page.getByRole('textbox', { name: t.title, exact: true }).fill(title);
        const course = page.getByRole('combobox', { name: t.course });
        if (language === 'en') {
          // Two courses: the teacher picks one.
          await course.click();
          await page.getByRole('option', { name: new RegExp(author.course) }).click();
        }
        await expect(course).toHaveValue(new RegExp(author.course));
        await page.getByRole('textbox', { name: t.questionText }).fill('¿Cuánto es 1/2 + 1/4?');
        await page.getByRole('button', { name: t.addOption }).click();
        for (const [i, value] of ['3/4', '2/6', '1/8'].entries()) {
          await page.getByRole('textbox', { name: t.option(i + 1), exact: true }).fill(value);
        }
        await page.getByRole('radio', { name: t.correct(1) }).check();

        // The bar stays in reach at the end of the page.
        await page.locator('main').evaluate((m) => m.scrollTo(0, m.scrollHeight));
        await expect(saveButton(page, language)).toBeInViewport();
        if (width === 390) {
          await fits(page);
          await tappable(saveButton(page, language));
          await tappable(page.getByRole('textbox', { name: t.option(1), exact: true }));
          await tappable(page.getByRole('button', { name: t.question }));
        }
        await save(page, language);
        if (width === 390) {
          // One row, now that the menu is there too.
          expect((await page.getByTestId('quiz-bar').boundingBox())?.height).toBeLessThan(80);
        }

        await page.locator('ui-breadcrumbs').getByRole('link', { name: 'Quizzes' }).click();
        const row = rowOf(page, title);
        await expect(row).toContainText(author.course, { useInnerText: true });
        await expect(row).toContainText(t.draft, { useInnerText: true });
        if (width === 390) {
          await expect(row).toContainText(t.questions, { useInnerText: true });
          await expect(row).toContainText(t.points, { useInnerText: true });
          await fits(page);
        } else {
          await expect(row.getByRole('cell', { name: '1', exact: true })).toHaveCount(2);
        }

        await row.getByRole('link', { name: title }).click();
        await page.getByRole('button', { name: t.question }).click();
        await expect(page.getByRole('radio', { name: t.correct(1) })).toBeChecked();
        await page.getByRole('radio', { name: t.correct(2) }).check();
        await save(page, language);
        await page.reload();
        await page.getByRole('button', { name: t.question }).click();
        await expect(page.getByRole('radio', { name: t.correct(2) })).toBeChecked();
        await expect(page.getByRole('textbox', { name: t.option(2), exact: true })).toHaveValue('2/6');

        await page.getByRole('button', { name: t.more }).click();
        await page.getByRole('menuitem', { name: t.delete }).click();
        await page.getByRole('dialog').getByRole('button', { name: t.delete, exact: true }).click();
        await expect(page).toHaveURL(/\/quizzes$/);
        await expect(rowOf(page, title)).toHaveCount(0);
      });
    });
  }
}

test.describe('the teacher’s quizzes', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('lists their own and not another teacher’s @FR-ACA-004.1 @BR-ACA-004.19', async ({ page }) => {
    const own = data.quizzes.teacherOwn;
    await page.goto(`/quizzes?search=${encodeURIComponent(own.title)}`);
    const row = rowOf(page, own.title);
    await expect(row).toContainText(data.courses.teacherOwn.name);
    await expect(row).toContainText('Borrador');
    await expect(row.getByRole('cell', { name: '1', exact: true })).toBeVisible();
    await expect(row.getByRole('cell', { name: String(own.points), exact: true })).toBeVisible();

    await page.getByRole('searchbox', { name: 'Buscar por título o curso' }).fill(data.quizzes.otherTeachers.title);
    await expect(page.getByText('Sin resultados')).toBeVisible();
  });

  test('reads another teacher’s quiz as not found @BR-ACA-004.19', async ({ page }) => {
    await page.goto(`/quizzes/${data.quizzes.otherTeachers.id}`);
    await expect(page.getByText('Quiz no encontrado')).toBeVisible();
    await expect(page.getByText(data.quizzes.otherTeachers.title)).toHaveCount(0);
    await page.getByRole('link', { name: 'Volver a los quizzes' }).click();
    await expect(page).toHaveURL(/\/quizzes$/);
  });

  test.describe('a draft', () => {
    /** Each test's own: they may run side by side. */
    const titleOfThis = () => `Borrador E2E ${test.info().testId}`;
    test.afterEach(async ({ request }) => cleanUp(request, personas.teacher.email, titleOfThis()));

    test('is saved incomplete and says what is missing @FR-ACA-004.2 @BR-ACA-004.2', async ({ page }) => {
      await page.goto('/quizzes/new');
      await page.getByRole('textbox', { name: 'Título', exact: true }).fill(titleOfThis());
      await expect(page.getByRole('combobox', { name: 'Curso' })).toHaveValue(new RegExp(data.courses.teacherOwn.name));
      await expect(page.getByTestId('question-issues')).toHaveCount(0);
      await save(page);

      const issues = page.getByTestId('question-issues');
      await expect(issues).toContainText('Falta el texto de la pregunta');
      await expect(issues).toContainText('Falta marcar la respuesta correcta');
      await page.reload();
      await expect(page.getByRole('button', { name: /^Pregunta 1/ })).toContainText('Hay opciones vacías');
      await expect(page.getByRole('button', { name: 'Faltan datos en 1 pregunta' })).toBeVisible();
    });

    test('refuses points outside the steps of 0.5 @BR-ACA-004.3', async ({ page }) => {
      let writes = 0;
      page.on('request', (r) => {
        if (r.url().includes('/api/v1/quizzes') && r.method() === 'POST') writes++;
      });
      await page.goto('/quizzes/new');
      await page.getByRole('textbox', { name: 'Título', exact: true }).fill(titleOfThis());
      await page.getByRole('spinbutton', { name: 'Puntos' }).fill('0.3');
      await saveButton(page, 'es').click();
      await expect(page.getByText('Los puntos van de 0.5 a 100, de medio en medio')).toBeVisible();
      await expect(page.getByRole('spinbutton', { name: 'Puntos' })).toBeFocused();
      expect(writes).toBe(0);
    });

    test('keeps the four types of question @FR-ACA-004.3', async ({ page }) => {
      await page.goto('/quizzes/new');
      await page.getByRole('textbox', { name: 'Título', exact: true }).fill(titleOfThis());
      for (const [i, type] of ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT'].entries()) {
        if (i) {
          await page.getByRole('button', { name: 'Agregar pregunta' }).click();
          await expect(page.getByRole('textbox', { name: `Texto de la pregunta ${i + 1}` })).toBeFocused();
        }
        await page.getByRole('combobox', { name: 'Tipo' }).selectOption(type);
        await page.getByRole('textbox', { name: `Texto de la pregunta ${i + 1}` }).fill(`Pregunta tipo ${i + 1}`);
        if (type === 'MULTIPLE_CHOICE') {
          await page.getByRole('textbox', { name: 'Opción 1', exact: true }).fill('Dos');
          await page.getByRole('textbox', { name: 'Opción 2', exact: true }).fill('Cuatro');
          await page.getByRole('checkbox', { name: 'Marcar la opción 1 como correcta' }).check();
          await page.getByRole('checkbox', { name: 'Marcar la opción 2 como correcta' }).check();
        }
        if (type === 'TRUE_FALSE') await page.getByRole('radio', { name: 'Falso' }).check();
      }
      await save(page);
      await page.reload();

      const questions = page.getByTestId('quiz-question');
      await expect(questions).toHaveCount(4);
      for (const [i, type] of ['Opción única', 'Opción múltiple', 'Verdadero o falso', 'Respuesta escrita'].entries()) {
        await expect(questions.nth(i)).toContainText(type);
        await expect(questions.nth(i)).toContainText(`Pregunta tipo ${i + 1}`);
      }
      await page.getByRole('button', { name: /^Pregunta 2/ }).click();
      await expect(page.getByRole('checkbox', { name: 'Marcar la opción 2 como correcta' })).toBeChecked();
      await page.getByRole('button', { name: /^Pregunta 3/ }).click();
      await expect(page.getByRole('radio', { name: 'Falso' })).toBeChecked();
    });

    test('takes its address after a slow first save, keeping what was typed meanwhile @FR-ACA-004.2', async ({
      page,
    }) => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route('**/api/v1/quizzes', async (route) => {
        if (route.request().method() === 'POST') await held;
        await route.continue();
      });
      await page.goto('/quizzes/new');
      await page.getByRole('textbox', { name: 'Título', exact: true }).fill(titleOfThis());
      const created = page.waitForResponse((r) => r.url().endsWith('/api/v1/quizzes') && r.request().method() === 'POST');
      await saveButton(page, 'es').click();
      const option = page.getByRole('textbox', { name: 'Opción 1', exact: true });
      await option.fill('mientras tanto');
      release();
      expect((await created).ok()).toBeTruthy();

      await expect(page).toHaveURL(/\/quizzes\/(?!new)[a-z0-9]+$/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(option).toHaveValue('mientras tanto');
      await expect(option).toBeFocused();
      await expect(page.getByTestId('quiz-save-state')).toHaveText('Cambios sin guardar');

      const patched = page.waitForResponse((r) => r.request().method() === 'PATCH');
      await saveButton(page, 'es').click();
      expect((await patched).ok()).toBeTruthy();
      await page.reload();
      await page.getByRole('button', { name: /^Pregunta 1/ }).click();
      await expect(option).toHaveValue('mientras tanto');
    });

    test('asks before being left unsaved @FR-ACA-004.2', async ({ page }) => {
      await page.goto('/quizzes/new');
      await page.getByRole('textbox', { name: 'Título', exact: true }).fill(titleOfThis());
      await page.locator('ui-breadcrumbs').getByRole('link', { name: 'Quizzes' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Seguir editando' }).click();
      await expect(page).toHaveURL(/\/quizzes\/new$/);
      await page.locator('ui-breadcrumbs').getByRole('link', { name: 'Quizzes' }).click();
      await dialog.getByRole('button', { name: 'Salir sin guardar' }).click();
      await expect(page).toHaveURL(/\/quizzes$/);
    });
  });
});

test.describe('a teacher with two courses', () => {
  const titles = ['Dos cursos A', 'Dos cursos B'];

  test.afterEach(async ({ request }) => {
    for (const title of titles) await cleanUp(request, english.teacher.email, title);
  });

  test('sees the quizzes of both, and filters by course @FR-ACA-004.1', async ({ page, request }) => {
    await createQuiz(request, english.teacher.email, english.course.name, titles[0]);
    await createQuiz(request, english.teacher.email, english.hidden.course, titles[1]);
    await signIn(page, request, english.teacher.email);
    await page.goto('/quizzes');
    await expect(rowOf(page, titles[0])).toContainText(english.course.name);
    await expect(rowOf(page, titles[1])).toContainText(english.hidden.course);
    await expect(page.getByText(data.quizzes.teacherOwn.title)).toHaveCount(0);

    await page.getByRole('button', { name: 'Filters' }).click();
    await page
      .getByRole('dialog')
      .getByRole('combobox', { name: 'Course' })
      .selectOption({ label: `${english.hidden.course} · Estudio` });
    await expect(page).toHaveURL(/courseId=/);
    await expect(rowOf(page, titles[1])).toBeVisible();
    await expect(rowOf(page, titles[0])).toHaveCount(0);
  });
});

test.describe('a student', () => {
  test.use({ storageState: storageStatePath('student') });

  test('reads that there are no quizzes yet @FR-ACA-004.1 @BR-ACA-004.19', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v1/quizzes')) calls.push(r.url());
    });
    await page.goto('/quizzes');
    await expect(page.getByRole('heading', { level: 1, name: 'Quizzes' })).toBeVisible();
    await expect(page.getByText('Aún no tienes quizzes')).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name: 'Quizzes' })).toHaveCount(0);
    expect(calls).toEqual([]);
  });
});

const ACTIONS = {
  es: {
    question: (n: number) => new RegExp(`^Pregunta ${n}`),
    text: (n: number) => `Texto de la pregunta ${n}`,
    questionMenu: (n: number) => `Acciones para la pregunta ${n}`,
    optionMenu: (n: number) => `Acciones para la opción ${n}`,
    upOf: (n: number) => `Subir la pregunta ${n}`,
    optionDown: (n: number) => `Bajar la opción ${n}`,
    up: 'Subir',
    down: 'Bajar',
    duplicate: 'Duplicar',
    moved: 'Pregunta 3 movida a la posición 2',
    optionMoved: 'Opción 1 movida a la posición 2',
    preview: 'Vista previa',
    banner: 'Vista previa: así verán el quiz tus estudiantes. Lo que respondas aquí no se guarda.',
    back: 'Volver a editar',
    unsaved: 'Cambios sin guardar',
    copy: 'Copiar',
    copyQuiz: 'Copiar quiz',
    saveAndCopy: 'Guardar y copiar',
    copyOf: (title: string) => `Copia de ${title}`,
    copied: 'Quiz copiado',
    actionsFor: (title: string) => `Acciones para ${title}`,
  },
  en: {
    question: (n: number) => new RegExp(`^Question ${n}`),
    text: (n: number) => `Text of question ${n}`,
    questionMenu: (n: number) => `Actions for question ${n}`,
    optionMenu: (n: number) => `Actions for option ${n}`,
    upOf: (n: number) => `Move question ${n} up`,
    optionDown: (n: number) => `Move option ${n} down`,
    up: 'Move up',
    down: 'Move down',
    duplicate: 'Duplicate',
    moved: 'Question 3 moved to position 2',
    optionMoved: 'Option 1 moved to position 2',
    preview: 'Preview',
    banner: 'Preview: this is how your students will see the quiz. Your answers here aren’t saved.',
    back: 'Back to editing',
    unsaved: 'Unsaved changes',
    copy: 'Copy',
    copyQuiz: 'Copy quiz',
    saveAndCopy: 'Save and copy',
    copyOf: (title: string) => `Copy of ${title}`,
    copied: 'Quiz copied',
    actionsFor: (title: string) => `Actions for ${title}`,
  },
};

/** A saved quiz of three questions, the first with its first option correct. Returns its id. */
async function threeQuestions(request: APIRequestContext, email: string, course: string, title: string) {
  const id = await courseId(request, email, course);
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const questions = ['Primera', 'Segunda', 'Tercera'].map((question) => ({
    type: 'SINGLE_CHOICE',
    question: `<p>${question}</p>`,
    points: 1,
    options: ['Uno', 'Dos', 'Tres'].map((option, i) => ({ option, isCorrect: i === 0 })),
  }));
  const response = await request.post('/api/v1/quizzes', { headers, data: { title, courseId: id, questions } });
  expect(response.ok()).toBeTruthy();
  return ((await response.json()) as { id: string }).id;
}

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const a = ACTIONS[language];
    const author = AUTHORS[language];
    const phone = width === 390;

    test.describe(`reordering, previewing and copying, ${language} at ${width}px`, () => {
      const titleOfThis = () => `Orden ${language} ${width} ${test.info().testId}`;
      let id = '';

      test.beforeEach(async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        id = await threeQuestions(request, author.email, author.course, titleOfThis());
        await signIn(page, request, author.email);
        await page.goto(`/quizzes/${id}`);
        await expect(page.getByTestId('quiz-question')).toHaveCount(3);
      });
      test.afterEach(async ({ request }) => cleanUp(request, author.email, titleOfThis()));

      const menuItem = async (page: Page, menu: string, item: string) => {
        await page.getByRole('button', { name: menu, exact: true }).click();
        await page.getByRole('menuitem', { name: item, exact: true }).click();
      };
      const openPreview = async (page: Page) => {
        if (phone) return menuItem(page, t.more, a.preview);
        await page.getByRole('button', { name: a.preview, exact: true }).click();
      };
      const option = (page: Page, n: number) => page.getByRole('textbox', { name: t.option(n), exact: true });
      const barIsOneRow = async (page: Page) =>
        expect((await page.getByTestId('quiz-bar').boundingBox())?.height).toBeLessThan(80);

      test('reorders questions and options, also after reloading @FR-ACA-004.3', async ({ page }) => {
        const questions = page.getByTestId('quiz-question');
        if (phone) {
          await barIsOneRow(page);
          await fits(page);
          await tappable(page.getByRole('button', { name: a.questionMenu(3), exact: true }));
          await menuItem(page, a.questionMenu(3), a.up);
          await expect(page.getByRole('button', { name: a.questionMenu(2), exact: true })).toBeFocused();
        } else {
          await page.getByRole('button', { name: a.upOf(3), exact: true }).click();
          await expect(page.getByRole('button', { name: a.upOf(2), exact: true })).toBeFocused();
        }
        await expect(page.getByTestId('quiz-announcement')).toHaveText(a.moved);
        await expect(questions).toContainText(['Primera', 'Tercera', 'Segunda']);

        await page.getByRole('button', { name: a.question(1) }).click();
        if (phone) {
          await tappable(page.getByRole('button', { name: a.optionMenu(1), exact: true }));
          await fits(page);
          await expect(page.getByRole('button', { name: a.optionDown(1), exact: true })).toBeHidden();
          await menuItem(page, a.optionMenu(1), a.down);
        } else {
          await expect(page.getByRole('button', { name: a.optionMenu(1), exact: true })).toBeHidden();
          await page.getByRole('button', { name: a.optionDown(1), exact: true }).click();
        }
        await expect(page.getByTestId('quiz-announcement')).toHaveText(a.optionMoved);
        await expect(option(page, 2)).toHaveValue('Uno');
        await expect(page.getByRole('radio', { name: t.correct(2) })).toBeChecked();
        await save(page, language);
        await page.reload();

        await expect(questions).toContainText(['Primera', 'Tercera', 'Segunda']);
        await page.getByRole('button', { name: a.question(1) }).click();
        await expect(option(page, 1)).toHaveValue('Dos');
        await expect(option(page, 2)).toHaveValue('Uno');
        await expect(page.getByRole('radio', { name: t.correct(2) })).toBeChecked();
      });

      test('duplicates a question @FR-ACA-004.3', async ({ page }) => {
        await menuItem(page, a.questionMenu(1), a.duplicate);
        await expect(page.getByRole('textbox', { name: a.text(2) })).toBeFocused();
        await expect(page.getByTestId('quiz-question')).toHaveCount(4);
        await option(page, 1).fill('Cambiada');
        await save(page, language);
        await page.reload();

        await expect(page.getByTestId('quiz-question')).toContainText(['Primera', 'Primera', 'Segunda', 'Tercera']);
        await page.getByRole('button', { name: a.question(1) }).click();
        await expect(option(page, 1)).toHaveValue('Uno');
        await page.getByRole('button', { name: a.question(2) }).click();
        await expect(option(page, 1)).toHaveValue('Cambiada');
        await expect(page.getByRole('radio', { name: t.correct(1) })).toBeChecked();
      });

      test('previews what isn’t saved, and comes back with the browser @FR-ACA-004.4', async ({ page }) => {
        const writes: string[] = [];
        page.on('request', (r) => {
          if (r.url().includes('/api/v1/quizzes') && r.method() !== 'GET') writes.push(r.method());
        });
        const title = page.getByRole('textbox', { name: t.title, exact: true });
        const changed = `${titleOfThis()} cambiado`;
        await title.fill(changed);
        await openPreview(page);

        await expect(page).toHaveURL(/\?preview=true$/);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('heading', { level: 1, name: changed })).toBeFocused();
        await expect(page.getByText(a.banner)).toBeVisible();
        const questions = page.getByTestId('paper-question');
        await expect(questions).toHaveCount(3);
        await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
        await questions.first().getByText('Dos', { exact: true }).click();
        await expect(questions.first().getByRole('radio', { name: 'Dos' })).toBeChecked();
        if (phone) {
          await fits(page);
          await tappable(questions.first().locator('label').first());
          await tappable(page.getByRole('button', { name: a.back }));
        }

        await page.goBack();
        await expect(title).toHaveValue(changed);
        await expect(page.getByTestId('quiz-save-state')).toHaveText(a.unsaved);
        await openPreview(page);
        await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
        await page.getByRole('button', { name: a.back }).click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}$`));
        await expect(title).toHaveValue(changed);
        expect(writes).toEqual([]);
      });

      test('copies it from the editor and from the list @FR-ACA-004.5', async ({ page, request }) => {
        // The English teacher has a second course to copy to.
        const target = language === 'en' ? english.hidden.course : author.course;
        const title = titleOfThis();
        const changed = `${title} v2`;
        await page.getByRole('textbox', { name: t.title, exact: true }).fill(changed);
        await menuItem(page, t.more, a.copy);
        const dialog = page.getByRole('dialog');
        const copyTitle = dialog.getByRole('textbox', { name: t.title });
        await expect(copyTitle).toHaveValue(a.copyOf(changed));
        if (language === 'en') {
          await dialog.getByRole('combobox', { name: t.course }).click();
          await page.getByRole('option', { name: `${target} · Estudio` }).click();
        }
        const submit = dialog.getByRole('button', { name: a.saveAndCopy });
        if (phone) {
          await fits(page);
          await tappable(submit);
        }
        await submit.click();

        await expect(page.getByText(a.copied)).toBeVisible();
        await expect(page).not.toHaveURL(new RegExp(`/quizzes/${id}$`));
        await expect(page.getByRole('textbox', { name: t.title, exact: true })).toHaveValue(a.copyOf(changed));
        await expect(page.getByRole('combobox', { name: t.course })).toHaveValue(new RegExp(target));
        await expect(page.getByTestId('quiz-question')).toContainText(['Primera', 'Segunda', 'Tercera']);
        await expect(page.locator('app-quiz-editor').getByText(t.draft, { exact: true })).toBeVisible();

        const headers = { Authorization: `Bearer ${await bearer(request, author.email)}` };
        const original = await (await request.get(`/api/v1/quizzes/${id}`, { headers })).json();
        expect(original).toMatchObject({ title: changed, course: { name: author.course } });

        await page.goto(`/quizzes?search=${encodeURIComponent(title)}`);
        await menuItem(page, a.actionsFor(changed), a.copy);
        await copyTitle.fill(`${title} lista`);
        await dialog.getByRole('button', { name: a.copyQuiz }).click();
        await expect(page).toHaveURL(/\/quizzes\/(?!new)[a-z0-9]+$/);
        await expect(page.getByRole('textbox', { name: t.title, exact: true })).toHaveValue(`${title} lista`);
        await expect(page.getByTestId('quiz-question')).toHaveCount(3);
      });
    });
  }
}
