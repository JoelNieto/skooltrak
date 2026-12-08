import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-006-S01: avatars in direct messages. Tomás (teacher) and Paula (parent) have the seeded
 * conversation about Ana; Paula's `User.image` is set here (an http URL, which the API passes through
 * unsigned) and the browser serves it from a route. Student photos need object storage, which the
 * e2e stack does not have, so the student's photo is covered by the Nest specs (consent matrix);
 * here the student's corner avatar shows initials. An `after` spec: opening the conversation marks it
 * read for the teacher, and it changes Paula's image (restored at the end).
 * docs/product/frd/COM-006-direct-messages-redesign.md · docs/product/slices/COM-006-S01-avatars-web.md
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const PAULA_IMAGE = 'https://e2e.skooltrak.test/avatars/paula.png';
const parentName = `${personas.parent.firstName} ${personas.parent.lastName}`;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type Bearer = { Authorization: string };
async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

function userIdOf(headers: Bearer): string {
  return (JSON.parse(Buffer.from(headers.Authorization.split('.')[1], 'base64url').toString()) as { userId: string }).userId;
}

async function setImage(request: APIRequestContext, persona: keyof typeof personas, image: string) {
  const headers = await bearer(request, persona);
  const res = await request.patch('/api/v1/users', { headers, data: { id: userIdOf(headers), image } });
  expect(res.ok()).toBeTruthy();
}

const servePhotos = (page: Page) =>
  page.route('https://e2e.skooltrak.test/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));

const anaRow = (page: Page) => page.getByRole('complementary', { name: 'Conversaciones' }).getByRole('link', { name: /Sobre Ana E2E/ });

test.beforeAll(async ({ request }) => {
  await setImage(request, 'parent', PAULA_IMAGE);
});
test.afterAll(async ({ request }) => {
  await setImage(request, 'parent', '');
});

test.describe('as the teacher', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test("shows the parent's photo in the row, the header and the first message of each run @FR-COM-006.1", async ({ page }) => {
    await servePhotos(page);
    await page.goto('/communication/direct');
    await expect(anaRow(page).locator(`ui-avatar img[src="${PAULA_IMAGE}"]`)).toBeVisible();

    await anaRow(page).click();
    await expect(page.getByRole('heading', { name: parentName })).toBeVisible();
    await expect(page.locator('header').locator(`ui-avatar img[src="${PAULA_IMAGE}"]`)).toBeVisible();

    // The parent's message carries her avatar and name; the teacher's own message has neither.
    const thread = page.locator('lib-thread-scroll-pane');
    await expect(thread.getByText('Buenos días, le escribo por el taller.')).toBeVisible();
    const parentMessages = thread.locator('lib-message-bubble').filter({ hasText: parentName });
    await expect(parentMessages).toHaveCount(1);
    await expect(thread.locator('ui-avatar')).toHaveCount(1);
    await expect(thread.locator('ui-avatar img')).toHaveAttribute('src', PAULA_IMAGE);
    await expect(thread.locator('lib-message-bubble').filter({ hasText: 'Buenos días, le escribo por el taller.' }).locator('p.type-caption')).toHaveCount(0);
  });

  test('shows initials when the photo fails to load @FR-COM-006.1 @FR-COM-006.4', async ({ page }) => {
    await page.route('https://e2e.skooltrak.test/**', (route) => route.abort());
    await page.goto('/communication/direct');
    const avatar = anaRow(page).locator('ui-avatar').first();
    await expect(avatar).toHaveText('PA');
    await expect(avatar.locator('img')).toHaveCount(0);
  });

  test("shows the student's avatar on the row's corner and the header chip @FR-COM-006.2", async ({ page }) => {
    await servePhotos(page);
    await page.goto('/communication/direct');
    const corner = anaRow(page).locator('ui-avatar-stack ui-avatar[corner]');
    await expect(corner).toHaveText('AE');

    await anaRow(page).click();
    await expect(page.getByTestId('student-chip')).toContainText(/^\s*AE\s*Sobre Ana E2E · 7°A E2E\s*$/);
  });

  test("sends no photo of the student whose consent isn't Autorizado, and never the raw keys @FR-COM-006.2 @BR-COM-006.1", async ({ request }) => {
    const teacher = await bearer(request, 'teacher');
    const text = await (await request.get(`${API}/direct`, { headers: teacher })).text();
    const rows = JSON.parse(text) as { student: { name: string; group: string | null; imageUrl: string | null } | null }[];
    const ana = rows.find((r) => r.student?.name === 'Ana E2E')?.student;
    expect(ana).toMatchObject({ group: '7°A E2E', imageUrl: null });
    expect(text).not.toContain('profile-photos/');
  });
});

test.describe('as the parent', () => {
  test.use({ storageState: storageStatePath('parent') });

  test("shows the teacher's initials when there is no photo @FR-COM-006.1", async ({ page }) => {
    await servePhotos(page);
    await page.goto('/communication/direct');
    const row = page.getByRole('complementary', { name: 'Conversaciones' }).getByRole('link', { name: new RegExp(`${teacherName}.*Sobre Ana E2E`) });
    await expect(row.locator('ui-avatar').first()).toHaveText('TD');
  });
});

test('another teacher cannot open the conversation @BR-COM-003.9', async ({ request }) => {
  const teacher = await bearer(request, 'teacher');
  const list = (await (await request.get(`${API}/direct`, { headers: teacher })).json()) as { id: string; student: { name: string } | null }[];
  const id = list.find((c) => c.student?.name === 'Ana E2E')?.id ?? '';
  expect(id).not.toBe('');
  const other = await bearer(request, 'otherTeacher');
  expect((await request.get(`${API}/direct/${id}`, { headers: other })).status()).toBe(404);
});
