import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { readFile } from 'fs/promises';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S15 — the gradebook and a grade in English.
 * docs/product/slices/LOC-001-S15-teacher-screens.md
 *
 * The people and the course (`data.englishGradebook`) are this spec's own, in an organization of their own. The spec
 * saves and publishes, so it runs once per seeded database.
 */
test.describe.configure({ mode: 'serial' });

const fx = data.englishGradebook;
const [NORA, OMAR, PIA] = fx.students;
const { published: PUBLISHED, draft: DRAFT } = fx.columns;

type Bearer = { Authorization: string };
type Book = {
  course: { id: string };
  periodId: string;
  periods: { id: string; name: string; endDate: string }[];
  buckets: { columns: { id: string; title: string }[] }[];
  rows: { student: { id: string; name: string }; cells: { gradeId: string; score: number | null; updatedAt: string | null }[] }[];
};

let teacher: Bearer;
let admin: Bearer;
let courseId: string;
let schoolId: string;

async function token(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function signIn(page: Page, request: APIRequestContext): Promise<void> {
  const accessToken = await token(request, fx.teacher.email);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
}

async function openGradebook(page: Page, request: APIRequestContext): Promise<void> {
  await signIn(page, request);
  await page.goto(`/teacher/gradebook?course=${courseId}`);
  await expect(page.getByRole('rowheader', { name: new RegExp(NORA.firstName) })).toBeVisible();
}

async function book(request: APIRequestContext): Promise<Book> {
  const res = await request.get(`/api/v1/gradebook/${courseId}`, { headers: teacher });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as Book;
}

/** Words of these screens in Spanish; what people wrote is taken out of the text first. */
const SPANISH =
  /[¿¡]|\b(inicio|libro|calificaci[oó]n(es)?|calificar|periodo|abierto|cerrado|grupo|estudiantes?|promedio|estado|borrador|publicar|publicad[ao]|guardar|guardad[ao]|descartar|exportar|nueva|riesgo|atención|día|escala|nota|notas|motivo|cambios?|cancelar|reintentar|cargando|curso|fecha|nombre|comentarios?|eliminar|editar|de|por|la|el|con|sin|para)\b/i;
const WRITTEN = [
  fx.organization,
  fx.school,
  fx.course.name,
  fx.group,
  fx.periods.closed,
  fx.periods.open,
  fx.categories.tests,
  fx.categories.homework,
  fx.columns.published,
  fx.columns.draft,
  fx.columns.old,
  fx.comment,
  fx.reason,
];

/** Everything a person or a screen reader gets from `selector`, without what people wrote. */
async function expectEnglish(page: Page, where: string, selector = 'body'): Promise<void> {
  let text = await page.evaluate((root) => {
    const element = document.querySelector(root) as HTMLElement;
    const labels = [...element.querySelectorAll('[aria-label],[placeholder],[title],[alt]')]
      .filter((el) => el.checkVisibility())
      .flatMap((el) => ['aria-label', 'placeholder', 'title', 'alt'].map((name) => el.getAttribute(name) ?? ''));
    return [element.innerText, ...labels].join('\n');
  }, selector);
  for (const written of WRITTEN) text = text.replace(new RegExp(written, 'gi'), '');
  expect(
    text.split('\n').filter((line) => SPANISH.test(line)),
    `Spanish on ${where}`,
  ).toEqual([]);
}

/** As the reader's language changing under an open screen (the app has no switch on these pages). */
async function switchLanguage(page: Page, language: 'es' | 'en', screen = 'app-gradebook-grid'): Promise<void> {
  await page.evaluate(
    async ([selector, to]) => {
      const ng = (window as unknown as { ng: { getComponent(el: Element): unknown } }).ng;
      const { i18n } = ng.getComponent(document.querySelector(selector) as Element) as {
        i18n: { load(l: string): Promise<boolean>; activate(l: string): void };
      };
      await i18n.load(to);
      i18n.activate(to);
    },
    [screen, language] as const,
  );
}

/** Gradebook requests, by method. */
function traffic(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    const match = /\/api\/v1\/(?:gradebook|grades)\b/.test(path);
    if (match && !path.endsWith('/courses')) seen.push(`${request.method()} ${path.replace(courseId, ':course')}`);
  });
  return seen;
}

const cell = (page: Page, student: { firstName: string }, column: string) =>
  page.getByRole('textbox', { name: new RegExp(`^${student.firstName} .*, ${column}$`) });
