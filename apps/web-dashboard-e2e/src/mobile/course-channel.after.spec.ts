import { APIRequestContext, expect, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * MOB-003: a course's channel lives inside the course. Tomás (`teacher`) opens a families channel in
 * his course and posts a note to confirm; Paula finds it in Mensajes with Ana's name, and opening it
 * lands on Ana's course, on its *Canal* tab, where she confirms it. Writes a channel and a post; the
 * channel is archived afterwards (archived channels sort last and take no posts).
 */
test.describe.configure({ mode: 'serial' });

const COMM = `http://localhost:${E2E_API_PORT}/api/v1/communication`;
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;
const subject = data.subjects.teacherOwn;
const CHANNEL = 'Familias de Matemáticas E2E';
const POST = 'Traigan el compás el lunes. (MOB-003 Canal del curso)';

let teacher: { Authorization: string };
let channelId: string;

async function webBearer(request: APIRequestContext): Promise<{ Authorization: string }> {
  const res = await request.post(`http://localhost:${E2E_API_PORT}/api/v1/auth/login`, {
    data: { email: personas.teacher.email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

test.beforeAll(async ({ request }) => {
  teacher = await webBearer(request);
  const targets = (await (await request.get(`${COMM}/channels/targets?scope=COURSE`, { headers: teacher })).json()) as {
    id: string;
    name: string;
  }[];
  const target = targets.find((t) => t.name === course);
  expect(target, `${course} is one of Tomás's courses`).toBeTruthy();
  const created = await request.post(`${COMM}/channels`, {
    headers: teacher,
    data: { name: CHANNEL, scope: 'COURSE', targetId: target?.id, audienceStudents: false, audienceParents: true },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  channelId = ((await created.json()) as { id: string }).id;
  const post = await request.post(`${COMM}/channels/${channelId}/posts`, {
    headers: teacher,
    data: { body: POST, requiresConfirmation: true },
  });
  expect(post.ok(), await post.text()).toBeTruthy();
});

test.afterAll(async ({ request }) => {
  if (channelId) await request.patch(`${COMM}/channels/${channelId}`, { headers: teacher, data: { archived: true } });
});

test('a course channel opens inside the child’s course, on its Canal tab @FR-MOB-003.5 @BR-MOB-003.6', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();

  const row = page.getByRole('list', { name: 'Conversaciones' }).locator(`a[href*="channel=${channelId}"]`);
  await expect(row).toContainText(CHANNEL);
  await expect(row).toContainText(`${course} · `);
  await expect(row).toContainText(ana);
  await row.click();

  await expect(page).toHaveURL(new RegExp(`/courses/[^/]+/[^/?]+\\?tab=channel&channel=${channelId}`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(subject);
  await expect(page.getByRole('tab', { name: /Canal/ })).toHaveAttribute('aria-selected', 'true');
  const post = page.getByTestId('course-channel').getByRole('listitem').filter({ hasText: POST });
  await post.getByRole('button', { name: 'Confirmar lectura' }).click();
  await expect(post.getByTestId('confirmed')).toContainText('Lectura confirmada');
});
