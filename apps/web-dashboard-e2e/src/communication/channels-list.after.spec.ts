import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S04: the channels list grouped by level, with search, filters and rich rows
 * (docs/product/slices/COM-005-S04-channels-list.md). The teacher manages a group channel, a course
 * channel, an assignment's Q&A channel and an archived group channel, all created here through the API;
 * `parent` (Paula, guardian of Ana, who is in the group) lists them as a member. The other specs leave many
 * channels behind, so every check looks at these channels by name, never at totals. An `after` spec: it
 * adds channels the other specs count.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const DAY = 86_400_000;
const GROUP = 'Grupo Lista E2E';
const COURSE = 'Curso Lista E2E';
const ARCHIVED = 'Archivado Lista E2E';
const ASSIGNMENT_TITLE = 'Guía Lista E2E';
const POST = '**Gira** al Biomuseo, [permiso](https://example.com/permiso) firmado.';
const PLAIN_POST = 'Gira al Biomuseo, permiso firmado.';

type Headers = Record<string, string>;
type Summary = { id: string; name: string; scope: string; assignmentId: string | null; assignmentKey: string | null };

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let teacher: Headers;
let key = '';

async function targetId(request: APIRequestContext, scope: string, name: string) {
  const targets = (await (await request.get(`${API}/channels/targets`, { headers: teacher, params: { scope } })).json()) as { id: string; name: string }[];
  const id = targets.find((t) => t.name === name)?.id;
  expect(id, `${scope} ${name}`).toBeTruthy();
  return id as string;
}