const row = (page: Page, student: { firstName: string }) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(student.firstName) }) });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('Gradebook in English @FR-LOC-001.13', () => {
  test.beforeAll(async ({ request }) => {
    teacher = { Authorization: `Bearer ${await token(request, fx.teacher.email)}` };
    admin = { Authorization: `Bearer ${await token(request, fx.admin.email)}` };
    const courses = (await (
      await request.get('/api/v1/courses', { headers: teacher, params: { search: fx.course.name, pageSize: 10 } })
    ).json()) as { data: { id: string; schoolId: string }[] };
    courseId = courses.data[0].id;
    schoolId = courses.data[0].schoolId;
    expect(schoolId).toBeTruthy();
  });

  test('the sidebar page, its statuses and a closed period', async ({ page, request }) => {
    await openGradebook(page, request);

    await expect(page).toHaveTitle('Gradebook | Skooltrak');
    await expect(page.getByTestId('period-state')).toHaveText('Open');
    await expect(page.getByTestId('period-deadline')).toHaveText(/^You can grade until [A-Z][a-z]+ \d{1,2}$/);
    await expect(row(page, NORA)).toContainText('On track');
    await expect(row(page, OMAR)).toContainText('Watch');
    await expect(row(page, PIA)).toContainText('At risk');
    await expectEnglish(page, 'the gradebook', 'main');

    const periods = (await book(request)).periods;
    await page.getByLabel('Period').selectOption(periods.find((p) => p.name === fx.periods.closed)?.id ?? '');
    await expect(page.getByTestId('period-closed-banner')).toHaveText(/^\s*Period closed on [A-Z][a-z]+ \d{1,2}\s*$/);
    await expect(button(page, 'Save draft')).toHaveCount(0);
    await expectEnglish(page, 'a closed period', 'main');
  });

  test('typed values and focus stay through a language switch, and a double click saves once', async ({ page, request }) => {
    await openGradebook(page, request);
    const seen = traffic(page);

    await cell(page, OMAR, DRAFT).fill('3.3');
    await cell(page, PIA, DRAFT).fill('9');
    await expect(page.getByText('1 invalid value')).toBeVisible();

    await switchLanguage(page, 'es');
    await expect(page.getByText('1 valor inválido')).toBeVisible();
    await expect(cell(page, OMAR, DRAFT)).toHaveValue('3.3');
    await expect(cell(page, PIA, DRAFT)).toHaveValue('9');
    await expect(cell(page, PIA, DRAFT)).toBeFocused();
    await switchLanguage(page, 'en');
    await expect(cell(page, PIA, DRAFT)).toBeFocused();
    await expectEnglish(page, 'an invalid value', 'app-gradebook-grid');
    // Only the history of the two cells focused; the grid isn't asked for again.
    expect(seen.filter((r) => !r.endsWith('/history'))).toEqual([]);

    await cell(page, PIA, DRAFT).fill('2.6');
    await expect(page.getByText('2 unsaved changes')).toBeVisible();
    await button(page, 'Save draft').dblclick();
    await expect(page.getByText('Grades saved as a draft')).toBeVisible();
    expect(seen.filter((r) => r.startsWith('PUT'))).toHaveLength(1);
    await expect(cell(page, OMAR, DRAFT)).toHaveValue('3.3');
  });

  test('a published grade asks for a reason, and the history keeps it', async ({ page, request }) => {
    await openGradebook(page, request);
    const seen = traffic(page);

    await cell(page, NORA, PUBLISHED).fill('4.9');
    await button(page, 'Save draft').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('You’re changing 1 published grade.');
    await dialog.getByRole('textbox').fill(fx.reason);
    await switchLanguage(page, 'es');
    await expect(dialog).toContainText('Motivo del cambio');
    await expect(dialog.getByRole('textbox')).toHaveValue(fx.reason);
    expect(seen.filter((r) => r.startsWith('PUT'))).toEqual([]);
    await switchLanguage(page, 'en');
    await expectEnglish(page, 'the reason dialog', 'dialog[open]');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Grades saved. Changes to published grades are in the history')).toBeVisible();

    await cell(page, NORA, PUBLISHED).focus();
    const panel = page.getByRole('complementary', { name: 'Cell details' });
    await expect(panel).toContainText('Change history');
    await expect(panel).toContainText(fx.reason);
    await expectEnglish(page, 'the cell panel', 'aside[aria-label="Cell details"]');
  });

  test('another person’s change and a period closed meanwhile each say why, keeping the values', async ({ page, request }) => {
    await openGradebook(page, request);
    await cell(page, OMAR, DRAFT).fill('3.4');

    const current = await book(request);
    const columns = current.buckets.flatMap((b) => b.columns);
    const index = columns.findIndex((c) => c.title === DRAFT);
    const omar = current.rows.find((r) => r.student.name.includes(OMAR.firstName));
    expect(omar).toBeTruthy();
    const other = await request.put(`/api/v1/gradebook/${courseId}/cells`, {
      headers: admin,
      data: {
        periodId: current.periodId,
        cells: [{ gradeId: columns[index].id, studentId: omar?.student.id, score: 3.1, updatedAt: omar?.cells[index].updatedAt }],
      },
    });
    expect(other.ok()).toBeTruthy();

    await button(page, 'Save draft').click();
    await expect(page.getByText('Someone else changed these grades. Review them before saving.')).toBeVisible();
    await expect(cell(page, OMAR, DRAFT)).toHaveValue('3.4');
    await expectEnglish(page, 'a conflict', 'app-gradebook-grid');

    // Only an ended period can be closed: the administrator ends it first, and puts its date back afterwards.
    const period = `/api/v1/periods/schools/${schoolId}/${current.periodId}`;
    const endDate = current.periods.find((p) => p.id === current.periodId)?.endDate;
    const ended = new Date(Date.now() - 3 * 86_400_000).toISOString();
    expect((await request.patch(period, { headers: admin, data: { endDate: ended } })).ok()).toBeTruthy();
    expect((await request.post(`${period}/close`, { headers: admin })).ok()).toBeTruthy();
    try {
      await button(page, 'Save draft').click();
      await expect(page.getByText(`The period ${fx.periods.open} is closed. Your changes are still here.`)).toBeVisible();
      await expect(page.getByText('Someone else changed these grades')).toHaveCount(0);
      await expect(cell(page, OMAR, DRAFT)).toHaveValue('3.4');
      await expectEnglish(page, 'a period closed meanwhile', 'app-gradebook-grid');
    } finally {
      expect((await request.post(`${period}/reopen`, { headers: admin, data: { reason: fx.reason } })).ok()).toBeTruthy();
      expect((await request.patch(period, { headers: admin, data: { endDate } })).ok()).toBeTruthy();
    }
    await button(page, 'Discard').click();
  });

  test('publishing in the course tab, once', async ({ page, request }) => {
    await signIn(page, request);
    await page.goto(`/courses/${courseId}`);
    // The course page itself is still Spanish (LOC-001-S16).
    await page.getByRole('tab', { name: 'Libro de calificaciones' }).click();
    await expect(row(page, NORA)).toContainText('On track');
    await expectEnglish(page, 'the course tab', 'app-gradebook-grid');
    const seen = traffic(page);

    await button(page, 'Publish grades').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Drafts in this period');
    await dialog.getByRole('checkbox', { name: new RegExp(DRAFT) }).check();
    await switchLanguage(page, 'es');
    await expect(dialog).toContainText('Borradores de este periodo');
    await expect(dialog.getByRole('checkbox', { name: new RegExp(DRAFT) })).toBeChecked();
    expect(seen).toEqual([]);
    await switchLanguage(page, 'en');
    await expectEnglish(page, 'the publish dialog', 'dialog[open]');
    await dialog.getByRole('button', { name: 'Publish 1 grade' }).dblclick();
    await expect(page.getByText('Grade published')).toBeVisible();
    expect(seen.filter((r) => r.startsWith('POST'))).toHaveLength(1);
  });

  test('the CSV has English headings, statuses and file name', async ({ page, request }) => {
    await openGradebook(page, request);
    const waiting = page.waitForEvent('download');
    await button(page, 'Export CSV').click();
    const download = await waiting;

    expect(download.suggestedFilename()).toMatch(/^grades-botanica-verde-e2e-.*\.csv$/);
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv).toContain(`Student,ID number,`);
    expect(csv).toContain(',Average,Status\r\n');
    expect(csv).toContain(PIA.documentId);
    expect(csv).toContain(',At risk\r\n');
    expect(csv).toContain(',Watch\r\n');
    expect(csv).toContain(',On track\r\n');
    expect(csv).toContain(',EX,');
  });

  test('a grade and its score dialog', async ({ page, request }) => {
    await openGradebook(page, request);
    await page.getByRole('link', { name: PUBLISHED }).click();
    await expect(page).toHaveTitle('Grade | Skooltrak');
    await expect(page.getByRole('heading', { name: PUBLISHED })).toBeVisible();
    await expectEnglish(page, 'a grade', 'app-grade');

    await page.getByRole('row').filter({ hasText: OMAR.firstName }).getByRole('cell').nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
    await dialog.getByRole('spinbutton').fill('9');
    await switchLanguage(page, 'es', 'app-grade');
    await expect(dialog.getByRole('button', { name: 'Guardar' })).toBeVisible();
    await expect(dialog.getByRole('spinbutton')).toHaveValue('9');
    await switchLanguage(page, 'en', 'app-grade');
    await expectEnglish(page, 'the score dialog', 'dialog[open]');

    await dialog.getByRole('spinbutton').fill('3.6');
    await dialog.getByLabel('Reason for the change').fill(fx.reason);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Grade updated')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: OMAR.firstName })).toContainText('3.6');
  });
});
