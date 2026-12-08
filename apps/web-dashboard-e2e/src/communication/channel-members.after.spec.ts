import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S10: the channel members page (docs/product/slices/COM-005-S10-channel-members.md). The teacher
 * creates a group channel for both sides; *Miembros* lists exactly the people the reach counts name.
 * An `after` spec: it adds a channel the list specs would count.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const CHANNEL = 'Miembros S10 E2E';

type Headers = Record<string, string>;
interface Reach {
  students: number | null;
  parents: number | null;
}
interface Members {
  students: { name: string; children: { name: string }[] }[] | null;
  parents: { name: string; children: { name: string }[] }[] | null;
}

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let teacher: Headers;
let parent: Headers;
let channelId = '';
let reach: Reach = { students: null, parents: null };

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

  const detail = (await (await request.get(`${API}/channels/${channelId}`, { headers: teacher })).json()) as { reach: Reach };
  reach = detail.reach;
});

test('the endpoint lists the same people the reach counts name; a parent is refused @FR-COM-005.22 @BR-COM-005.4', async ({ request }) => {
  const res = await request.get(`${API}/channels/${channelId}/members`, { headers: teacher });
  expect(res.ok()).toBeTruthy();
  const members = (await res.json()) as Members;
  expect(members.students).toHaveLength(reach.students ?? -1);
  expect(members.parents).toHaveLength(reach.parents ?? -1);

  const denied = await request.get(`${API}/channels/${channelId}/members`, { headers: parent });
  expect(denied.status()).toBe(403);
});

test.describe('as the teacher', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 1280, height: 900 } });

  test('Miembros opens the page with tab counts equal to the reach @FR-COM-005.22 @BR-COM-005.4', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    // exact: the rail also lists this channel, whose name starts with "Miembros"
    await page.getByRole('link', { name: 'Miembros', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/communication/channels/${channelId}/members`));
    await expect(page.getByRole('heading', { name: 'Miembros', level: 1 })).toBeVisible();

    const students = reach.students ?? 0;
    const parents = reach.parents ?? 0;
    const tabs = page.getByRole('tablist', { name: 'Filtrar miembros' });
    await expect(tabs.getByRole('tab', { name: new RegExp(`^Todos\\s*${students + parents}$`) })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: new RegExp(`^Estudiantes\\s*${students}$`) })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: new RegExp(`^Acudientes\\s*${parents}$`) })).toBeVisible();
    await expect(page.getByTestId('member-name')).toHaveCount(students + parents);
  });

  test('search narrows the list by a member or a child @FR-COM-005.22', async ({ page, request }) => {
    const members = (await (await request.get(`${API}/channels/${channelId}/members`, { headers: teacher })).json()) as Members;
    const someone = members.parents?.find((p) => p.children.length);
    test.skip(!someone, 'the group has no parent with an account');
    // A child who is not a member too (a child who is would match their own row as well, and nothing narrows).
    const students = new Set((members.students ?? []).map((s) => s.name));
    const child = someone!.children.find((c) => !students.has(c.name))?.name;
    test.skip(!child, 'every child of the parent is a member themselves');

    await page.goto(`/communication/channels/${channelId}/members`);
    const names = page.getByTestId('member-name');
    await expect(names).not.toHaveCount(0);
    const all = await names.count();
    const search = page.getByRole('searchbox', { name: 'Buscar miembro' });

    // a child's name finds the parent (it can also find the child, so the list may not shrink)
    await search.fill(child!);
    await expect(page).toHaveURL(/search=/);
    await expect(names.filter({ hasText: someone!.name })).toHaveCount(1);

    // the member's own name narrows the list to them
    await search.fill(someone!.name);
    await expect(names.filter({ hasText: someone!.name })).toHaveCount(1);
    if (all > 1) await expect.poll(() => names.count()).toBeLessThan(all);

    await search.fill('zzzz-sin-coincidencia');
    await expect(page.getByText('Ningún miembro coincide con «zzzz-sin-coincidencia»')).toBeVisible();
  });
});
