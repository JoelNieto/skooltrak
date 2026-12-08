import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';
import { signIn } from './mobile-helpers';

/**
 * ACA-003-S07: Paula types `#` in her message to Ana's teacher, finds the assignment in the sheet,
 * picks it, sends, and the message shows the chip. It writes a direct message to Paula (the teacher's
 * first one, so the conversation exists), so it is named `*.after-mentions.spec.ts` and runs in the
 * `after-mentions-mobile` project, once everything else is done.
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const COMM = `${API}/v1/communication`;
const KEY = data.assignmentKeys.project;
const TITLE = data.assignment.title;
const ana = `${data.relatedStudents[0]} E2E`;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const LEAD = 'Tengo una duda sobre #';

async function teacherBearer(request: APIRequestContext): Promise<{ Authorization: string }> {
  const res = await request.post(`${API}/v1/auth/login`, {
    data: { email: personas.teacher.email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

test.beforeAll(async ({ request }) => {
  const teacher = await teacherBearer(request);
  const recipients = (await (
    await request.get(`${COMM}/direct/recipients`, { headers: teacher, params: { q: data.relatedStudents[0] } })
  ).json()) as { student: { id: string; name: string }; parents: { id: string; name: string }[] }[];
  const target = recipients.find((r) => r.student.name.startsWith(data.relatedStudents[0]) && r.parents.length);
  expect(target, 'Ana and her guardian').toBeTruthy();
  const sent = await request.post(`${COMM}/direct`, {
    headers: teacher,
    data: { parentUserId: target?.parents[0].id, studentId: target?.student.id, body: 'Hola, ¿cómo van con la tarea? (ACA-003-S07)' },
  });
  expect(sent.ok(), await sent.text()).toBeTruthy();
});

async function openConversation(page: Page) {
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
  return page.getByRole('textbox', { name: 'Mensaje' });
}

test('Paula types #, searches, picks the assignment, sends, and sees the chip @FR-ACA-003.9', async ({ page }) => {
  const box = await openConversation(page);
  await box.pressSequentially(LEAD);

  const sheet = page.getByRole('dialog', { name: 'Mencionar una tarea' });
  await expect(sheet).toBeVisible();
  const search = sheet.getByRole('searchbox', { name: 'Buscar una tarea' });
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');

  // Ana's work is listed (at most 8), each row "title, then KEY · course".
  const rows = sheet.getByRole('radio');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeLessThanOrEqual(8);
  const row = sheet.getByRole('radio', { name: new RegExp(`^${TITLE}, ${KEY}, .+`) });
  await expect(row).toBeVisible();
  await expect(row).toContainText(`${KEY} · `);
  // MOB-001: a tap target of at least 44 points.
  expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);
  expect((await sheet.getByRole('button', { name: 'Cancelar' }).boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);

  await search.fill('proyecto');
  await expect(rows).toHaveCount(1);
  await row.click();

  await expect(sheet).toBeHidden();
  await expect(box).toHaveValue(`Tengo una duda sobre ${KEY} `);
  await expect(box).toBeFocused();
  expect(await box.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual(
    Array(2).fill(`Tengo una duda sobre ${KEY} `.length),
  );

  await page.getByRole('button', { name: 'Enviar' }).click();
  const message = page.getByRole('log', { name: 'Mensajes' }).locator('[data-message]').filter({ hasText: 'Tengo una duda sobre' });
  const chip = message.getByRole('link', { name: `Asignación ${KEY}, ${TITLE}` });
  await expect(chip).toHaveText(`${KEY} · ${TITLE}`);
  await expect(box).toHaveValue('');
});

test('Paula closes the sheet without picking, searches for nothing, and the text stays @FR-ACA-003.9', async ({ page }) => {
  const box = await openConversation(page);
  await box.pressSequentially(LEAD);
  const sheet = page.getByRole('dialog', { name: 'Mencionar una tarea' });
  await expect(sheet).toBeVisible();

  await sheet.getByRole('searchbox', { name: 'Buscar una tarea' }).fill('zzz');
  await expect(sheet.getByText('Sin tareas que coincidan')).toBeVisible();

  await sheet.getByRole('button', { name: 'Cancelar' }).click();
  await expect(sheet).toBeHidden();
  await expect(box).toHaveValue(LEAD);
  await expect(box).toBeFocused();

  // The backdrop closes it too; so does typing on in the same word not reopening it.
  await box.pressSequentially('p');
  await expect(sheet).toBeHidden();
  await box.fill('');
  await box.pressSequentially(LEAD);
  await expect(sheet).toBeVisible();
  await page.mouse.click(190, 40);
  await expect(sheet).toBeHidden();
  await expect(box).toHaveValue(LEAD);
});

test('offline, # opens no sheet @FR-ACA-003.9', async ({ page, context }) => {
  const box = await openConversation(page);
  await context.setOffline(true);
  await expect(page.getByTestId('offline-note')).toBeVisible();
  await expect(box).toHaveJSProperty('readOnly', true);
  await box.press('#');
  await expect(page.getByRole('dialog', { name: 'Mencionar una tarea' })).toHaveCount(0);
  await expect(box).toHaveValue('');
  await context.setOffline(false);
});
