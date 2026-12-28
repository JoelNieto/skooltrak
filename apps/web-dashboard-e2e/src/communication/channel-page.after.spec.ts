import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S06: the redesigned channel page (docs/product/slices/COM-005-S06-channel-page.md). The teacher
 * manages a PRIVATE group channel with a post that asks for confirmation; `parent` (Paula, guardian of a
 * student in the group) replies there through the API, so the teacher has one conversation waiting. Reads
 * and confirmations of other people don't exist for this fresh channel, so the figures are exact. An `after`
 * spec: it adds a waiting reply that other specs would count.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const CHANNEL = 'Página S06 E2E';
const POST = 'Confirmen la salida al Biomuseo (S06).';
const QUESTION = '¿Hay que llevar almuerzo? (S06)';

type Headers = Record<string, string>;
interface Detail {
  reach: { students: number | null; parents: number | null } | null;
  posts: { id: string; body: string; stats: { audience: number; read: number; confirmed: number } | null; toAnswer: number; conversations: number }[];
}

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let teacher: Headers;
let parent: Headers;
let channelId = '';
let postId = '';
let audience = 0;

test.beforeAll(async ({ request }) => {
  teacher = await bearer(request, 'teacher');
  parent = await bearer(request, 'parent');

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

  const detail = (await (await request.get(`${API}/channels/${channelId}`, { headers: teacher })).json()) as Detail;
  audience = detail.posts[0].stats?.audience ?? 0;
});

test('the API gives each post its conversations and what waits @FR-COM-005.16 @BR-COM-005.8', async ({ request }) => {
  const asTeacher = (await (await request.get(`${API}/channels/${channelId}`, { headers: teacher })).json()) as Detail & { toAnswer: number };
  expect(audience).toBeGreaterThan(1);
  expect(asTeacher.posts[0]).toMatchObject({ id: postId, conversations: 1, toAnswer: 1 });
  expect(asTeacher.toAnswer).toBe(1);

  // members get 0
  const asParent = (await (await request.get(`${API}/channels/${channelId}`, { headers: parent })).json()) as Detail & { toAnswer: number };
  expect(asParent.posts[0]).toMatchObject({ toAnswer: 0, conversations: 0, stats: null });
  expect(asParent.toAnswer).toBe(0);
});

test.describe('as the teacher, on a wide screen', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 1280, height: 900 } });

  test('the rail lists the channels with this one selected @FR-COM-005.14', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const rail = page.getByRole('navigation', { name: 'Tus canales' });
    await expect(rail).toBeVisible();
    await expect(rail.getByRole('link', { name: 'Todos los canales' })).toHaveAttribute('href', '/communication/channels');
    // by href: a re-run of this spec leaves channels with the same name behind
    const current = rail.locator(`a[href="/communication/channels/${channelId}"]`);
    await expect(current).toContainText(CHANNEL);
    await expect(current).toHaveAttribute('aria-current', 'page');
    // the count is a compact badge: "1" on screen, "1 por responder" as its label
    await expect(current.locator('[title="1 por responder"]')).toHaveText('1');
    await expect(current.getByLabel('1 por responder')).toBeVisible();
    await expect(rail.locator('[aria-current="page"]')).toHaveCount(1);
  });

  test('the header shows the level, reach and reply rule, with Miembros and Configurar @FR-COM-005.15', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const header = page.getByTestId('channel-header');
    await expect(header.getByRole('heading', { level: 1, name: CHANNEL })).toBeVisible();
    await expect(header).toContainText(`Grupo · ${data.classGroups.related}`);
    await expect(header).toContainText(/\d+ estudiantes? · \d+ acudientes?/);
    await expect(header).toContainText('Responden acudientes, en privado');
    await expect(header.getByRole('link', { name: 'Miembros' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Configurar' })).toBeVisible();
  });

  test('the post footer shows the meters, who is missing and the waiting conversation @FR-COM-005.16 @BR-COM-005.8', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const post = page.getByRole('article').filter({ hasText: POST });
    await expect(post).toContainText('Pide confirmación');
    const footer = post.getByTestId('post-footer');
    await expect(footer).toContainText(`Leído 0 de ${audience}`);
    await expect(footer).toContainText(`Confirmado 0 de ${audience}`);
    await expect(footer.getByRole('progressbar')).toHaveCount(2);
    await expect(footer.getByRole('button', { name: `Ver quién falta (${audience})` })).toBeVisible();
    await expect(footer.getByRole('button', { name: /^1 conversación · 1 por responder$/ })).toBeVisible();
  });

  test('"Ver quién falta" opens the receipts of who has not confirmed @FR-COM-005.16', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const post = page.getByRole('article').filter({ hasText: POST });
    await post.getByRole('button', { name: `Ver quién falta (${audience})` }).click();
    const receipts = post.locator('app-channel-receipts');
    await expect(receipts.getByRole('button', { name: `Sin confirmar (${audience})` })).toBeVisible();
    await expect(receipts.getByRole('row')).toHaveCount(audience + 1);
    await receipts.getByRole('button', { name: /^Todos/ }).click();
    await expect(receipts.getByRole('row')).toHaveCount(audience + 1);

    // the deep link of the attention panel still opens everyone
    await page.goto(`/communication/channels/${channelId}?post=${postId}&view=receipts`);
    await expect(page.getByRole('article').filter({ hasText: POST }).getByRole('button', { name: 'Ocultar detalle' })).toBeVisible();
  });

  test('the replies button opens the waiting conversation @FR-COM-005.16', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const post = page.getByRole('article').filter({ hasText: POST });
    await post.getByRole('button', { name: /^1 conversación/ }).click();
    await expect(post.getByText(QUESTION)).toBeVisible();
  });
});

