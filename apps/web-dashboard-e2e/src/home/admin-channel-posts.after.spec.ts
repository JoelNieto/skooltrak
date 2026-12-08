import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S08: "Lo último en canales" on the admin home (docs/product/slices/COM-005-S08-admin-home.md).
 * The admin posts, through the API, a message that asks for a confirmation in a channel of the 7°A group
 * and Paula confirms it, so the row has reads and a confirmation. An `after` spec: it adds a channel and a
 * post that other specs would count, and it runs once the other channel specs are done, so its post is the newest.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: storageStatePath('admin') });

const API = '/api/v1/communication';
const CHANNEL = 'Avisos admin S08 E2E';
const POST = 'Cambio de horario por el desfile (S08).';
const CARD = 'Lo último en canales';

type Headers = Record<string, string>;
interface Detail {
  posts: { id: string; stats: { audience: number; read: number; confirmed: number } | null; toAnswer: number }[];
}

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let admin: Headers;
let channelId = '';
let postId = '';

test.beforeAll(async ({ request }) => {
  admin = await bearer(request, 'admin');
  const parent = await bearer(request, 'parent');

  const targets = (await (await request.get(`${API}/channels/targets`, { headers: admin, params: { scope: 'CLASS_GROUP' } })).json()) as {
    id: string;
    name: string;
  }[];
  const created = await request.post(`${API}/channels`, {
    headers: admin,
    data: {
      scope: 'CLASS_GROUP',
      targetId: targets.find((t) => t.name === data.classGroups.related)?.id,
      name: CHANNEL,
      audienceStudents: true,
      audienceParents: true,
      studentsCanReply: false,
      parentsCanReply: false,
      replyVisibility: 'PRIVATE',
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  channelId = ((await created.json()) as { id: string }).id;
  const post = await request.post(`${API}/channels/${channelId}/posts`, { headers: admin, data: { body: POST, requiresConfirmation: true } });
  expect(post.ok(), await post.text()).toBeTruthy();
  postId = ((await post.json()) as { id: string }).id;

  const confirmed = await request.post(`${API}/channels/${channelId}/posts/${postId}/confirm`, { headers: parent });
  expect(confirmed.ok(), await confirmed.text()).toBeTruthy();
});

test('the API gives the manager the post figures the channel page shows @BR-COM-005.8', async ({ request }) => {
  const recent = (await (await request.get(`${API}/channels/recent`, { headers: admin, params: { take: '3' } })).json()) as {
    id: string;
    stats: { audience: number; read: number; confirmed: number } | null;
    toAnswer: number;
  }[];
  expect(recent.length).toBeLessThanOrEqual(3);
  const mine = recent.find((p) => p.id === postId);
  expect(mine).toBeDefined();

  const detail = (await (await request.get(`${API}/channels/${channelId}`, { headers: admin })).json()) as Detail;
  const expected = detail.posts.find((p) => p.id === postId);
  expect(expected?.stats?.confirmed).toBeGreaterThanOrEqual(1);
  expect(mine?.stats).toEqual(expected?.stats);
  expect(mine?.toAnswer).toBe(expected?.toAnswer);
});

test('the admin home lists at most 3 posts with reads and confirmations @FR-COM-005.18 @BR-COM-005.8', async ({ page, request }) => {
  const { stats } = ((await (await request.get(`${API}/channels/${channelId}`, { headers: admin })).json()) as Detail).posts.find(
    (p) => p.id === postId,
  ) ?? { stats: null };
  expect(stats).not.toBeNull();

  await page.goto('/home');
  const card = page.getByRole('region', { name: CARD });
  await expect(card).toBeVisible();
  const rows = card.getByRole('list', { name: 'Últimas publicaciones' }).getByRole('listitem');
  expect(await rows.count()).toBeLessThanOrEqual(3);

  const row = rows.filter({ hasText: CHANNEL });
  await expect(row).toBeVisible();
  await expect(row).toContainText(POST);
  await expect(row).toContainText(`${stats?.read} de ${stats?.audience} leyeron`);
  await expect(row).toContainText(`${stats?.confirmed} confirmaron`);
  await expect(row.getByRole('link')).toHaveAttribute('href', `/communication/channels/${channelId}?post=${postId}`);

  await card.getByRole('link', { name: 'Ver canales' }).click();
  await expect(page).toHaveURL(/\/communication\/channels$/);
});
