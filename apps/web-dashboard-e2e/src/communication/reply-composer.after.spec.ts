import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S03: `lib-composer` in reply size for channel replies, direct messages and the school inbox.
 * It creates two channels (PRIVATE and PUBLIC) the parent lists and writes replies, so it runs with the
 * other message writers (`after-reply-composer`, once the direct and inbox specs have left their
 * conversations).
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const COURSE = data.courses.teacherOwn.name;
const PRIVATE_NAME = 'Respuestas privadas E2E';
const PUBLIC_NAME = 'Respuestas públicas E2E';
const PRIVATE_POST = 'Aviso privado para responder (COM-005-S03).';
const PUBLIC_POST = 'Aviso público para responder (COM-005-S03).';
const parentName = `${personas.parent.firstName} ${personas.parent.lastName}`;
const PLACEHOLDER = 'Escribe una respuesta…';

const NOTE_PRIVATE = 'Tu respuesta solo la ven los docentes del canal';
const NOTE_PUBLIC = 'Todos los miembros del canal ven tu respuesta';
const NOTE_MANAGER = `Conversación privada con ${parentName} · solo la ven ${parentName} y los docentes del canal`;

type Headers = { Authorization: string };

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function createChannel(request: APIRequestContext, headers: Headers, name: string, replyVisibility: 'PRIVATE' | 'PUBLIC', post: string) {
  const targets = (await (await request.get(`${API}/channels/targets?scope=COURSE`, { headers })).json()) as { id: string; name: string }[];
  const targetId = targets.find((t) => t.name === COURSE)?.id;
  expect(targetId).toBeTruthy();
  const created = await request.post(`${API}/channels`, {
    headers,
    data: {
      scope: 'COURSE',
      targetId,
      name,
      audienceStudents: true,
      audienceParents: true,
      studentsCanReply: true,
      parentsCanReply: true,
      replyVisibility,
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const id = ((await created.json()) as { id: string }).id;
  const published = await request.post(`${API}/channels/${id}/posts`, { headers, data: { body: post } });
  expect(published.ok(), await published.text()).toBeTruthy();
  return id;
}

let privateId = '';
let publicId = '';

/** Opens the channel and the replies of its only post. */
async function openReplies(page: Page, channelId: string, postBody: string) {
  await page.goto(`/communication/channels/${channelId}`);
  const post = page.getByRole('article').filter({ hasText: postBody });
  await post.getByRole('button', { name: /^(Responder|Respuestas|Sin respuestas|Tu conversación|\d+ (conversaci|respuesta))/ }).click();
  return post;
}

test.describe('the channels exist', () => {
  test('the teacher creates a PRIVATE and a PUBLIC channel with a post each', async ({ request }) => {
    const headers = await bearer(request, 'teacher');
    privateId = await createChannel(request, headers, PRIVATE_NAME, 'PRIVATE', PRIVATE_POST);
    publicId = await createChannel(request, headers, PUBLIC_NAME, 'PUBLIC', PUBLIC_POST);
  });
});

test.describe('The parent replies on a desktop browser @FR-COM-005.8 @FR-COM-005.9', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('PRIVATE: the line, the Aa toolbar and Enter sends', async ({ page }) => {
    const post = await openReplies(page, privateId, PRIVATE_POST);
    await expect(post.getByText(NOTE_PRIVATE)).toBeVisible();
    await expect(post.locator('lib-composer[data-size=reply]')).toHaveCount(1);
    // One rounded box with Aa and a round send button; no footer or initials.
    await expect(post.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    await expect(post.locator('lib-composer .lib-composer-footer')).toHaveCount(0);

    await expect(post.getByRole('toolbar')).toHaveCount(0);
    const aa = post.getByRole('button', { name: 'Formato', exact: true });
    await expect(aa).toHaveAttribute('aria-pressed', 'false');
    await aa.click();
    await expect(aa).toHaveAttribute('aria-pressed', 'true');
    await expect(post.getByRole('toolbar', { name: 'Formato del mensaje' })).toBeVisible();
    await aa.click();
    await expect(post.getByRole('toolbar')).toHaveCount(0);

    const box = post.getByRole('textbox', { name: PLACEHOLDER });
    await box.fill('Gracias, la llevo mañana.');
    await box.press('Shift+Enter');
    await box.pressSequentially('Saludos.');
    await box.press('Enter');
    await expect(post.getByText('Gracias, la llevo mañana.')).toBeVisible();
    // The draft is gone once the server saved.
    await expect(box).toHaveText('');
  });

  test('PUBLIC: every member sees the reply', async ({ page }) => {
    const post = await openReplies(page, publicId, PUBLIC_POST);
    await expect(post.getByText(NOTE_PUBLIC)).toBeVisible();
  });
});

test.describe('The parent replies on a touch device @FR-COM-005.8', () => {
  test.use({ storageState: storageStatePath('parent'), hasTouch: true, isMobile: true });

  test('Enter adds a line and only Enviar sends', async ({ page }) => {
    const post = await openReplies(page, publicId, PUBLIC_POST);
    const box = post.getByRole('textbox', { name: PLACEHOLDER });
    await box.fill('Primera línea táctil');
    await box.press('Enter');
    await expect(box.locator('p')).toHaveCount(2);
    await expect(post.getByText('Primera línea táctil')).toBeVisible();
    // Still a draft: the box keeps its text and has not been cleared.
    await box.pressSequentially('Segunda línea táctil');
    await post.getByRole('button', { name: 'Enviar' }).click();
    await expect(box).toHaveText('');
    await expect(post.getByText('Segunda línea táctil')).toBeVisible();
  });
});

test.describe('The teacher reads who sees the reply @FR-COM-005.9', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test("a manager in a member's private conversation names the member", async ({ page }) => {
    const post = await openReplies(page, privateId, PRIVATE_POST);
    await expect(post.getByText(NOTE_MANAGER)).toBeVisible();
    await expect(post.getByRole('textbox', { name: `Responder a ${parentName}…` })).toBeVisible();
  });

  test('a manager replying in a PUBLIC channel gets the PUBLIC line', async ({ page }) => {
    const post = await openReplies(page, publicId, PUBLIC_POST);
    await expect(post.getByText(NOTE_PUBLIC).first()).toBeVisible();
  });

  test('direct messages use the same box', async ({ page }) => {
    await page.goto('/communication/direct');
    await page.getByRole('link', { name: /Sobre Beto E2E/ }).click();
    const composer = page.locator('lib-composer[data-size=reply]');
    await expect(composer).toHaveCount(1);
    await expect(composer.getByRole('textbox', { name: 'Escribe un mensaje…' })).toBeVisible();
    await expect(composer.getByRole('button', { name: 'Formato', exact: true })).toBeVisible();
    await expect(composer.getByRole('button', { name: 'Enviar' })).toBeVisible();
  });
});

test.describe('The office staff answer in the school inbox @FR-COM-005.8', () => {
  test.use({ storageState: storageStatePath('staff') });

  test('the inbox uses the same box', async ({ page }) => {
    await page.goto('/communication/inbox');
    // An open question left by school-inbox.after.
    await page.locator('a[href^="/communication/inbox/"]').first().click();
    const composer = page.locator('lib-composer[data-size=reply]');
    await expect(composer).toHaveCount(1);
    await expect(composer.getByRole('textbox', { name: 'Escribe un mensaje…' })).toBeVisible();
    await expect(composer.getByRole('button', { name: 'Formato', exact: true })).toBeVisible();
    await expect(composer.getByRole('button', { name: 'Enviar' })).toBeVisible();
  });
});
