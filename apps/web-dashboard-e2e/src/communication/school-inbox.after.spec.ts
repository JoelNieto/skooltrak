import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-004-S02: parents write to "Personal de la escuela", the school inbox; the handlers chosen by
 * the admin answer it, and parents never see who did. Paula asks about Ana here (`direct.after`
 * uses Beto), so the two specs never share a conversation. An `after` spec: it adds a handler and
 * a conversation.
 * docs/product/frd/COM-004-parent-initiated-messages.md · docs/product/slices/COM-004-S02-school-inbox.md
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const staffName = `${personas.staff.firstName} ${personas.staff.lastName}`;
const parentName = `${personas.parent.firstName} ${personas.parent.lastName}`;
const subject = 'Certificado de notas';
const question = '¿Me pueden enviar el certificado de notas de Ana?';
const answer = 'Claro, se lo enviamos mañana por correo.';

type Bearer = { Authorization: string };
async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post('/api/v1/auth/login', {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function anaId(request: APIRequestContext, parent: Bearer): Promise<string> {
  const { children } = (await (await request.get('/api/v1/home/parent/children', { headers: parent })).json()) as {
    children: { studentId: string; name: string }[];
  };
  return children.find((c) => c.name.startsWith('Ana'))?.studentId ?? '';
}

test('until the school has a handler, parents cannot write to it @BR-COM-004.4', async ({ request }) => {
  const parent = await bearer(request, 'parent');
  const ana = await anaId(request, parent);
  expect(
    (await (
      await request.get(`${API}/direct/schools`, { headers: parent, params: { studentId: ana } })
    ).json()) as unknown[],
  ).toEqual([]);
  const res = await request.post(`${API}/direct/inbox`, {
    headers: parent,
    data: { studentId: ana, subject, body: question },
  });
  expect(res.status()).toBe(403);
});

test.describe('as the admin', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('makes the office staff a handler of the school inbox @FR-COM-004.15', async ({ page, request }) => {
    const admin = await bearer(request, 'admin');
    const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as {
      id: string;
      name: string;
    }[];
    const school = schools.find((s) => s.name === data.school);
    expect(school).toBeTruthy();

    await page.goto(`/schools/${school?.id}`);
    await page.getByRole('tab', { name: 'Bandeja' }).click();
    const card = page.getByTestId('school-inbox-handlers');
    await expect(card.getByText('Nadie atiende la bandeja todavía')).toBeVisible();
    await card.getByRole('combobox').selectOption({ label: `${staffName} · ${personas.staff.email}` });
    await card.getByRole('button', { name: 'Agregar' }).click();
    await expect(card.getByRole('list', { name: 'Personas que atienden la bandeja' })).toContainText(staffName);
    await expect(card.getByText('Nadie atiende la bandeja todavía')).toHaveCount(0);
  });
});

test.describe('as the admin, inviting', () => {
  test.use({ storageState: storageStatePath('admin') });
  const invitee = { firstName: 'Marta', lastName: 'Recepción', email: 'recepcion.e2e@skooltrak.test' };

  test('invites office staff who have no account yet @FR-COM-004.17 @BR-COM-004.15', async ({ page, request }) => {
    const admin = await bearer(request, 'admin');
    const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as { id: string; name: string }[];
    const school = schools.find((s) => s.name === data.school);

    await page.goto(`/schools/${school?.id}`);
    await page.getByRole('tab', { name: 'Bandeja' }).click();
    const form = page.getByRole('form', { name: 'Invitar personal administrativo' });
    await form.getByRole('textbox', { name: 'Nombre' }).fill(invitee.firstName);
    await form.getByRole('textbox', { name: 'Apellido' }).fill(invitee.lastName);
    await form.getByRole('textbox', { name: 'Correo' }).fill(invitee.email);
    await form.getByRole('button', { name: 'Enviar invitación' }).click();

    const row = page
      .getByRole('list', { name: 'Personas que atienden la bandeja' })
      .getByRole('listitem')
      .filter({ hasText: `${invitee.firstName} ${invitee.lastName}` });
    // The e2e stack has no real email provider, so the send may be recorded as failed; either way the
    // account exists, is a handler, and can be sent the invitation again.
    await expect(row).toContainText(/Invitación enviada|Invitación pendiente|No se pudo enviar la invitación/);
    await expect(row.getByRole('button', { name: `Reenviar invitación a ${invitee.firstName} ${invitee.lastName}` })).toBeVisible();

    // The login page recognises the pending account as office staff.
    const pending = (await (
      await request.post('/api/v1/auth/check-pending-invitation', { data: { email: invitee.email } })
    ).json()) as { hasPendingInvitation: boolean; role?: string };
    expect(pending).toMatchObject({ hasPendingInvitation: true, role: 'staff' });

    // A teacher's email is never turned into an office-staff account.
    const res = await request.post(`${API}/inbox/schools/${school?.id}/invitations`, {
      headers: admin,
      data: { firstName: 'X', lastName: 'Y', email: personas.teacher.email },
    });
    expect(res.status()).toBe(409);
  });
});

test.describe('as the parent', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('writes to "Personal de la escuela" about Ana @FR-COM-004.7 @FR-COM-004.8', async ({ page }) => {
    await page.goto('/communication/direct');
    await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
    const picker = page.getByTestId('parent-new-message');
    await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Ana/ }).click();
    await picker.getByRole('button', { name: new RegExp(`Personal de la escuela · ${data.school}`) }).click();
    await picker.getByRole('textbox', { name: 'Asunto' }).fill(subject);
    await picker.getByRole('textbox', { name: 'Mensaje' }).fill(question);
    await picker.getByRole('button', { name: 'Enviar' }).click();

    await expect(page.getByRole('heading', { name: `Personal de la escuela · ${data.school}` })).toBeVisible();
    await expect(page.getByText(subject).first()).toBeVisible();
    await expect(page.getByRole('paragraph').filter({ hasText: question })).toBeVisible();
  });
});