async function createChannel(request: APIRequestContext, scope: string, name: string, over: Record<string, unknown> = {}) {
  const res = await request.post(`${API}/channels`, {
    headers: teacher,
    data: {
      scope,
      targetId: await targetId(request, scope, scope === 'COURSE' ? data.courses.teacherOwn.name : data.classGroups.related),
      name,
      audienceStudents: true,
      audienceParents: true,
      studentsCanReply: false,
      parentsCanReply: true,
      replyVisibility: 'PRIVATE',
      ...over,
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { id: string }).id;
}

async function publish(request: APIRequestContext, id: string, body: string, requiresConfirmation = false) {
  const res = await request.post(`${API}/channels/${id}/posts`, { headers: teacher, data: { body, requiresConfirmation } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

test.beforeAll(async ({ request }) => {
  teacher = await bearer(request, 'teacher');
  const groupId = await targetId(request, 'CLASS_GROUP', data.classGroups.related);
  const courseId = await targetId(request, 'COURSE', data.courses.teacherOwn.name);
  const courses = (await (await request.get('/api/v1/courses', { headers: teacher, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })).json()) as {
    data: { id: string; teacherId?: string | null }[];
  };

  const groupChannel = await createChannel(request, 'CLASS_GROUP', GROUP);
  await publish(request, groupChannel, POST, true);
  await publish(request, await createChannel(request, 'COURSE', COURSE, { audienceParents: false, parentsCanReply: false, studentsCanReply: true, replyVisibility: 'PUBLIC' }), 'Repaso del parcial.');

  const archivedChannel = await createChannel(request, 'CLASS_GROUP', ARCHIVED);
  await publish(request, archivedChannel, 'Aviso del año pasado.');
  expect((await request.patch(`${API}/channels/${archivedChannel}`, { headers: teacher, data: { archived: true } })).ok()).toBeTruthy();

  // The assignment's Q&A channel closes 3 days after its latest date (BR-COM-003.11).
  const assignment = await request.post('/api/v1/assignments', {
    headers: teacher,
    data: {
      title: ASSIGNMENT_TITLE,
      details: '',
      type: 'HOMEWORK',
      date: new Date().toISOString(),
      courseId,
      schoolId: 'ignored',
      requireSubmission: false,
      teacherId: courses.data.find((c) => c.id === courseId)?.teacherId ?? undefined,
      groupDates: [{ date: new Date(Date.now() + 2 * DAY).toISOString(), classGroupId: groupId }],
    },
  });
  expect(assignment.ok(), await assignment.text()).toBeTruthy();
  const assignmentId = ((await assignment.json()) as { id: string }).id;
  const mine = (await (await request.get(`${API}/channels`, { headers: teacher })).json()) as Summary[];
  key = mine.find((c) => c.scope === 'ASSIGNMENT' && c.assignmentId === assignmentId)?.assignmentKey ?? '';
  expect(key).toBeTruthy();
});

const headings = (page: import('@playwright/test').Page) => page.locator('main h2');
// List rows only: the attention panel links to the same channels with ?post=…&thread=…
const row = (page: import('@playwright/test').Page, name: string) => page.locator('main a[href^="/communication/channels/"]:not([href*="?"])').filter({ hasText: name });

test.describe('as the teacher', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('groups by level in order and leaves archived channels out @FR-COM-005.10 @BR-COM-005.5', async ({ page }) => {
    await page.goto('/communication/channels');
    await expect(row(page, GROUP)).toBeVisible();
    const titles = await headings(page).allTextContents();
    const at = (title: string) => titles.findIndex((t) => t.includes(title));
    expect(at('Grupos')).toBeGreaterThanOrEqual(0);
    expect(at('Grupos')).toBeLessThan(at('Cursos'));
    expect(at('Cursos')).toBeLessThan(at('Preguntas de asignaciones'));
    await expect(row(page, COURSE)).toBeVisible();
    await expect(row(page, ASSIGNMENT_TITLE)).toBeVisible();
    await expect(row(page, ARCHIVED)).toHaveCount(0);
  });

  test('filters with counts, archived only under Archivados, and search @FR-COM-005.11 @BR-COM-005.6', async ({ page }) => {
    await page.goto('/communication/channels');
    const filters = page.getByRole('tablist', { name: 'Filtrar canales' });
    for (const name of [/^Todos \d+$/, /^Por responder \d+$/, /^Falta confirmar \d+$/, /^Archivados \d+$/]) {
      await expect(filters.getByRole('tab', { name })).toBeVisible();
    }
    // the group's post asks for confirmation and nobody has confirmed it
    await filters.getByRole('tab', { name: /^Falta confirmar/ }).click();
    await expect(row(page, GROUP)).toBeVisible();
    await expect(row(page, COURSE)).toHaveCount(0);

    await filters.getByRole('tab', { name: /^Archivados/ }).click();
    await expect(row(page, ARCHIVED)).toBeVisible();
    await expect(row(page, GROUP)).toHaveCount(0);
    await expect(page).toHaveURL(/filter=archived/);

    await filters.getByRole('tab', { name: /^Todos/ }).click();
    await page.getByRole('searchbox', { name: 'Buscar canal' }).fill('lista e2e');
    await expect(row(page, GROUP)).toBeVisible();
    await expect(row(page, ARCHIVED)).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Buscar canal' }).fill(data.courses.teacherOwn.name.slice(0, 5).toLowerCase());
    await expect(row(page, COURSE)).toBeVisible();
    await expect(row(page, ASSIGNMENT_TITLE)).toBeVisible();
    await expect(row(page, GROUP)).toHaveCount(0);

    await page.getByRole('searchbox', { name: 'Buscar canal' }).fill('zzzz sin canal');
    await expect(page.getByText('Ningún canal coincide con «zzzz sin canal»')).toBeVisible();
  });

  test("a manager's row shows reach, reply rule, the post without markers and its read figures @FR-COM-005.12 @BR-COM-005.10", async ({ page }) => {
    await page.goto('/communication/channels');
    const group = row(page, GROUP);
    await expect(group).toContainText(`Grupo · ${data.classGroups.related} · Estudiantes y acudientes · Responden acudientes, en privado`);
    await expect(group).toContainText(`Tú: ${PLAIN_POST}`);
    await expect(group).not.toContainText('**');
    await expect(group).toContainText(/Leído 0 de \d+\s+·\s+Confirmado 0/);
    await expect(group.getByRole('progressbar')).toHaveCount(1);
    await expect(group).toContainText('Hoy,');

    await expect(row(page, COURSE)).toContainText('Responden estudiantes, en público');
    // the course's last post doesn't ask for confirmation: only the read figure
    await expect(row(page, COURSE)).toContainText(/Leído 0 de \d+\s*$/);
  });

  test("an assignment's row shows its key in mono and when it closes @FR-COM-005.12 @BR-COM-005.10", async ({ page }) => {
    await page.goto('/communication/channels');
    const assignment = row(page, ASSIGNMENT_TITLE);
    await expect(assignment.locator('.font-mono')).toHaveText(key);
    await expect(assignment.getByText(/^Cierra el \d{1,2} \p{L}+$/u)).toBeVisible();
  });

  test('tiles: initials on teal for a group, course colour and icon for courses and assignments @BR-COM-005.7', async ({ page }) => {
    await page.goto('/communication/channels');
    const group = row(page, GROUP).locator('ui-channel-tile');
    await expect(group).toHaveAttribute('data-scope', 'CLASS_GROUP');
    await expect(group).toHaveText(/^\s*7E\s*$/);
    await expect(group).toHaveCSS('width', '44px');
    await expect(group).toHaveCSS('height', '44px');
    for (const name of [COURSE, ASSIGNMENT_TITLE]) {
      const tile = row(page, name).locator('ui-channel-tile');
      await expect(tile.locator('ui-icon')).toBeVisible();
      await expect(tile).toHaveText(/^\s*$/);
    }
  });

  test('each row opens its channel @FR-COM-005.12', async ({ page }) => {
    await page.goto('/communication/channels');
    await row(page, COURSE).click();
    await expect(page).toHaveURL(/\/communication\/channels\/[^/?]+$/);
    await expect(page.getByRole('heading', { name: COURSE })).toBeVisible();
  });
});

test.describe('as the parent', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('has only Todos and Archivados, and "{n} sin leer" on the group channel @FR-COM-005.11 @BR-COM-005.10', async ({ page }) => {
    await page.goto('/communication/channels');
    const filters = page.getByRole('tablist', { name: 'Filtrar canales' });
    await expect(filters.getByRole('tab', { name: /^Todos \d+$/ })).toBeVisible();
    await expect(filters.getByRole('tab', { name: /^Archivados \d+$/ })).toBeVisible();
    await expect(filters.getByRole('tab')).toHaveCount(2);

    const group = row(page, GROUP);
    await expect(group).toContainText('1 sin leer');
    // members don't see read figures or "por responder"
    await expect(group.getByRole('progressbar')).toHaveCount(0);
    await expect(group).not.toContainText('por responder');
    await expect(group).toContainText(`${personas.teacher.firstName}`);
    await expect(group).toContainText(PLAIN_POST);
    await expect(row(page, ARCHIVED)).toHaveCount(0);
    await filters.getByRole('tab', { name: /^Archivados/ }).click();
    await expect(row(page, ARCHIVED)).toBeVisible();
  });
});
