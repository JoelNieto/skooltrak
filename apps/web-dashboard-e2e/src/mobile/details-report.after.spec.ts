import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * COM-006-S07: on the phone, the bar of a direct conversation opens *Detalles* in a sheet, and
 * *Reportar conversación* unfolds inside that sheet (FR .14, BR .4, .6).
 * docs/product/slices/COM-006-S07-phone-details-sheet.md
 *
 * A report cannot be taken back (an admin resolves it), and POST direct reopens the conversation of the
 * same teacher, parent and child, so this spec owns a triple no other spec uses: Olga, Paula and Ana.
 * `compose.after` writes to Olga about Beto, and the web specs use Tomás. Olga teaches none of Paula's
 * children, so she is made the homeroom teacher of 7°A for the spec (as `compose.after` does) and cleared
 * at the end; Paula starts the conversation through the API. It fails loudly if the triple already has a
 * conversation or a report. The admin resolves the report in `afterAll`, so the open report cannot reach
 * a spec that counts the organization's reports. An `after` spec: it writes a conversation and a report.
 */
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 375, height: 800 } });

const API = `http://localhost:${E2E_API_PORT}/api`;
const COMM = `${API}/v1/communication`;
const olgaName = `${personas.otherTeacher.firstName} ${personas.otherTeacher.lastName}`;
const ana = `${data.relatedStudents[0]} E2E`;
const MESSAGE = '¿Cómo va Ana en las clases de apoyo? (COM-006-S07)';
const REASON = 'El tono del mensaje no me pareció adecuado. (COM-006-S07)';
const STORED_REASON = `Otro motivo: ${REASON}`;
const RESOLUTION = 'Cerrado por la prueba de la hoja Detalles. (COM-006-S07)';
const LABEL = `Consejero/a de ${data.classGroups.related}`;

type Bearer = { Authorization: string };
let admin: Bearer;
let paula: Bearer;
let olga: Bearer;
let groupId = '';
let homeroomSet = false;
let conversationId = '';

