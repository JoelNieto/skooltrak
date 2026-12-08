import { APIRequestContext, expect, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';
import { navigateInApp, signIn, transitionsDone } from './mobile-helpers';

/**
 * ACA-003-S04: a key in a teacher's message is a chip in Paula's app, and tapping it opens Ana's page
 * for that assignment. The teacher writes to Paula about Ana (both of her children see the seeded
 * "Proyecto E2E"); the conversation's child is the one whose page opens. The rule between two children
 * who don't both see it is covered by the API's unit tests, not here (it would need another fixture).
 *
 * It writes a direct message to Paula, whom other mobile specs count, so it is named
 * `*.after-mentions.spec.ts` and runs in the `after-mentions-mobile` project, once everything else,
 * `after-mentions` included, is done.
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const COMM = `${API}/v1/communication`;
const KEY = data.assignmentKeys.project;
const TITLE = data.assignment.title;
const ana = `${data.relatedStudents[0]} E2E`;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const MESSAGE = `Revisen ${KEY} antes del viernes (ACA-003-S04)`;

type Bearer = { Authorization: string };

async function webBearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post(`${API}/v1/auth/login`, {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let anaId = '';

test.beforeAll(async ({ request }) => {
  const teacher = await webBearer(request, 'teacher');
  const recipients = (await (
    await request.get(`${COMM}/direct/recipients`, { headers: teacher, params: { q: data.relatedStudents[0] } })
  ).json()) as { student: { id: string; name: string }; parents: { id: string; name: string }[] }[];
  const target = recipients.find((r) => r.student.name.startsWith(data.relatedStudents[0]) && r.parents.length);
  expect(target, 'Ana and her guardian').toBeTruthy();
  anaId = target?.student.id ?? '';
  const sent = await request.post(`${COMM}/direct`, {
    headers: teacher,
    data: { parentUserId: target?.parents[0].id, studentId: anaId, body: MESSAGE },
  });
  expect(sent.ok(), await sent.text()).toBeTruthy();
});

test('Paula taps the chip in the teacher’s message and lands on Ana’s assignment page @FR-ACA-003.7', async ({
  page,
  context,
}) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  await page
    .getByRole('list', { name: 'Conversaciones' })
    .getByRole('listitem')
    .filter({ hasText: `Sobre ${ana}` })
    .filter({ hasText: teacherName })
    .click();
  await expect(page.getByTestId('direct')).toBeVisible();

  const message = page.getByRole('log', { name: 'Mensajes' }).locator('[data-message]').filter({ hasText: 'antes del viernes' });
  await expect(message).toHaveText(new RegExp(`Revisen ${KEY} · ${TITLE} antes del viernes`));
  const chip = message.getByRole('link', { name: `Asignación ${KEY}, ${TITLE}` });
  await expect(chip).toHaveText(`${KEY} · ${TITLE}`);
  // MOB-001-S06: the tap area is at least 44 points tall, with the chip itself smaller.
  const hit = await chip.evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    return { position: getComputedStyle(el).position, height: after.height, content: after.content };
  });
  expect(hit.position).toBe('relative');
  expect(parseFloat(hit.height)).toBeGreaterThanOrEqual(MIN_TAP_TARGET);

  // Offline the chip is still there, as last loaded (MOB-003-S06): leave and come back without a connection.
  const conversationUrl = new URL(page.url()).pathname;
  await navigateInApp(page, '/home');
  await context.setOffline(true);
  await navigateInApp(page, conversationUrl);
  await expect(chip).toBeVisible();
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await context.setOffline(false);
  await navigateInApp(page, '/home');
  await navigateInApp(page, conversationUrl);
  await expect(chip).toBeVisible();

  await transitionsDone(page);
  await chip.click();
  await expect(page).toHaveURL(new RegExp(`/courses/${anaId}/[^/]+/assignments/[^/]+$`));
  const work = page.getByTestId('assignment');
  await expect(work.getByRole('heading', { level: 1 })).toHaveText(TITLE);
  await expect(work).toContainText(`${data.subjects.teacherOwn} · ${data.relatedStudents[0]}`);
});