test.describe('as the office staff', () => {
  test.use({ storageState: storageStatePath('staff') });

  test('sees the question in the school inbox and answers it @FR-COM-004.9 @FR-COM-004.11', async ({ page }) => {
    await page.goto('/communication/inbox');
    const item = page.getByRole('link', { name: new RegExp(subject) });
    await expect(item).toContainText(parentName);
    await expect(item).toContainText('Por responder');
    await item.click();

    await expect(page.getByRole('heading', { name: subject })).toBeVisible();
    await expect(page.getByRole('paragraph').filter({ hasText: question })).toBeVisible();
    await expect(page.getByText('El acudiente verá tu respuesta como «Personal de la escuela».')).toBeVisible();
    await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).fill(answer);
    await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).press('Enter');
    await expect(page.getByRole('paragraph').filter({ hasText: answer })).toBeVisible();
  });
});

test.describe('as the parent, again', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('reads the answer from "Personal de la escuela", never the person @FR-COM-004.8 @BR-COM-004.14', async ({
    page,
    request,
  }) => {
    await page.goto('/communication/direct');
    await page.getByRole('link', { name: new RegExp(subject) }).click();
    await expect(page.getByRole('paragraph').filter({ hasText: answer })).toBeVisible();
    await expect(page.getByText(staffName)).toHaveCount(0);

    // Not only hidden on screen: the API never sends the handler's name or id to the parent.
    const parent = await bearer(request, 'parent');
    const list = await (await request.get(`${API}/direct`, { headers: parent })).text();
    const conversation = (JSON.parse(list) as { id: string; subject: string | null }[]).find(
      (c) => c.subject === subject,
    );
    const detail = await (await request.get(`${API}/direct/${conversation?.id}`, { headers: parent })).text();
    for (const body of [list, detail]) {
      expect(body).not.toContain(personas.staff.firstName);
      expect(body).not.toContain(personas.staff.email);
    }
  });
});

test('only handlers and admins reach the inbox @BR-COM-004.6 @BR-COM-003.7', async ({ request }) => {
  const staff = await bearer(request, 'staff');
  const [conversation] = (await (await request.get(`${API}/inbox`, { headers: staff })).json()) as { id: string }[];
  expect(conversation).toBeTruthy();

  const admin = await bearer(request, 'admin');
  expect((await request.get(`${API}/inbox/${conversation.id}`, { headers: admin })).status()).toBe(200);
  // Teachers and parents don't hold COMMUNICATION_INBOX; students never reach it.
  for (const persona of ['teacher', 'parent', 'student'] as const) {
    const headers = await bearer(request, persona);
    expect((await request.get(`${API}/inbox`, { headers })).status()).toBe(403);
    expect((await request.get(`${API}/inbox/${conversation.id}`, { headers })).status()).toBe(403);
  }
  // Only admins choose the handlers.
  const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as {
    id: string;
    name: string;
  }[];
  const schoolId = schools.find((s) => s.name === data.school)?.id ?? '';
  expect((await request.get(`${API}/inbox/schools/${schoolId}/handlers`, { headers: staff })).status()).toBe(403);
});
