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

/** COM-004-S06: a category the parent may pick for the child's school, by name. */
async function categoryIdOf(
  request: APIRequestContext,
  parent: Bearer,
  studentId: string,
  name: string,
): Promise<string> {
  const [school] = (await (
    await request.get(`${API}/direct/schools`, { headers: parent, params: { studentId } })
  ).json()) as {
    categories: { id: string; name: string }[];
  }[];
  return school?.categories.find((c) => c.name === name)?.id ?? '';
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
    // A category id is required by the API; the missing handler is what's refused.
    data: { studentId: ana, categoryId: 'any', subject, body: question },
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
    const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as {
      id: string;
      name: string;
    }[];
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
    // E2e writes emails to a file instead of sending them (EMAIL_SENDER=file), so the send normally
    // succeeds; the failed state is still tolerated. Either way the account exists, is a handler, and
    // can be sent the invitation again.
    await expect(row).toContainText(/Invitación enviada|Invitación pendiente|No se pudo enviar la invitación/);
    await expect(
      row.getByRole('button', { name: `Reenviar invitación a ${invitee.firstName} ${invitee.lastName}` }),
    ).toBeVisible();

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
    const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
    const picker = dialog.getByTestId('parent-new-message');
    await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Ana/ }).click();
    await picker.getByRole('radio', { name: new RegExp(`Personal de la escuela · ${data.school}`) }).click();
    // COM-004-S06: the school's default categories, in order (COM-006-S05: pills with radio semantics).
    await expect(picker.getByRole('radiogroup', { name: 'Categoría' }).getByRole('radio')).toHaveText([
      'Pagos y estado de cuenta',
      'Matrícula y documentos',
      'Horarios y calendario',
      'Transporte',
      'Otros',
    ]);
    await picker.getByRole('radio', { name: 'Matrícula y documentos' }).click();
    await picker.getByRole('textbox', { name: 'Asunto' }).fill(subject);
    await picker.getByRole('textbox', { name: 'Mensaje' }).fill(question);
    await dialog.getByRole('button', { name: 'Enviar' }).click();

    await expect(page.locator('section header').getByRole('heading', { name: `Personal de la escuela · ${data.school}` })).toBeVisible();
    await expect(page.getByText(subject).first()).toBeVisible();
    await expect(page.getByRole('paragraph').filter({ hasText: question })).toBeVisible();
  });
});

