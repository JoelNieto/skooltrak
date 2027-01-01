import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { expectEnglish, signIn, token } from '../support/english-teacher';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S16 — the course list and a course's page in English.
 * docs/product/slices/LOC-001-S16-courses-files-groups.md
 *
 * Reads only: the teacher of `data.englishGradebook`, the student of `data.englishStudent` and the guardian of
 * `data.englishFamily`, each in an organization of their own.
 */
const fx = data.englishGradebook;

test.use({ storageState: { cookies: [], origins: [] } });

async function signInAs(page: Page, request: APIRequestContext, email: string) {
  const login = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
}

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
const tab = (page: Page, name: string | RegExp) => page.getByRole('tab', { name });

async function openCourse(page: Page, request: APIRequestContext) {
  const res = await request.get('/api/v1/courses', {
    headers: { Authorization: `Bearer ${await token(request, fx.teacher.email)}` },
  });
  const { data: courses } = (await res.json()) as { data: { id: string; name: string }[] };
  const course = courses.find((one) => one.name === fx.course.name) as { id: string };
  await signIn(page, request);
  await page.goto(`/courses/${course.id}`);
  await expect(heading(page, fx.course.name)).toBeVisible();
}

test('the teacher reads the course list in English', async ({ page, request }) => {
  await signIn(page, request);
  await page.goto('/courses');
  await expect(heading(page, 'Courses')).toBeVisible();
  await expect(page.getByPlaceholder('Search by name or code')).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(fx.course.name) }).first()).toBeVisible();
  await expectEnglish(page, 'the course list', 'main');
});

test('the teacher reads every tab of a course in English', async ({ page, request }) => {
  await openCourse(page, request);
  await expect(page).toHaveTitle(`${fx.course.name} | Skooltrak`);
  await expect(page.getByRole('button', { name: 'New assignment' })).toBeVisible();

  const tabs: [name: string | RegExp, ready: () => Promise<void>][] = [
    ['Gradebook', () => expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible()],
    ['Calendar', () => expect(page.getByRole('region', { name: 'Course calendar' })).toBeVisible()],
    ['Attendance', () => expect(page.getByRole('button', { name: 'New attendance' })).toBeVisible()],
    [/^Channels/, () => expect(page.getByText(fx.channel)).toBeVisible()],
    [/^Participants/, () => expect(page.getByPlaceholder('Search by name')).toBeVisible()],
    ['Files', () => expect(page.getByText(fx.file)).toBeVisible()],
    ['Quizzes', () => expect(page.getByRole('tabpanel').getByRole('button').first()).toBeVisible()],
    ['Weighting', () => expect(page.getByRole('tabpanel').getByRole('cell', { name: fx.categories.tests })).toBeVisible()],
  ];
  for (const [name, ready] of tabs) {
    await tab(page, name).click();
    await ready();
    await expect(page.locator('[uiTableSkeleton], [uiSkeleton]')).toHaveCount(0);
    await expectEnglish(page, `the ${String(name)} tab`, 'main');
  }
});

const family = [
  { who: 'a student', email: data.englishStudent.email, course: data.englishStudent.course.name },
  { who: 'a guardian', email: data.englishFamily.email, course: undefined },
];

for (const { who, email, course } of family) {
  test(`${who} reads every tab of a course in English`, async ({ page, request }) => {
    await signInAs(page, request, email);
    await page.goto('/courses');
    const card = page.locator('main a[href^="/courses/"]');
    await (course ? card.filter({ hasText: course }) : card).first().click();
    await expect(tab(page, 'Overview')).toBeVisible();

    const tabs: [name: string | RegExp, ready: string | RegExp][] = [
      ['Overview', 'Coming up'],
      [/^Assignments/, /Upcoming|No assignments/],
      ['Grades', /Published grades|Grading scale not set up|Period average/],
      [/^Channels/, /channels/i],
      [/^Participants/, /Teachers/],
      ['Resources', /No files in this course yet|Filter files|Couldn’t load the information/],
    ];
    for (const [name, ready] of tabs) {
      await tab(page, name).click();
      await expect(page.getByRole('tabpanel').getByText(ready).or(page.getByRole('tabpanel').getByRole('search', { name: ready })).first()).toBeVisible();
      await expect(page.locator('[uiTableSkeleton], [uiSkeleton]')).toHaveCount(0);
      // The menu beside it and the course's own header are read with it; what people wrote stays as written.
      const english = (await page.locator('main').innerText())
        // The periods are the school's own names ("Periodo E2E").
        .replace(/Periodo E2E[^\n]*/g, '')
        .split('\n');
      expect(
        english.filter((line) => /\b(Resumen|Asignaciones|Calificaciones|Participantes|Recursos|Docentes?|Próximas|Pasadas|Periodo|Promedio|Sin|Aún|Pendiente|Entregada|Vencida|Ver|Buscar|Archivos|Todos los días)\b/.test(line)),
        `Spanish on ${who}'s ${String(name)} tab`,
      ).toEqual([]);
    }
  });
}
