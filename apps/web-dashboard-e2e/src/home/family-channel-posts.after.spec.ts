import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S07: "Avisos de la escuela" on the parent and student homes (docs/product/slices/COM-005-S07-family-home.md).
 * `teacher` posts a message that asks for a confirmation in a channel of the 7°A group, through the API.
 * An `after` spec: it adds a channel and a waiting confirmation that other specs would count, and it
 * runs once the other channel specs that write confirmation posts for Paula are done, so its post is
 * the newest one.
 *
 * Ana and Beto, Paula's children, are in the same group, so switching between them doesn't narrow the
 * card; the switch is checked by the child the card asks for. What is excluded is checked through the
 * API, with Carla, who is in the group but not Paula's child.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const CHANNEL = 'Avisos familia S07 E2E';
const POST = 'Traigan el permiso firmado para la excursión (S07).';
const CARD = 'Avisos de la escuela';

type Headers = Record<string, string>;
interface Recent {
  id: string;
  channelName: string;
  body: string;
  requiresConfirmation: boolean;
  confirmedAt: string | null;
  unread: boolean;
}

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let teacher: Headers;
let parent: Headers;
let children: { studentId: string; name: string }[] = [];
let carlaId = '';
let postId = '';

test.beforeAll(async ({ request }) => {
  teacher = await bearer(request, 'teacher');
  parent = await bearer(request, 'parent');

  const targets = (await (await request.get(`${API}/channels/targets`, { headers: teacher, params: { scope: 'CLASS_GROUP' } })).json()) as { id: string; name: string }[];
  const created = await request.post(`${API}/channels`, {
    headers: teacher,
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
  const channelId = ((await created.json()) as { id: string }).id;
  const post = await request.post(`${API}/channels/${channelId}/posts`, { headers: teacher, data: { body: POST, requiresConfirmation: true } });
  expect(post.ok(), await post.text()).toBeTruthy();
  postId = ((await post.json()) as { id: string }).id;

  children = ((await (await request.get('/api/v1/home/parent/children', { headers: parent })).json()) as { children: typeof children }).children;

  // Carla is in the group but not Paula's child: find her id from the teacher's class roster.
  const schools = (await (await request.get('/api/v1/schools', { headers: teacher })).json()) as { id: string }[];
  const today = (await (await request.get(`/api/v1/home/teacher/today?schoolId=${schools[0].id}`, { headers: teacher })).json()) as {
    slots: { course: { id: string }; classGroup: { id: string } }[];
  };
  const slot = today.slots[0];
  const roster = (await (
    await request.get(`/api/v1/attendance/students?courseId=${slot.course.id}&classGroupId=${slot.classGroup.id}`, { headers: teacher })
  ).json()) as { id: string; firstName: string }[];
  carlaId = roster.find((s) => s.firstName === data.relatedStudents[2])?.id ?? '';
});

test('the API narrows to a linked child and refuses any other @BR-COM-005.9', async ({ request }) => {
  expect(children).toHaveLength(2);
  expect(carlaId).not.toBe('');
  for (const child of children) {
    const res = await request.get(`${API}/channels/recent`, { headers: parent, params: { take: '5', studentId: child.studentId } });
    expect(res.status()).toBe(200);
    const posts = (await res.json()) as Recent[];
    expect(posts.find((p) => p.id === postId)).toMatchObject({ channelName: CHANNEL, requiresConfirmation: true, confirmedAt: null, unread: true });
  }

  const unlinked = await request.get(`${API}/channels/recent`, { headers: parent, params: { studentId: carlaId } });
  expect(unlinked.status()).toBe(403);
  expect(await unlinked.text()).toContain('No puedes ver la información de este estudiante');
  // A teacher isn't anyone's guardian either.
  expect((await request.get(`${API}/channels/recent`, { headers: teacher, params: { studentId: children[0].studentId } })).status()).toBe(403);
});

test.describe('parent home', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('shows the post that needs confirmation first, highlighted @FR-COM-005.19 @BR-COM-005.10', async ({ page }) => {
    await page.goto('/home');
    const card = page.getByRole('region', { name: CARD });
    await expect(card).toBeVisible();
    const waiting = card.getByTestId('waiting-post');
    await expect(waiting).toContainText('Necesita tu confirmación');
    await expect(waiting).toContainText(CHANNEL);
    await expect(waiting).toContainText(POST);
    await expect(waiting.getByRole('button', { name: 'Confirmar lectura' })).toBeVisible();
    await expect(waiting.getByRole('link', { name: 'Abrir el aviso' })).toHaveAttribute('href', new RegExp(`\\?post=${postId}$`));
    await expect(card.getByRole('link', { name: 'Ver todos' })).toHaveAttribute('href', '/communication/channels');
  });

  test('asks for the chosen child and reloads when switching @FR-COM-005.19 @BR-COM-005.9', async ({ page }) => {
    const [ana, beto] = children;
    const asked = (id: string) => page.waitForRequest((r) => r.url().includes('/channels/recent') && r.url().includes(`studentId=${id}`));
    const first = asked(ana.studentId);
    await page.goto('/home');
    await first;
    const second = asked(beto.studentId);
    await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(`^${beto.name}`) }).click();
    await second;
    await expect(page.getByRole('region', { name: CARD }).getByTestId('waiting-post')).toContainText(POST);
  });

  test('"Confirmar lectura" removes the highlight and keeps the post in the list @FR-COM-005.19', async ({ page }) => {
    await page.goto('/home');
    const card = page.getByRole('region', { name: CARD });
    await card.getByTestId('waiting-post').getByRole('button', { name: 'Confirmar lectura' }).click();
    // Another confirmation post may now wait first; this one is no longer highlighted.
    await expect(card.getByTestId('waiting-post').filter({ hasText: POST })).toHaveCount(0);
    await expect(card.getByRole('list', { name: 'Últimos avisos' }).getByRole('link', { name: new RegExp(CHANNEL) })).toBeVisible();
    await expect(card.getByRole('list', { name: 'Últimos avisos' }).getByRole('link', { name: new RegExp(CHANNEL) }).getByTestId('unread-dot')).toHaveCount(0);

    // The confirmation is the caller's: the API gives it back, and the highlight stays gone on reload.
    await page.reload();
    await expect(page.getByRole('region', { name: CARD }).getByTestId('waiting-post').filter({ hasText: POST })).toHaveCount(0);
  });
});

test.describe('student home', () => {
  test.use({ storageState: storageStatePath('student') });

  test('shows the same card for their own channels, without a child switcher @FR-COM-005.19', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: `Hola, ${personas.student.firstName}` })).toBeVisible();
    const card = page.getByRole('region', { name: CARD });
    await expect(card.getByTestId('waiting-post')).toContainText(CHANNEL);
    await expect(card.getByTestId('waiting-post')).toContainText('Necesita tu confirmación');
    await expect(page.getByRole('group', { name: 'Elegir hijo' })).toHaveCount(0);
  });
});

test.describe('teacher home', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('has no channels card @FR-COM-005.20', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: new RegExp(`^(Buenos días|Buenas tardes|Buenas noches), ${personas.teacher.firstName}`) })).toBeVisible();
    await expect(page.getByRole('region', { name: CARD })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Canales', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Lo último en canales' })).toHaveCount(0);
  });
});
