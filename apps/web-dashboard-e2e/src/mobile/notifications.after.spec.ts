import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { removeColumns } from '../support/grades';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * MOB-003-S05: Paula's Notificaciones. Tomás (`teacher`) answers her conversation about Ana, posts in
 * a 7°A families channel asking to confirm reading, marks Ana absent in his course and publishes a
 * column with Ana's score; Paula sees the four, with child and school, and each opens its screen.
 * An `after` spec: it writes a message, a channel and post, an attendance list and a grade column
 * (the last two are deleted afterwards, so averages and attendance stay as the seed left them).
 * docs/product/slices/MOB-003-S05-notificaciones.md
 */
test.describe.configure({ mode: 'serial' });

const API = `http://localhost:${E2E_API_PORT}/api`;
const COMM = `${API}/v1/communication`;
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;
const subject = data.subjects.teacherOwn;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
// Marks this run's texts: a used database keeps the (read) notifications of earlier runs.
const RUN = Date.now().toString(36);
const CHANNEL = `Permisos móvil E2E ${RUN}`;
const POST = `Firmen el permiso de la gira al museo. (${RUN})`;
const MESSAGE = `Ana entregó el proyecto, ¡muy bien! (${RUN})`;
const COLUMN = `Exposición móvil E2E ${RUN}`;
// A school day no other spec takes attendance on.
const ABSENCE_DATE = '2026-02-03';
const ABSENCE = `${ana} ausente en ${subject} el 3 de febrero.`;

type Bearer = { Authorization: string };
type Notification = { id: string; type: string; title: string; message: string; read: boolean; link: string | null };

let teacher: Bearer;
let paula: Bearer;
let gradeId: string | undefined;
let sessionId: string | undefined;