async function webBearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post(`${API}/v1/auth/login`, { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

function userIdOf(headers: Bearer): string {
  return (JSON.parse(Buffer.from(headers.Authorization.split('.')[1], 'base64url').toString()) as { userId: string }).userId;
}

type Report = { id: string; reason: string; resolution: string | null };
const reports = async (request: APIRequestContext) =>
  (await (await request.get(`${COMM}/direct/reports`, { headers: admin })).json()) as Report[];

/** Paula signs in on the phone and opens the conversation (a reload would drop the app's in-memory session). */
async function openConversation(page: Page): Promise<void> {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await navigateInApp(page, `/messages/direct/${conversationId}`);
  await expect(page.getByTestId('direct').getByRole('heading', { name: olgaName })).toBeVisible();
}

test.beforeAll(async ({ request }) => {
  [admin, paula, olga] = await Promise.all([webBearer(request, 'admin'), webBearer(request, 'parent'), webBearer(request, 'otherTeacher')]);

  // The triple must be new: Olga has no conversation about Ana, and Paula none with Olga.
  const olgas = (await (await request.get(`${COMM}/direct`, { headers: olga })).json()) as { student: { name: string } | null }[];
  expect(olgas.filter((c) => c.student?.name === ana), `${olgaName} must have no conversation about ${ana}`).toEqual([]);

  const teachers = (await (
    await request.get(`${API}/v1/teachers`, { headers: admin, params: { search: personas.otherTeacher.firstName, pageSize: 10 } })
  ).json()) as { data: { id: string; firstName: string }[] };
  const olgaId = teachers.data.find((t) => t.firstName === personas.otherTeacher.firstName)?.id;
  expect(olgaId, `${olgaName} is a teacher`).toBeTruthy();
  const groups = (await (await request.get(`${API}/v1/class-groups`, { headers: admin, params: { pageSize: 50 } })).json()) as {
    data: { id: string; name: string }[];
  };
  groupId = groups.data.find((g) => g.name === data.classGroups.related)?.id ?? '';
  expect(groupId, `${data.classGroups.related} exists`).toBeTruthy();
  const set = await request.patch(`${API}/v1/class-groups`, { headers: admin, data: { id: groupId, teacherId: olgaId } });
  expect(set.ok(), await set.text()).toBeTruthy();
  homeroomSet = true;

  const { children } = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { studentId: string; name: string }[];
  };
  const anaId = children.find((c) => c.name === ana)?.studentId;
  expect(anaId, `${ana} is Paula's child`).toBeTruthy();
  const created = await request.post(`${COMM}/direct/teachers`, {
    headers: paula,
    data: { teacherUserId: userIdOf(olga), studentId: anaId, body: MESSAGE },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  conversationId = ((await created.json()) as { id: string }).id;

  const detail = (await (await request.get(`${COMM}/direct/${conversationId}`, { headers: paula })).json()) as {
    reported: boolean;
    messageCount: number;
  };
  expect(detail.reported, 'the conversation must not be reported yet').toBe(false);
  expect(detail.messageCount, 'the conversation must be new').toBe(1);
});

test.afterAll(async ({ request }) => {
  try {
    // An open report would stay in the admin's list for the rest of the suite.
    const mine = (await reports(request)).find((r) => r.reason === STORED_REASON && !r.resolution);
    if (mine) {
      const res = await request.post(`${COMM}/direct/reports/${mine.id}/resolve`, { headers: admin, data: { resolution: RESOLUTION } });
      expect(res.ok(), await res.text()).toBeTruthy();
    }
  } finally {
    if (homeroomSet) await request.patch(`${API}/v1/class-groups`, { headers: admin, data: { id: groupId, teacherId: null } });
  }
});

test('Detalles opens from the bar with the counterpart, the child and the conversation; Listo closes it and focus returns @FR-COM-006.14 @BR-COM-006.4', async ({
  page,
}) => {
  await openConversation(page);
  // The bar's line is "Sobre {hijo} · {rol}".
  await expect(page.locator('mob-thread-bar')).toContainText(`Sobre ${ana} · ${LABEL}`);

  const bar = page.getByTestId('details-open');
  const box = await bar.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(bar).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(bar).toHaveAttribute('aria-expanded', 'false');
  await bar.click();

  const sheet = page.getByRole('dialog', { name: 'Detalles' });
  await expect(sheet).toBeVisible();
  await expect(bar).toHaveAttribute('aria-expanded', 'true');
  // No route change (BR .4).
  await expect(page).toHaveURL(new RegExp(`/messages/direct/${conversationId}$`));
  await expect(sheet.getByTestId('details-name')).toHaveText(olgaName);
  await expect(sheet.getByTestId('counterpart-label')).toHaveText(LABEL);
  expect(Math.round((await sheet.locator('mob-row-avatar.face').boundingBox())?.width ?? 0)).toBe(72);
  await expect(sheet.getByTestId('details-about')).toContainText(`Sobre ${ana}`);
  await expect(sheet.getByTestId('details-child')).toHaveText(ana);
  await expect(sheet.getByTestId('details-group')).toHaveText(data.classGroups.related);
  await expect(sheet.getByTestId('details-school-name')).toHaveText(data.school);
  await expect(sheet.getByTestId('started-by')).toContainText('Iniciada por ti el');
  await expect(sheet.getByTestId('message-count')).toHaveText('1 mensaje');
  await expect(sheet.getByTestId('report-open')).toHaveAttribute('aria-expanded', 'false');
  await expect(sheet.getByTestId('details-done')).toHaveText('Listo');

  await sheet.getByTestId('details-done').click();
  await expect(sheet).toBeHidden();
  await expect(bar).toHaveAttribute('aria-expanded', 'false');
  await expect(bar).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/messages/direct/${conversationId}$`));
});

test('Reportar unfolds inside the sheet; Otro motivo needs text; Cancelar folds it back @FR-COM-006.14 @BR-COM-006.6', async ({ page }) => {
  await openConversation(page);
  await page.getByTestId('details-open').click();
  const sheet = page.getByRole('dialog', { name: 'Detalles' });
  await expect(sheet).toBeVisible();

  await sheet.getByTestId('report-open').click();
  await expect(sheet.getByTestId('report-open')).toHaveAttribute('aria-expanded', 'true');
  // Still one sheet; the first reason takes focus.
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const radios = sheet.getByRole('radiogroup', { name: '¿Qué pasó?' }).getByRole('radio');
  await expect(radios).toHaveText(['Lenguaje inapropiado', 'Acoso o amenazas', 'Otro motivo']);
  await expect(radios.first()).toBeFocused();
  await expect(sheet).toContainText('La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre.');
  const send = sheet.getByTestId('report-send');
  await expect(send).toBeDisabled();
  await expect(sheet.getByTestId('details-done')).toHaveCount(0);

  await sheet.getByRole('radio', { name: 'Otro motivo' }).click();
  await expect(send).toBeDisabled();
  await sheet.getByRole('textbox', { name: 'Cuéntanos más' }).fill(REASON);
  await expect(send).toBeEnabled();
  await sheet.getByRole('textbox', { name: 'Cuéntanos más' }).fill('');
  await expect(send).toBeDisabled();

  await sheet.getByTestId('report-cancel').click();
  await expect(sheet.getByTestId('report-form')).toHaveCount(0);
  await expect(sheet.getByTestId('report-open')).toHaveAttribute('aria-expanded', 'false');
  await expect(sheet.getByTestId('details-done')).toBeVisible();
  // Nothing was sent.
  expect((await reports(page.request)).filter((r) => r.reason === STORED_REASON)).toEqual([]);
});

test('sending shows Reportada and no report button, and it stays after opening the conversation again @FR-COM-006.14 @BR-COM-006.6', async ({
  page,
}) => {
  await openConversation(page);
  await page.getByTestId('details-open').click();
  const sheet = page.getByRole('dialog', { name: 'Detalles' });
  await sheet.getByTestId('report-open').click();
  await sheet.getByRole('radio', { name: 'Otro motivo' }).click();
  await sheet.getByRole('textbox', { name: 'Cuéntanos más' }).fill(REASON);
  await sheet.getByTestId('report-send').click();

  // The sheet folds back to the details, with Reportada instead of the button.
  await expect(sheet.getByTestId('details-reported')).toContainText('Reportada');
  await expect(sheet.getByTestId('report-open')).toHaveCount(0);
  await expect(sheet.getByTestId('report-form')).toHaveCount(0);
  await expect(sheet.getByTestId('report-error')).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/messages/direct/${conversationId}$`));
  await sheet.getByTestId('details-done').click();
  await expect(sheet).toBeHidden();

  // Away and back: the conversation is read again, and it is still reported.
  await navigateInApp(page, '/home');
  await navigateInApp(page, `/messages/direct/${conversationId}`);
  await expect(page.getByTestId('direct').getByRole('heading', { name: olgaName })).toBeVisible();
  await page.getByTestId('details-open').click();
  await expect(sheet.getByTestId('details-reported')).toContainText('Reportada');
  await expect(sheet.getByTestId('report-open')).toHaveCount(0);
});

test('the admin sees the report @FR-COM-006.14 @BR-COM-006.6', async ({ request }) => {
  // BR .6: the phone stores the option's label, then ": " and the text, as the web does.
  const report = (await reports(request)).find((r) => r.reason === STORED_REASON);
  expect(report, 'the report is in the admin list').toBeTruthy();
  expect((await request.get(`${COMM}/direct/reports/conversations/${conversationId}`, { headers: admin })).ok()).toBeTruthy();
});
