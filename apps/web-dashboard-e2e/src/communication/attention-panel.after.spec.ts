import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S05: *Esperan tu respuesta* and *Falta confirmar* beside the channels list
 * (docs/product/slices/COM-005-S05-attention-panel.md). The teacher manages a PRIVATE group channel; `parent`
 * (Paula, guardian of Ana, who is in the group) replies there and the teacher's post asks for confirmation,
 * both created through the API. The other specs leave waiting replies behind (the panel lists the three
 * oldest), so what waits is checked by the total going up by one and the panel agreeing with the API, never
 * by one fixed item. Ages over 24 h and the 30-day window can't be made through the API: unit tests cover
 * them. An `after` spec: it adds a waiting reply that other specs would count.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const CHANNEL = 'Atención S05 E2E';
const POST = 'Confirmen la salida al Biomuseo.';
const QUESTION = '¿Hay que llevar almuerzo?';

type Headers = Record<string, string>;
interface Attention {
  toAnswer: { total: number; items: { channelId: string; channelName: string; postId: string; threadUserId: string | null; author: { name: string } | null; preview: string; createdAt: string }[] };
  unconfirmed: { channelId: string; channelName: string; postId: string; preview: string; confirmed: number; audience: number; createdAt: string }[];
}

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

const attention = async (request: APIRequestContext, who: Headers, take = 3) =>
  (await (await request.get(`${API}/channels/attention`, { headers: who, params: { take } })).json()) as Attention;

let teacher: Headers;
let parent: Headers;
let channelId = '';
let postId = '';
let totalBefore = 0;