test.describe('as the teacher, on a phone', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 390, height: 844 } });

  test('the rail is hidden and the breadcrumb leads back @FR-COM-005.14', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    await expect(page.getByTestId('channel-header').getByRole('heading', { level: 1, name: CHANNEL })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Tus canales' })).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Ruta de navegación' }).getByRole('link', { name: 'Canales' })).toBeVisible();
  });
});

test.describe('as the parent, on a phone', () => {
  test.use({ storageState: storageStatePath('parent'), viewport: { width: 390, height: 844 } });

  test('asks to confirm, and tells when she did @FR-COM-005.17', async ({ page, request }) => {
    await page.goto(`/communication/channels/${channelId}`);
    await expect(page.getByRole('navigation', { name: 'Tus canales' })).toBeHidden();
    const post = page.getByRole('article').filter({ hasText: POST });
    await expect(post.getByText('Nuevo')).toBeVisible();
    await expect(post).toContainText('Pide confirmación');
    const footer = post.getByTestId('post-footer');
    await expect(footer).toContainText('pide que confirmes que lo leíste.');
    await expect(footer.getByRole('button', { name: /^Tu conversación con .* \(1\)$/ })).toBeVisible();

    const confirm = footer.getByRole('button', { name: 'Confirmar lectura' });
    await expect(confirm).toBeVisible();
    const box = await confirm.boundingBox();
    const area = await footer.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan((area?.width ?? 1) * 0.8);

    await confirm.click();
    await expect(footer).toContainText(/Confirmaste el \d{1,2} \p{L}+ \d{4}, \d{1,2}:\d{2}\s[ap]\.\sm\./u);
    await expect(footer).not.toContainText('pide que confirmes');

    const detail = (await (await request.get(`${API}/channels/${channelId}`, { headers: parent })).json()) as { posts: { confirmedAt: string | null }[] };
    expect(detail.posts[0].confirmedAt).not.toBeNull();
  });
});

test.describe('as the teacher, after the parent confirmed', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 1280, height: 900 } });

  test('the figures and who is missing follow @FR-COM-005.16', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const footer = page.getByRole('article').filter({ hasText: POST }).getByTestId('post-footer');
    await expect(footer).toContainText(`Confirmado 1 de ${audience}`);
    await expect(footer.getByRole('button', { name: `Ver quién falta (${audience - 1})` })).toBeVisible();
  });
});
