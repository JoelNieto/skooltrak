import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';
import { channelGroups } from '../support/channel-list';

/**
 * COM-005-S01: the formats of BR-COM-005.1 in a channel post, and previews without markers (BR-COM-005.2).
 * The teacher posts through the API, exactly as typed; a student of the course reads. It creates a
 * channel the student lists, so it runs last with the other message-writing specs (`after-mentions`).
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const COURSE = data.courses.teacherOwn.name;
const CHANNEL = 'Formato E2E';

const TRIP = '**Gira al Biomuseo**, viernes 12.\nTraer:\n- Permiso firmado\n- B/. 8.00';
const LINKS = '[Biomuseo](https://biomuseo.org) javascript:alert(1) https://example.com/x';

type Headers = { Authorization: string };

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let channelId = '';

test.describe('Formatted posts @FR-COM-005.1 @FR-COM-005.2', () => {
  test('the teacher posts the raw text in a course channel', async ({ request }) => {
    const headers = await bearer(request, 'teacher');
    const targets = (await (await request.get(`${API}/channels/targets?scope=COURSE`, { headers })).json()) as {
      id: string;
      name: string;
    }[];
    const targetId = targets.find((t) => t.name === COURSE)?.id;
    expect(targetId).toBeTruthy();
    const created = await request.post(`${API}/channels`, {
      headers,
      data: { scope: 'COURSE', targetId, name: CHANNEL, audienceStudents: true, audienceParents: false },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    channelId = ((await created.json()) as { id: string }).id;

    // The trip goes last, so the channels list previews it.
    for (const body of ['2 * 3 * 4', '\\*no\\* es cursiva', '*hola*', LINKS, TRIP]) {
      const post = await request.post(`${API}/channels/${channelId}/posts`, { headers, data: { body } });
      expect(post.ok(), await post.text()).toBeTruthy();
    }

    // Stored as typed: formatting is only a way of reading the text.
    const detail = (await (await request.get(`${API}/channels/${channelId}`, { headers })).json()) as {
      posts: { body: string }[];
    };
    expect(detail.posts.map((p) => p.body)).toContain(TRIP);
  });

  test.describe('a student of the course', () => {
    test.use({ storageState: storageStatePath('student') });

    test('sees bold text and a bulleted list @FR-COM-005.1 @BR-COM-005.1', async ({ page }) => {
      await page.goto(`/communication/channels/${channelId}`);
      const post = page.locator('lib-message-text', { hasText: 'Gira al Biomuseo' });
      await expect(post.locator('strong')).toHaveText('Gira al Biomuseo');
      await expect(post.getByRole('list').getByRole('listitem')).toHaveText(['Permiso firmado', 'B/. 8.00']);
      await expect(post.getByText('**')).toHaveCount(0);
    });

    test('only paired markers count @FR-COM-005.1 @BR-COM-005.1', async ({ page }) => {
      await page.goto(`/communication/channels/${channelId}`);
      const exact = page.locator('lib-message-text', { hasText: /^2 \* 3 \* 4$/ });
      await expect(exact).toBeVisible();
      await expect(exact.locator('em, strong')).toHaveCount(0);

      const escaped = page.locator('lib-message-text', { hasText: /^\*no\* es cursiva$/ });
      await expect(escaped).toBeVisible();
      await expect(escaped.locator('em, strong')).toHaveCount(0);

      const italic = page.locator('lib-message-text', { hasText: /^hola$/ });
      await expect(italic.locator('em')).toHaveText('hola');
    });

    test('links are safe @FR-COM-005.1 @BR-COM-005.1', async ({ page }) => {
      await page.goto(`/communication/channels/${channelId}`);
      const post = page.locator('lib-message-text', { hasText: 'Biomuseo' }).filter({ hasText: 'javascript:' });
      const biomuseo = post.getByRole('link', { name: 'Biomuseo' });
      await expect(biomuseo).toHaveAttribute('href', 'https://biomuseo.org');
      await expect(biomuseo).toHaveAttribute('target', '_blank');
      await expect(biomuseo).toHaveAttribute('rel', 'noopener noreferrer');

      await expect(post).toContainText('javascript:alert(1)');
      await expect(post.getByRole('link')).toHaveCount(2);
      await expect(post.locator('a[href^="javascript:"]')).toHaveCount(0);

      const bare = post.getByRole('link', { name: 'example.com/x', exact: true });
      await expect(bare).toHaveAttribute('href', 'https://example.com/x');
      await expect(bare).toHaveAttribute('target', '_blank');
    });

    test('the channels list previews the post without markers @FR-COM-005.2 @BR-COM-005.2', async ({ page }) => {
      await page.goto('/communication/channels');
      const row = channelGroups(page).getByRole('link', { name: new RegExp(CHANNEL) });
      await expect(row).toContainText('Gira al Biomuseo, viernes 12. Traer: Permiso firmado B/. 8.00');
      await expect(row).not.toContainText('**');
    });
  });
});