test.beforeAll(async ({ request }) => {
  teacher = await bearer(request, 'teacher');
  parent = await bearer(request, 'parent');
  totalBefore = (await attention(request, teacher)).toAnswer.total;

  const targets = (await (await request.get(`${API}/channels/targets`, { headers: teacher, params: { scope: 'CLASS_GROUP' } })).json()) as { id: string; name: string }[];
  const res = await request.post(`${API}/channels`, {
    headers: teacher,
    data: {
      scope: 'CLASS_GROUP',
      targetId: targets.find((t) => t.name === data.classGroups.related)?.id,
      name: CHANNEL,
      audienceStudents: true,
      audienceParents: true,
      studentsCanReply: false,
      parentsCanReply: true,
      replyVisibility: 'PRIVATE',
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  channelId = ((await res.json()) as { id: string }).id;

  const post = await request.post(`${API}/channels/${channelId}/posts`, { headers: teacher, data: { body: POST, requiresConfirmation: true } });
  expect(post.ok(), await post.text()).toBeTruthy();
  postId = ((await post.json()) as { id: string }).id;

  const reply = await request.post(`${API}/channels/${channelId}/posts/${postId}/replies`, { headers: parent, data: { body: QUESTION } });
  expect(reply.ok(), await reply.text()).toBeTruthy();
});

const panel = (page: Page) => page.locator('app-channels-attention');
const card = (page: Page, title: string) => panel(page).locator('section').filter({ has: page.getByRole('heading', { name: title }) });

test('the API counts the parent\'s reply and the unconfirmed post @FR-COM-005.13 @BR-COM-005.6', async ({ request }) => {
  const result = await attention(request, teacher, 10);
  expect(result.toAnswer.total).toBe(totalBefore + 1);
  expect(result.toAnswer.items.length).toBeLessThanOrEqual(10);
  // oldest first
  const dates = result.toAnswer.items.map((i) => Date.parse(i.createdAt));
  expect(dates).toEqual([...dates].sort((a, b) => a - b));
  for (const item of result.toAnswer.items.filter((i) => i.channelId === channelId)) {
    expect(item).toMatchObject({ postId, channelName: CHANNEL, preview: QUESTION, threadUserId: expect.any(String) });
  }

  // the post just made is the newest that asks for confirmation, and nobody has confirmed it
  expect(result.unconfirmed.length).toBeLessThanOrEqual(5);
  expect(result.unconfirmed[0]).toMatchObject({ channelId, postId, channelName: CHANNEL, preview: POST, confirmed: 0 });
  expect(result.unconfirmed[0].audience).toBeGreaterThan(0);
  expect((await attention(request, teacher, 1)).toAnswer.items.length).toBeLessThanOrEqual(1);
});

test('rejects a take outside 1–10 @FR-COM-005.13', async ({ request }) => {
  for (const take of ['0', '11', 'x']) {
    expect((await request.get(`${API}/channels/attention`, { headers: teacher, params: { take } })).status()).toBe(400);
  }
});

test.describe('as the teacher', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 1280, height: 900 } });

  test('lists what waits for an answer, next to the list @FR-COM-005.13', async ({ page, request }) => {
    const expected = await attention(request, teacher);
    await page.goto('/communication/channels');
    const answers = card(page, 'Esperan tu respuesta');
    await expect(answers).toBeVisible();
    await expect(answers.getByRole('link')).toHaveCount(expected.toAnswer.items.length);
    await expect(answers.getByRole('link').first()).toContainText(expected.toAnswer.items[0].channelName);
    await expect(answers.getByRole('link').first()).toContainText(expected.toAnswer.items[0].preview);
    await expect(answers.getByRole('link').first().locator('time')).toContainText(/^\s*hace\s/);
    // wide screens: the panel is on the right of the list
    const list = await page.getByRole('group', { name: 'Lista de canales' }).boundingBox();
    const side = await panel(page).boundingBox();
    expect(side?.x).toBeGreaterThan((list?.x ?? 0) + (list?.width ?? 0) - 1);
  });

  test('"Ver las N" applies the Por responder filter @FR-COM-005.13 @BR-COM-005.6', async ({ page, request }) => {
    const { toAnswer } = await attention(request, teacher);
    await page.goto('/communication/channels');
    // One waiting reply reads "Ver" (LOC-001-S12).
    const name = toAnswer.total === 1 ? 'Ver' : `Ver las ${toAnswer.total}`;
    await card(page, 'Esperan tu respuesta').getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(/filter=toAnswer/);
    await expect(page.getByRole('tab', { name: /^Por responder/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('main a[href^="/communication/channels/"]:not([href*="?"])').filter({ hasText: CHANNEL })).toBeVisible();
  });

  test('a post that asks for confirmation shows under Falta confirmar @FR-COM-005.13 @BR-COM-005.6', async ({ page }) => {
    await page.goto('/communication/channels');
    const unconfirmed = card(page, 'Falta confirmar');
    const mine = unconfirmed.getByRole('link').filter({ hasText: CHANNEL });
    await expect(mine).toContainText(POST);
    await expect(mine).toContainText(/^.*0 de \d+/);
    await expect(mine.getByRole('progressbar')).toHaveCount(1);
    await expect(unconfirmed).toContainText('Quien no confirme recibe un recordatorio por correo a las 24 horas.');
  });

  test('an item opens the channel at its post @FR-COM-005.13', async ({ page }) => {
    await page.goto('/communication/channels');
    await card(page, 'Falta confirmar').getByRole('link').filter({ hasText: CHANNEL }).click();
    await expect(page).toHaveURL(new RegExp(`/communication/channels/${channelId}\\?post=${postId}&view=receipts`));
    const post = page.getByRole('article').filter({ hasText: POST });
    await expect(post).toBeVisible();
    await expect(post.getByRole('button', { name: 'Ocultar detalle' })).toBeVisible();

    // the same post's replies, as a waiting item opens them
    await page.goto(`/communication/channels/${channelId}?post=${postId}`);
    await expect(page.getByRole('article').filter({ hasText: POST }).getByText(QUESTION)).toBeVisible();
  });
});

test.describe('as the parent', () => {
  test.use({ storageState: storageStatePath('parent'), viewport: { width: 1280, height: 900 } });

  test('never sees the panel, and the API refuses the call @FR-COM-005.13', async ({ page, request }) => {
    // Parents don't hold COMMUNICATION_CHANNELS (seed-roles-permissions.ts).
    expect((await request.get(`${API}/channels/attention`, { headers: parent })).status()).toBe(403);
    await page.goto('/communication/channels');
    await expect(page.locator('main').getByRole('link').filter({ hasText: CHANNEL })).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Esperan tu respuesta' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Falta confirmar' })).toHaveCount(0);
  });
});