// ── COM-004-S05: what needs the staff ──────────────────────────────────────
test.describe('as the admin, at home', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('the new question shows on the badges and the admin home @FR-COM-004.13 @BR-COM-004.10', async ({
    page,
    request,
  }) => {
    // Sofía's sidebar badge: one conversation nobody has taken.
    const staff = await bearer(request, 'staff');
    const unread = (await (await request.get(`${API}/unread`, { headers: staff })).json()) as { inbox: number };
    expect(unread.inbox).toBe(1);
    const list = (await (await request.get(`${API}/inbox`, { headers: staff })).json()) as {
      subject: string;
      unread: number;
    }[];
    expect(list.find((c) => c.subject === subject)?.unread).toBe(1);
    // Teachers handle no inbox.
    const teacher = await bearer(request, 'teacher');
    expect(((await (await request.get(`${API}/unread`, { headers: teacher })).json()) as { inbox: number }).inbox).toBe(
      0,
    );

    await page.goto('/home');
    // HOM-001-S11: a "Para hoy" row with its own action.
    const tile = page.getByRole('region', { name: 'Para hoy' }).getByRole('listitem').filter({ hasText: /pregunta en la bandeja/ });
    await expect(tile).toContainText('1 sin asignar y 1 por responder');
    await tile.getByRole('link', { name: 'Asignar' }).click();
    await expect(page).toHaveURL(/\/communication\/inbox/);
    // The admin opened the inbox list, not the conversation: Sofía's unread is untouched.
    expect(
      ((await (await request.get(`${API}/inbox`, { headers: staff })).json()) as { unread: number }[])[0].unread,
    ).toBe(1);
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

    // COM-004-S05: opened and answered, so nothing needs Sofía any more.
    await expect
      .poll(async () => {
        const res = await page.request.get(`${API}/unread`, {
          headers: { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('access_token'))}` },
        });
        return ((await res.json()) as { inbox: number }).inbox;
      })
      .toBe(0);

    // COM-004-S03, BR .8: answering an unassigned conversation assigns it to whoever answered.
    await expect(page.getByTestId('inbox-assignment')).toContainText(`Asignada a ${staffName}`);
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `${staffName} tomó la conversación` }),
    ).toBeVisible();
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

test.describe('as the parent, seeing the crest', () => {
  test.use({ storageState: storageStatePath('parent') });
  const HANDLER_IMAGE = 'https://e2e.skooltrak.test/avatars/handler.png';

  test('shows the school crest and no handler photo, colour or name @FR-COM-006.3 @BR-COM-006.2', async ({ page, request }) => {
    // Sofía answered the question and now has a photo; the parent must not get it anywhere.
    const staff = await bearer(request, 'staff');
    const staffId = (JSON.parse(Buffer.from(staff.Authorization.split('.')[1], 'base64url').toString()) as { userId: string }).userId;
    const set = (image: string) => request.patch('/api/v1/users', { headers: staff, data: { id: staffId, image } });
    expect((await set(HANDLER_IMAGE)).ok()).toBeTruthy();
    try {
      await page.goto('/communication/direct');
      const row = page.getByRole('complementary', { name: 'Conversaciones' }).getByRole('link', { name: new RegExp(subject) });
      // The crest is a rounded square (initials of the school when it has no logo), never a person.
      await expect(row.locator('ui-avatar.ui-avatar--square').first()).toBeVisible();
      await row.click();
      await expect(page.getByRole('paragraph').filter({ hasText: answer })).toBeVisible();
      await expect(page.locator('lib-thread-scroll-pane ui-avatar.ui-avatar--square')).toHaveCount(1);

      const parent = await bearer(request, 'parent');
      const list = await (await request.get(`${API}/direct`, { headers: parent })).text();
      const found = (JSON.parse(list) as { id: string; subject: string | null; counterpart: unknown }[]).find((c) => c.subject === subject);
      const detail = await (await request.get(`${API}/direct/${found?.id}`, { headers: parent })).text();
      for (const body of [list, detail]) {
        expect(body).not.toContain('handler.png');
        expect(body).not.toContain(personas.staff.firstName);
        expect(body).not.toContain(staffId);
      }
      expect(found?.counterpart).toEqual({ id: 'school-staff', name: 'Personal de la escuela', imageUrl: null, color: null });
    } finally {
      await set('');
    }
  });
});

// ── COM-004-S03: take, assign and reassign ──────────────────────────────────
const second = { subject: 'Horario de diciembre', body: '¿Cuál es el horario de la última semana de clases?' };
const inviteeName = 'Marta Recepción';
let secondId = '';

test('the parent asks a second question @FR-COM-004.7', async ({ request }) => {
  const parent = await bearer(request, 'parent');
  const studentId = await anaId(request, parent);
  const res = await request.post(`${API}/direct/inbox`, {
    headers: parent,
    data: {
      studentId,
      categoryId: await categoryIdOf(request, parent, studentId, 'Horarios y calendario'),
      subject: second.subject,
      body: second.body,
    },
  });
  expect(res.ok()).toBeTruthy();
  secondId = ((await res.json()) as { id: string }).id;
});

test.describe('as the office staff, assigning', () => {
  test.use({ storageState: storageStatePath('staff') });

  test('finds it under "Sin asignar" and takes it @FR-COM-004.9 @FR-COM-004.10', async ({ page }) => {
    await page.goto('/communication/inbox');
    const filters = page.getByRole('group', { name: 'Filtro' });
    await filters.getByRole('button', { name: 'Sin asignar' }).click();
    await expect(page.getByRole('link', { name: new RegExp(subject) })).toHaveCount(0);
    await page.getByRole('link', { name: new RegExp(second.subject) }).click();

    await page.getByTestId('inbox-assignment').getByRole('button', { name: 'Tomar' }).click();
    await expect(page.getByTestId('inbox-assignment')).toContainText(`Asignada a ${staffName}`);
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `${staffName} tomó la conversación` }),
    ).toBeVisible();

    await filters.getByRole('button', { name: 'Asignadas a mí' }).click();
    await expect(page.getByRole('link', { name: new RegExp(second.subject) })).toBeVisible();
    await filters.getByRole('button', { name: 'Sin asignar' }).click();
    await expect(page.getByRole('link', { name: new RegExp(second.subject) })).toHaveCount(0);
  });
});

test.describe('as the admin, assigning', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('reassigns it to another handler @FR-COM-004.10 @BR-COM-004.7', async ({ page }) => {
    await page.goto(`/communication/inbox/${secondId}`);
    const assignment = page.getByTestId('inbox-assignment');
    await assignment.getByRole('combobox', { name: 'Reasignar a' }).selectOption({ label: inviteeName });
    await assignment.getByRole('button', { name: 'Reasignar' }).click();
    await expect(assignment).toContainText(`Asignada a ${inviteeName}`);
    const adminName = `${personas.admin.firstName} ${personas.admin.lastName}`;
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `${adminName} asignó la conversación a ${inviteeName}` }),
    ).toBeVisible();
  });
});

test('only the assignee or an admin reassigns, and only to handlers @BR-COM-004.7 @BR-COM-004.6', async ({
  request,
}) => {
  const staff = await bearer(request, 'staff');
  const admin = await bearer(request, 'admin');
  const teacher = await bearer(request, 'teacher');
  const assign = (headers: Bearer, data: Record<string, string> = {}) =>
    request.post(`${API}/inbox/${secondId}/assign`, { headers, data });

  // Marta has it now: Sofía can't take it back (409) nor hand it on (403).
  expect((await assign(staff)).status()).toBe(409);
  const detail = (await (await request.get(`${API}/inbox/${secondId}`, { headers: admin })).json()) as {
    assignee: { id: string; name: string } | null;
    parent: { id: string };
  };
  expect((await assign(staff, { assigneeUserId: detail.parent.id })).status()).toBe(403);
  // An admin can, but only to someone who handles the school.
  const teacherId = JSON.parse(Buffer.from(teacher.Authorization.split('.')[1], 'base64url').toString())
    .userId as string;
  expect((await assign(admin, { assigneeUserId: teacherId })).status()).toBe(400);
  // Teachers don't reach the inbox at all.
  expect((await assign(teacher)).status()).toBe(403);

  // Removing Marta from the school's handlers puts her conversations back to "Sin asignar".
  const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as {
    id: string;
    name: string;
  }[];
  const schoolId = schools.find((s) => s.name === data.school)?.id ?? '';
  const martaId = detail.assignee?.id ?? '';
  expect(detail.assignee?.name).toBe(inviteeName);
  expect(
    (await request.delete(`${API}/inbox/schools/${schoolId}/handlers/${martaId}`, { headers: admin })).ok(),
  ).toBeTruthy();
  const after = (await (await request.get(`${API}/inbox/${secondId}`, { headers: admin })).json()) as {
    assignee: unknown;
    history: { type: string }[];
  };
  expect(after.assignee).toBeNull();
  expect(after.history.map((e) => e.type)).toEqual(['ASSIGNED', 'ASSIGNED', 'UNASSIGNED']);

  // The parent was never told who handled it.
  const parent = await bearer(request, 'parent');
  const forParent = await (await request.get(`${API}/direct/${secondId}`, { headers: parent })).text();
  expect(forParent).not.toContain(inviteeName);
  expect(forParent).not.toContain(personas.staff.firstName);
});

// ── COM-004-S04: resolve and reopen; the status parents see ───────────────
// Now: "Certificado de notas" is Sofía's (she answered it); "Horario de diciembre" is unassigned again.

test.describe('as the parent, following up', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('sees "En atención" and "Recibido", never who @FR-COM-004.8', async ({ page }) => {
    await page.goto('/communication/direct');
    await expect(page.getByRole('link', { name: new RegExp(subject) })).toContainText('En atención');
    await expect(page.getByRole('link', { name: new RegExp(second.subject) })).toContainText('Recibido');
  });
});

test.describe('as the office staff, resolving', () => {
  test.use({ storageState: storageStatePath('staff') });

  test('marks her conversation resolved; it moves to "Resueltas" @FR-COM-004.12 @FR-COM-004.9', async ({ page }) => {
    await page.goto('/communication/inbox');
    await page.getByRole('link', { name: new RegExp(subject) }).click();
    await page.getByTestId('inbox-assignment').getByRole('button', { name: 'Marcar como resuelta' }).click();
    await expect(page.getByTestId('inbox-resolved')).toContainText(`Resuelta por ${staffName}`);
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `${staffName} marcó la conversación como resuelta` }),
    ).toBeVisible();

    const filters = page.getByRole('group', { name: 'Filtro' });
    await filters.getByRole('button', { name: 'Todas' }).click();
    await expect(page.getByRole('link', { name: new RegExp(subject) })).toHaveCount(0);
    await filters.getByRole('button', { name: 'Resueltas' }).click();
    await expect(page.getByRole('link', { name: new RegExp(subject) })).toContainText('Resuelta');
  });
});

test('only the assignee or an admin resolves @BR-COM-004.9', async ({ request }) => {
  // "Horario de diciembre" is unassigned: Sofía doesn't have it.
  const staff = await bearer(request, 'staff');
  expect((await request.post(`${API}/inbox/${secondId}/resolve`, { headers: staff })).status()).toBe(403);
  const teacher = await bearer(request, 'teacher');
  expect((await request.post(`${API}/inbox/${secondId}/resolve`, { headers: teacher })).status()).toBe(403);
});

test.describe('as the parent, writing again', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('sees "Resuelto", and writing again reopens it @FR-COM-004.8 @BR-COM-004.9', async ({ page }) => {
    await page.goto('/communication/direct');
    await page.getByRole('link', { name: new RegExp(subject) }).click();
    await expect(page.getByTestId('inbox-status')).toHaveText('Resuelto');
    await page
      .getByRole('textbox', { name: 'Escribe un mensaje…' })
      .fill('Perdón, ¿también la constancia de matrícula?');
    await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).press('Enter');
    await expect(page.getByTestId('inbox-status')).toHaveText('En atención');
  });
});

test.describe('as the admin, reopening', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('sees it back with Sofía, then resolves and reopens it by hand @FR-COM-004.12 @BR-COM-004.9', async ({
    page,
  }) => {
    const parentNameFull = `${personas.parent.firstName} ${personas.parent.lastName}`;
    const adminName = `${personas.admin.firstName} ${personas.admin.lastName}`;
    await page.goto('/communication/inbox');
    await page.getByRole('link', { name: new RegExp(subject) }).click();
    await expect(page.getByTestId('inbox-assignment')).toContainText(`Asignada a ${staffName}`);
    await expect(
      page
        .getByTestId('inbox-event')
        .filter({ hasText: `${parentNameFull} escribió de nuevo y la conversación se reabrió` }),
    ).toBeVisible();

    await page.getByTestId('inbox-assignment').getByRole('button', { name: 'Marcar como resuelta' }).click();
    await expect(page.getByTestId('inbox-resolved')).toContainText(`Resuelta por ${adminName}`);
    await page.getByTestId('inbox-resolved').getByRole('button', { name: 'Reabrir' }).click();
    await expect(page.getByTestId('inbox-resolved')).toHaveCount(0);
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `${adminName} reabrió la conversación` }),
    ).toBeVisible();
    await expect(page.getByTestId('inbox-assignment')).toContainText(`Asignada a ${staffName}`);
  });
});

// ── COM-004-S06: categories ────────────────────────────────────────────────
const third = { subject: 'Talla del uniforme', body: '¿Dónde se compra el uniforme de educación física?' };

test.describe('as the admin, categories', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('adds "Uniformes" for Sofía and deactivates "Transporte" @FR-COM-004.16 @BR-COM-004.13', async ({
    page,
    request,
  }) => {
    const admin = await bearer(request, 'admin');
    const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as {
      id: string;
      name: string;
    }[];
    await page.goto(`/schools/${schools.find((s) => s.name === data.school)?.id}`);
    await page.getByRole('tab', { name: 'Bandeja' }).click();
    const card = page.getByTestId('school-inbox-categories');
    const list = card.getByRole('list', { name: 'Categorías' });
    await expect(list.getByRole('listitem')).toHaveCount(5);

    await card.getByRole('textbox', { name: 'Nueva categoría' }).fill('Uniformes');
    await card.getByRole('button', { name: 'Agregar' }).click();
    await card.getByRole('combobox', { name: 'Asignar automáticamente Uniformes' }).selectOption({ label: staffName });
    await expect(card.getByRole('combobox', { name: 'Asignar automáticamente Uniformes' })).toHaveValue(/.+/);

    const transporte = list.getByRole('listitem').filter({ hasText: 'Transporte' });
    await transporte.getByRole('button', { name: 'Desactivar' }).click();
    await expect(transporte).toContainText('Inactiva');

    // "Matrícula y documentos" has a conversation: it can't be deleted, only deactivated.
    await expect(list.getByRole('button', { name: 'Eliminar Matrícula y documentos' })).toHaveCount(0);
  });
});

test.describe('as the parent, with categories', () => {
  test.use({ storageState: storageStatePath('parent') });

  test('asks about uniforms; it goes straight to someone @FR-COM-004.7 @BR-COM-004.13', async ({ page }) => {
    await page.goto('/communication/direct');
    await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
    const picker = dialog.getByTestId('parent-new-message');
    await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Ana/ }).click();
    await picker.getByRole('radio', { name: new RegExp(`Personal de la escuela · ${data.school}`) }).click();
    const category = picker.getByRole('radiogroup', { name: 'Categoría' });
    await expect(category.getByRole('radio', { name: 'Transporte' })).toHaveCount(0);
    await category.getByRole('radio', { name: 'Uniformes' }).click();
    await picker.getByRole('textbox', { name: 'Asunto' }).fill(third.subject);
    await picker.getByRole('textbox', { name: 'Mensaje' }).fill(third.body);
    await dialog.getByRole('button', { name: 'Enviar' }).click();

    await expect(page.getByRole('paragraph').filter({ hasText: third.body })).toBeVisible();
    await expect(page.getByTestId('inbox-status')).toHaveText('En atención');
    await expect(page.getByText(staffName)).toHaveCount(0);
  });
});

test.describe('as the office staff, categories', () => {
  test.use({ storageState: storageStatePath('staff') });

  test('sees it assigned automatically, filters by category and moves it @FR-COM-004.9 @FR-COM-004.12', async ({
    page,
  }) => {
    await page.goto('/communication/inbox');
    await page.getByRole('combobox', { name: 'Categoría' }).selectOption({ label: 'Uniformes' });
    await expect(page.getByRole('link', { name: new RegExp(subject) })).toHaveCount(0);
    await page.getByRole('link', { name: new RegExp(third.subject) }).click();

    await expect(page.getByTestId('inbox-assignment')).toContainText(`Asignada a ${staffName}`);
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `Asignada automáticamente por categoría a ${staffName}` }),
    ).toBeVisible();

    await page
      .getByTestId('inbox-category')
      .getByRole('combobox', { name: 'Cambiar categoría' })
      .selectOption({ label: 'Otros' });
    await expect(page.getByTestId('inbox-category')).toContainText('Otros');
    await expect(
      page.getByTestId('inbox-event').filter({ hasText: `${staffName} cambió la categoría a Otros` }),
    ).toBeVisible();
  });
});

test('categories in use stay; inactive ones are refused @BR-COM-004.13', async ({ request }) => {
  const admin = await bearer(request, 'admin');
  const schools = (await (await request.get('/api/v1/schools', { headers: admin })).json()) as {
    id: string;
    name: string;
  }[];
  const schoolId = schools.find((s) => s.name === data.school)?.id ?? '';
  const categories = (await (
    await request.get(`${API}/inbox/schools/${schoolId}/categories`, { headers: admin })
  ).json()) as {
    id: string;
    name: string;
    active: boolean;
  }[];
  const byName = (n: string) => categories.find((c) => c.name === n)?.id ?? '';
  expect(
    (
      await request.delete(`${API}/inbox/schools/${schoolId}/categories/${byName('Matrícula y documentos')}`, {
        headers: admin,
      })
    ).status(),
  ).toBe(409);

  const parent = await bearer(request, 'parent');
  const res = await request.post(`${API}/direct/inbox`, {
    headers: parent,
    data: {
      studentId: await anaId(request, parent),
      categoryId: byName('Transporte'),
      subject: 'Ruta',
      body: '¿Hay ruta?',
    },
  });
  expect(res.status()).toBe(400);
  // Office staff don't manage categories.
  const staff = await bearer(request, 'staff');
  expect((await request.get(`${API}/inbox/schools/${schoolId}/categories`, { headers: staff })).status()).toBe(403);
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
