import { APIRequestContext, expect, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * MOB-003-S02: Mensajes. The teacher opens a channel for 7°A families with a post that asks for a
 * read confirmation; Paula finds it in one list with her direct conversations, reads it (marking it
 * read) and confirms. An `after` spec: it adds a channel that other specs would count.
 * docs/product/slices/MOB-003-S02-mensajes.md
 */
test.describe.configure({ mode: 'serial' });

const API = `http://localhost:${E2E_API_PORT}/api`;
const CHANNEL = 'Avisos móvil E2E';
const POST = 'Mañana la salida es a las 11. Confirmen que lo leyeron. (MOB-003-S02)';
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const ana = `${data.relatedStudents[0]} E2E`;
let channelId: string;

async function webBearer(request: APIRequestContext, persona: keyof typeof personas) {
  const res = await request.post(`${API}/v1/auth/login`, {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function phoneBearer(request: APIRequestContext, email: string) {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

test.beforeAll(async ({ request }) => {
  const teacher = await webBearer(request, 'teacher');
  const targets = (await (
    await request.get(`${API}/v1/communication/channels/targets?scope=CLASS_GROUP`, { headers: teacher })
  ).json()) as { id: string; name: string }[];
  const group = targets.find((t) => t.name === data.classGroups.related);
  expect(group, '7°A is a target of the teacher').toBeTruthy();
  const created = await request.post(`${API}/v1/communication/channels`, {
    headers: teacher,
    data: { name: CHANNEL, scope: 'CLASS_GROUP', targetId: group?.id, audienceStudents: false, audienceParents: true },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  channelId = ((await created.json()) as { id: string }).id;
  const post = await request.post(`${API}/v1/communication/channels/${channelId}/posts`, {
    headers: teacher,
    data: { body: POST, requiresConfirmation: true },
  });
  expect(post.ok(), await post.text()).toBeTruthy();
});

test('one list with channels and direct conversations, each with its school, and the tab’s unread total @FR-MOB-003.4', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await expect(page.getByTestId('messages-unread')).toBeVisible();
  await page.getByTestId('messages-tab').click();
  await expect(page).toHaveURL(/\/messages$/);

  const list = page.getByRole('list', { name: 'Conversaciones' });
  const channel = list.getByRole('listitem').filter({ hasText: CHANNEL });
  // BR-MOB-003.6, FR-MOB-003.18: the group, then Paula's two children; her children are all at one
  // school, so its name is left to the crest. "Canal" is read out to screen readers.
  await expect(channel).toContainText(`${data.classGroups.related} · ${data.relatedStudents[0]} E2E y ${data.relatedStudents[1]} E2E`); // name order
  await expect(channel).not.toContainText(`· ${data.school}`);
  await expect(channel).toContainText('Canal.');
  await expect(channel).toContainText(POST.slice(0, 20));
  await expect(channel.getByLabel('1 sin leer')).toBeVisible();

  const direct = list
    .getByRole('listitem')
    .filter({ hasText: `Sobre ${ana}` })
    .filter({ hasText: teacherName });
  await expect(direct).toContainText(teacherName);
  // FR-MOB-003.18: one school, so no school name (the crest shows it).
  await expect(direct).toContainText(`Sobre ${ana}`);
  await expect(direct).not.toContainText(`· ${data.school}`);
  await expect(direct).toContainText('Directo.');

  // Filters.
  await page.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: 'Directos' }).click();
  await expect(list.getByRole('listitem').filter({ hasText: CHANNEL })).toHaveCount(0);
  await expect(
    list
      .getByRole('listitem')
      .filter({ hasText: `Sobre ${ana}` })
      .filter({ hasText: teacherName }),
  ).toBeVisible();
  await page.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: 'Canales' }).click();
  await expect(list.getByRole('listitem').filter({ hasText: CHANNEL })).toBeVisible();
  await expect(
    list
      .getByRole('listitem')
      .filter({ hasText: `Sobre ${ana}` })
      .filter({ hasText: teacherName }),
  ).toHaveCount(0);
});

test('opening a channel marks it read, and a post that asks for it is confirmed @FR-MOB-003.5 @FR-MOB-003.7', async ({
  page,
  request,
}) => {
  await signIn(page, personas.parent.email);
  await page.getByTestId('messages-tab').click();
  await page.getByRole('list', { name: 'Conversaciones' }).getByRole('listitem').filter({ hasText: CHANNEL }).click();
  await expect(page).toHaveURL(new RegExp(`/messages/channels/${channelId}$`));

  const post = page.getByRole('list', { name: 'Publicaciones' }).getByRole('listitem').filter({ hasText: POST });
  await expect(post).toContainText(teacherName);
  await post.getByRole('button', { name: 'Confirmar lectura' }).click();
  await expect(post.getByTestId('confirmed')).toContainText('Lectura confirmada');

  // Saved on the server: read and confirmed for Paula.
  const paula = await phoneBearer(request, personas.parent.email);
  const detail = (await (
    await request.get(`${API}/v1/communication/channels/${channelId}`, { headers: paula })
  ).json()) as {
    unread: number;
    posts: { body: string; readAt: string | null; confirmedAt: string | null }[];
  };
  const saved = detail.posts.find((p) => p.body === POST);
  expect(saved?.readAt).toBeTruthy();
  expect(saved?.confirmedAt).toBeTruthy();

  await page.getByRole('link', { name: 'Mensajes' }).first().click();
  await expect(
    page
      .getByRole('list', { name: 'Conversaciones' })
      .getByRole('listitem')
      .filter({ hasText: CHANNEL })
      .getByLabel(/sin leer/),
  ).toHaveCount(0);
});

test('a direct conversation opens from the list @FR-MOB-003.6', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await page.getByTestId('messages-tab').click();
  await page
    .getByRole('list', { name: 'Conversaciones' })
    .getByRole('listitem')
    .filter({ hasText: `Sobre ${ana}` })
    .filter({ hasText: teacherName })
    .click();
  await expect(page).toHaveURL(/\/messages\/direct\//);
  await expect(page.getByRole('log', { name: 'Mensajes' })).toContainText(data.familyThread.parentMessage);
});

test('another family can’t open the channel @BR-MOB-003.1', async ({ request }) => {
  const marta = await phoneBearer(request, data.multiSchoolGuardian.email);
  const res = await request.get(`${API}/v1/communication/channels/${channelId}`, { headers: marta });
  expect([403, 404]).toContain(res.status());
  const list = (await (await request.get(`${API}/v1/communication/channels`, { headers: marta })).json()) as {
    id: string;
  }[];
  expect(list.map((c) => c.id)).not.toContain(channelId);
});
