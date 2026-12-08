import { APIRequestContext, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { openRecipientSheet, signIn } from './mobile-helpers';

/**
 * COM-006-S02: avatars in the phone app. Paula sees Tomás's photo (his `User.image`, an http URL the
 * API passes through unsigned; the browser serves it from a route) or his initials on the rows, in the
 * conversation's bar, on the first message of each run of his messages, and in the recipient sheet;
 * Ana, whom the conversation is about, sits on the row's corner. Student photos and school logos need
 * object storage, which the e2e stack does not have, so their photo paths are covered by unit specs and
 * the Nest consent matrix; here they show initials. An `after` spec: it adds a channel and messages to
 * Paula's conversation with Tomás and changes his image (restored at the end). It is named to run
 * after `notifications.after` and `push-direct.after`, which count what is addressed to Paula.
 * docs/product/frd/COM-006-direct-messages-redesign.md · docs/product/slices/COM-006-S02-avatars-phone.md
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1';
const TOMAS_IMAGE = 'https://e2e.skooltrak.test/avatars/tomas.png';
const CHANNEL = 'Avatares móvil E2E';
const FIRST = 'Primer aviso de avatares (COM-006-S02).';
const SECOND = 'Segundo aviso de avatares (COM-006-S02).';
const REPLY = 'Gracias, Tomás (COM-006-S02).';
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const ana = `${data.relatedStudents[0]} E2E`;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type Bearer = { Authorization: string };
async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post(`${API}/auth/login`, { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

function userIdOf(headers: Bearer): string {
  return (JSON.parse(Buffer.from(headers.Authorization.split('.')[1], 'base64url').toString()) as { userId: string }).userId;
}

async function setImage(request: APIRequestContext, persona: keyof typeof personas, image: string) {
  const headers = await bearer(request, persona);
  const res = await request.patch(`${API}/users`, { headers, data: { id: userIdOf(headers), image } });
  expect(res.ok()).toBeTruthy();
}

const servePhotos = (page: Page) =>
  page.route('https://e2e.skooltrak.test/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));

test.use({ viewport: { width: 375, height: 800 } });

let conversationId = '';

test.beforeAll(async ({ request }) => {
  await setImage(request, 'teacher', TOMAS_IMAGE);

  // A channel without posts, so the list has a channel row to compare with (FR .12).
  const teacher = await bearer(request, 'teacher');
  const targets = (await (await request.get(`${API}/communication/channels/targets?scope=CLASS_GROUP`, { headers: teacher })).json()) as {
    id: string;
    name: string;
  }[];
  const group = targets.find((t) => t.name === data.classGroups.related);
  expect(group, '7°A is a target of the teacher').toBeTruthy();
  const channel = await request.post(`${API}/communication/channels`, {
    headers: teacher,
    data: { name: CHANNEL, scope: 'CLASS_GROUP', targetId: group?.id, audienceStudents: false, audienceParents: true },
  });
  expect(channel.ok(), await channel.text()).toBeTruthy();

  // One run of two messages from Tomás, after one of Paula's, whatever the earlier specs left.
  const list = (await (await request.get(`${API}/communication/direct`, { headers: teacher })).json()) as {
    id: string;
    student: { name: string } | null;
  }[];
  conversationId = list.find((c) => c.student?.name === ana)?.id ?? '';
  expect(conversationId).not.toBe('');
  const paula = await bearer(request, 'parent');
  for (const [headers, body] of [
    [paula, REPLY],
    [teacher, FIRST],
    [teacher, SECOND],
  ] as const) {
    const res = await request.post(`${API}/communication/direct/${conversationId}/messages`, { headers, data: { body } });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
});

test.afterAll(async ({ request }) => {
  await setImage(request, 'teacher', '');
});

async function mensajes(page: Page): Promise<Locator> {
  await servePhotos(page);
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  await expect(page.getByTestId('messages')).toBeVisible();
  return page.getByRole('list', { name: 'Conversaciones' });
}

const directRow = (list: Locator) =>
  list
    .getByRole('listitem')
    .filter({ hasText: `Sobre ${ana}` })
    .filter({ hasText: teacherName });

test("a direct row shows the teacher's photo at 48 and Ana on its corner; a channel row keeps its tile @FR-COM-006.1 @FR-COM-006.2 @FR-COM-006.12", async ({
  page,
}) => {
  const list = await mensajes(page);
  const avatar = directRow(list).locator('mob-row-avatar');
  await expect(avatar.locator(`.face img[src="${TOMAS_IMAGE}"]`)).toBeVisible();
  const box = await avatar.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(48);
  // The student on the corner: 22 px, initials without a photo (no object storage here).
  const corner = avatar.locator('ui-avatar.corner');
  await expect(corner).toHaveText(/^\s*AE\s*$/);
  expect(Math.round((await corner.boundingBox())?.width ?? 0)).toBe(22);

  const channel = list.getByRole('listitem').filter({ hasText: CHANNEL }).locator('mob-row-avatar');
  await expect(channel).toHaveClass(/channel/);
  await expect(channel.locator('ui-icon')).toBeVisible();
  await expect(channel.locator('img')).toHaveCount(0);
  await expect(channel.locator('ui-avatar.corner')).toHaveCount(0);
});

test('the row falls back to initials, with no broken image, when the photo does not load @FR-COM-006.4', async ({ page }) => {
  await page.route('https://e2e.skooltrak.test/**', (route) => route.abort());
  await signIn(page, personas.parent.email);
  await page.getByTestId('messages-tab').click();
  const avatar = directRow(page.getByRole('list', { name: 'Conversaciones' })).locator('mob-row-avatar');
  await expect(avatar.locator('.face')).toContainText('TD');
  await expect(avatar.locator('img')).toHaveCount(0);
});

test('the bar shows the photo and "Sobre {student} · {label}", and the first message of a run carries the avatar @FR-COM-006.1 @FR-COM-006.2 @FR-COM-006.14', async ({
  page,
}) => {
  const list = await mensajes(page);
  await directRow(list).click();
  const bar = page.locator('mob-thread-bar');
  await expect(bar.getByRole('heading', { name: teacherName })).toBeVisible();
  await expect(bar.locator(`mob-row-avatar img[src="${TOMAS_IMAGE}"]`)).toBeVisible();
  // COM-006 FR .14: the line carries the counterpart's label (Tomás teaches Ana the maths course).
  await expect(bar).toContainText(`Sobre ${ana} · ${data.courses.teacherOwn.name}`);

  const thread = page.getByRole('log', { name: 'Mensajes' });
  const message = (text: string) => thread.locator('[data-message]').filter({ hasText: text });
  // Tomás's first message of the run: avatar (32 px) and name; the second keeps the place, nothing more.
  const first = message(FIRST);
  await expect(first.getByTestId('thread-avatar').locator(`img[src="${TOMAS_IMAGE}"]`)).toBeVisible();
  expect(Math.round((await first.getByTestId('thread-avatar').boundingBox())?.width ?? 0)).toBe(32);
  await expect(first.getByTestId('thread-sender')).toHaveText(teacherName);
  await expect(message(SECOND).getByTestId('thread-avatar')).toHaveCount(0);
  await expect(message(SECOND).getByTestId('thread-sender')).toHaveCount(0);
  // Her own message: neither avatar nor name.
  await expect(message(REPLY)).toBeVisible();
  await expect(message(REPLY).getByTestId('thread-avatar')).toHaveCount(0);
  await expect(message(REPLY).getByTestId('thread-sender')).toHaveCount(0);
});

test("the school inbox shows the school's crest, never a handler @FR-COM-006.3", async ({ page }) => {
  const list = await mensajes(page);
  const row = list.getByRole('listitem').filter({ hasText: 'Personal de la escuela' }).first();
  // `school-inbox.after` (it runs before this project) leaves Paula's question about Ana.
  await expect(row.locator('mob-row-avatar mob-school-crest')).toBeVisible();
  await expect(row.locator('mob-row-avatar .face')).toHaveCount(0);
  await expect(row).not.toContainText(`${personas.staff.firstName} ${personas.staff.lastName}`);

  await row.click();
  const bar = page.locator('mob-thread-bar');
  await expect(bar.locator('mob-school-crest')).toBeVisible();
  await expect(page.getByTestId('direct')).not.toContainText(`${personas.staff.firstName} ${personas.staff.lastName}`);
});

test('the recipient sheet shows the teacher photo and the school crest @FR-COM-006.1 @FR-COM-006.3', async ({ page }) => {
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  const tomas = sheet.getByRole('radio', { name: new RegExp(`^${teacherName}`) });
  await expect(tomas.locator(`ui-avatar img[src="${TOMAS_IMAGE}"]`)).toBeVisible();
  expect(Math.round((await tomas.locator('ui-avatar').boundingBox())?.width ?? 0)).toBe(44);
  const school = sheet.getByRole('radio', { name: /^Personal de la escuela/ });
  // The inbox is offered once the school has a handler (`school-inbox.after` adds it).
  await expect(school.locator('ui-avatar.ui-avatar--square')).toBeVisible();
});