async function webBearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post(`${API}/v1/auth/login`, { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function phoneBearer(request: APIRequestContext, email: string): Promise<Bearer> {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

async function paulasNotifications(request: APIRequestContext): Promise<Notification[]> {
  const res = await request.get(`${API}/v1/notifications`, { headers: paula });
  return ((await res.json()) as { notifications: Notification[] }).notifications;
}

/** Signs Paula in and opens Notificaciones from the bell. */
async function openCenter(page: Page): Promise<void> {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('notifications-link').click();
  await expect(page.getByTestId('notification-center')).toBeVisible();
}

/** Back to Inicio and its bell. A conversation or channel hides the tabs (FR-MOB-003.18), so go there directly. */
async function ringBell(page: Page): Promise<void> {
  await navigateInApp(page, '/home');
  await page.getByTestId('notifications-link').click();
}

const row = (page: Page, text: string) =>
  page.getByRole('list', { name: 'Notificaciones' }).getByRole('button').filter({ hasText: text });

// The absence's text is the app's own, so it can't carry the run's mark: this run's one is the unread one.
const absenceRow = (page: Page) => row(page, ABSENCE).and(page.locator('.unread'));

test.beforeAll(async ({ request }) => {
  teacher = await webBearer(request, 'teacher');
  paula = await phoneBearer(request, personas.parent.email);
  // Start from a clean slate: what earlier specs left for Paula is already read.
  await request.patch(`${API}/v1/notifications/read`, { headers: paula });

  const { children } = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { studentId: string; name: string }[];
  };
  const anaId = children.find((c) => c.name === ana)?.studentId as string;
  expect(anaId).toBeTruthy();

  // 1. Tomás answers Paula's conversation about Ana.
  const conversations = (await (await request.get(`${COMM}/direct`, { headers: paula })).json()) as {
    id: string;
    kind: string;
    counterpart: { name: string };
    student: { id: string } | null;
  }[];
  const conversation = conversations.find(
    (c) => c.kind === 'TEACHER' && c.counterpart.name === teacherName && c.student?.id === anaId,
  );
  expect(conversation, 'Paula has a conversation with Tomás about Ana').toBeTruthy();
  const sent = await request.post(`${COMM}/direct/${conversation?.id}/messages`, { headers: teacher, data: { body: MESSAGE } });
  expect(sent.ok(), await sent.text()).toBeTruthy();

  // 2. A post in a 7°A families channel that asks to confirm reading.
  const targets = (await (await request.get(`${COMM}/channels/targets?scope=CLASS_GROUP`, { headers: teacher })).json()) as {
    id: string;
    name: string;
  }[];
  const group = targets.find((t) => t.name === data.classGroups.related);
  const channel = await request.post(`${COMM}/channels`, {
    headers: teacher,
    data: { name: CHANNEL, scope: 'CLASS_GROUP', targetId: group?.id, audienceStudents: false, audienceParents: true },
  });
  expect(channel.ok(), await channel.text()).toBeTruthy();
  const channelId = ((await channel.json()) as { id: string }).id;
  const post = await request.post(`${COMM}/channels/${channelId}/posts`, {
    headers: teacher,
    data: { body: POST, requiresConfirmation: true },
  });
  expect(post.ok(), await post.text()).toBeTruthy();

  // 3. Ana absent in Tomás's course.
  const courses = (await (
    await request.get(`${API}/v1/courses`, { headers: teacher, params: { search: course, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  const courseId = courses.data.find((c) => c.name === course)?.id as string;
  const book = (await (await request.get(`${API}/v1/gradebook/${courseId}`, { headers: teacher })).json()) as {
    periodId: string;
    classGroups: { id: string; name: string }[];
    buckets: { id: string }[];
  };
  const groupId = book.classGroups.find((g) => g.name === data.classGroups.related)?.id;
  const session = await request.post(`${API}/v1/attendance/sessions`, {
    headers: teacher,
    data: { date: ABSENCE_DATE, courseId, classGroupId: groupId, records: [{ studentId: anaId, status: 'ABSENT' }] },
  });
  expect(session.ok(), await session.text()).toBeTruthy();
  sessionId = ((await session.json()) as { id: string }).id;

  // 4. A published column with Ana's score.
  const created = await request.post(`${API}/v1/grades`, {
    headers: teacher,
    data: { title: COLUMN, courseId, bucketId: book.buckets[0].id, periodId: book.periodId, date: new Date().toISOString(), published: false },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  gradeId = ((await created.json()) as { id: string }).id;
  const fresh = (await (await request.get(`${API}/v1/gradebook/${courseId}`, { headers: teacher })).json()) as {
    rows: { student: { id: string }; cells: { gradeId: string; updatedAt: string | null }[] }[];
  };
  const cell = fresh.rows.find((r) => r.student.id === anaId)?.cells.find((c) => c.gradeId === gradeId);
  const saved = await request.put(`${API}/v1/gradebook/${courseId}/cells`, {
    headers: teacher,
    data: { periodId: book.periodId, cells: [{ gradeId, studentId: anaId, score: 4.5, updatedAt: cell?.updatedAt ?? null }] },
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();
  const published = await request.post(`${API}/v1/gradebook/${courseId}/publish`, { headers: teacher, data: { gradeIds: [gradeId] } });
  expect(published.ok(), await published.text()).toBeTruthy();

  // They are written in the background, right after each save.
  await expect
    .poll(async () => (await paulasNotifications(request)).filter((n) => !n.read).map((n) => n.type).sort(), {
      timeout: 15_000,
    })
    .toEqual(['ATTENDANCE_RECORDED', 'CHANNEL_CONFIRMATION', 'DIRECT_MESSAGE', 'GRADE_PUBLISHED']);
});

test.afterAll(async ({ request }) => {
  await removeColumns(request, [gradeId], { api: API });
  if (sessionId) await request.delete(`${API}/v1/attendance/sessions/${sessionId}`, { headers: teacher });
});

test('the bell counts the four, and Notificaciones lists them by day with child and school @FR-MOB-003.10 @FR-MOB-003.19 @BR-MOB-003.6 @BR-MOB-003.13', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('notifications-unread')).toHaveText('4');
  await page.getByTestId('notifications-link').click();

  await expect(row(page, MESSAGE)).toContainText(`Mensaje de ${teacherName}`);
  await expect(row(page, POST)).toContainText(`Confirma la lectura en «${CHANNEL}»`);
  await expect(absenceRow(page)).toContainText('Ausencia registrada');
  await expect(row(page, COLUMN)).toContainText('Nueva calificación');
  await expect(row(page, COLUMN)).toContainText(`${ana} obtuvo 4.5 en «${COLUMN}» de ${subject}.`);
  for (const notification of [row(page, MESSAGE), absenceRow(page), row(page, COLUMN)]) {
    await expect(notification.locator('.meta')).toContainText(`${ana} · `);
    await expect(notification).toHaveClass(/unread/);
  }

  // FR-MOB-003.19: all four arrived today; each kind has its tone.
  // Older days (earlier runs) may follow, below *Hoy*.
  const days = page.getByTestId('notification-day');
  await expect(days.first()).toHaveText('Hoy');
  await expect(days.filter({ hasText: 'Hoy' })).toHaveCount(1);
  await expect(page.getByRole('list', { name: 'Notificaciones' }).locator('ul').first().locator('.unread')).toHaveCount(4);
  await expect(row(page, COLUMN).locator('.icon')).toHaveAttribute('data-tone', 'grade');
  await expect(absenceRow(page).locator('.icon')).toHaveAttribute('data-tone', 'attendance');
  // BR-MOB-003.13: the post isn't about one child and the organization runs several schools (the seed
  // has an annex), so it names the organization. The single-school case is covered by
  // notifications.service.spec.ts.
  await expect(row(page, POST).locator('.meta')).toContainText(data.organization);
  await expect(row(page, POST).locator('.meta')).not.toContainText(data.school);

  // FR-MOB-003.19: a way back.
  await page.getByTestId('notifications-back').click();
  await expect(page).toHaveURL(/\/home$/);
});

test('each one opens its screen and is then read @FR-MOB-003.10', async ({ page }) => {
  await openCenter(page);

  await row(page, COLUMN).click();
  await expect(page).toHaveURL(/\/courses\/[^/]+\/[^/?]+\?tab=grades/);
  await expect(page.getByRole('tab', { name: 'Notas' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByTestId('notifications-unread')).toHaveText('3');

  await page.getByTestId('notifications-link').click();
  await absenceRow(page).click();
  await expect(page.getByRole('tab', { name: 'Asistencia' })).toHaveAttribute('aria-selected', 'true');

  await ringBell(page);
  await row(page, MESSAGE).click();
  await expect(page.getByTestId('direct')).toBeVisible();
  await expect(page.getByRole('log', { name: 'Mensajes' })).toContainText(MESSAGE);

  await ringBell(page);
  await row(page, POST).click();
  await expect(page).toHaveURL(/\/messages\/channels\/[^/]+$/);
  await expect(page.getByText(POST)).toBeVisible();

  await navigateInApp(page, '/home');
  await expect(page.getByTestId('notifications-unread')).toHaveCount(0);
  await page.getByTestId('notifications-link').click();
  await expect(page.getByRole('button', { name: 'Marcar todas como leídas' })).toHaveCount(0);
});
