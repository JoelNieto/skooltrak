import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-003 direct messages (staff ↔ parent), and COM-004-S01: the parent writes to a child's teacher. Runs after the other specs (`*.after.spec.ts`): it adds
 * a conversation about Beto, and the home specs assert on the parent's and teacher's messages.
 * docs/product/frd/COM-003-channels-and-direct.md · docs/product/frd/COM-004-parent-initiated-messages.md
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const parentName = `${personas.parent.firstName} ${personas.parent.lastName}`;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const otherTeacherName = `${personas.otherTeacher.firstName} ${personas.otherTeacher.lastName}`;

async function bearer(request: APIRequestContext, persona: keyof typeof personas) {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

/** The user id inside the JWT of `bearer()`. */
function userIdOf(headers: { Authorization: string }): string {
  const payload = headers.Authorization.split('.')[1];
  return (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { userId: string }).userId;
}

test.describe('Direct messages', () => {
  test.describe('as the teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test("starts a conversation with a student's parent @FR-COM-003.12 @FR-COM-003.13", async ({ page }) => {
      await page.goto('/communication/direct');
      await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
      // COM-006-S05: the new message is a dialog; staff now write the first message in it.
      const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
      await dialog.getByRole('searchbox', { name: 'Buscar estudiante o acudiente' }).fill('Beto');
      await dialog.getByRole('listitem').filter({ hasText: 'Beto' }).getByRole('radio', { name: parentName }).click();
      await dialog.getByRole('textbox', { name: 'Mensaje' }).fill('Beto entregó un trabajo excelente hoy.');
      await dialog.getByRole('button', { name: 'Enviar' }).click();

      await expect(dialog).toBeHidden();
      await expect(page.locator('section header').getByRole('heading', { name: parentName })).toBeVisible();
      await expect(page.getByText('Sobre Beto E2E').first()).toBeVisible();
      await expect(page.getByRole('paragraph').filter({ hasText: 'Beto entregó un trabajo excelente hoy.' })).toBeVisible();
    });
  });

  test.describe('as the parent', () => {
    test.use({ storageState: storageStatePath('parent') });

    test('replies, but cannot start conversations with any parent @FR-COM-003.13 @BR-COM-003.1 @BR-COM-004.2', async ({ page, request }) => {
      await page.goto('/communication/direct');
      await page.getByRole('link', { name: /Sobre Beto E2E/ }).click();
      await expect(page.getByRole('paragraph').filter({ hasText: 'Beto entregó un trabajo excelente hoy.' })).toBeVisible();
      await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).fill('¡Qué buena noticia, gracias!');
      await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).press('Enter');
      await expect(page.getByRole('paragraph').filter({ hasText: '¡Qué buena noticia, gracias!' })).toBeVisible();

      const parent = await bearer(request, 'parent');
      const start = await request.post(`${API}/direct`, { headers: parent, data: { parentUserId: 'anyone' } });
      expect(start.status()).toBe(403);
    });

    test("writes to one of the child's teachers, reopening the conversation about the child @FR-COM-004.1 @FR-COM-004.2 @BR-COM-004.1 @BR-COM-004.3", async ({ page }) => {
      await page.goto('/communication/direct');
      await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
      const picker = dialog.getByTestId('parent-new-message');
      await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Beto/ }).click();

      const teachers = picker.getByRole('radiogroup', { name: /^Docentes/ });
      const tomas = teachers.getByRole('radio', { name: new RegExp(teacherName) });
      await expect(tomas).toContainText('Matemáticas 7° E2E');
      // Olga teaches 8°: not one of Beto's teachers.
      await expect(teachers.getByRole('radio', { name: new RegExp(otherTeacherName) })).toHaveCount(0);

      await tomas.click();
      await picker.getByRole('textbox', { name: 'Mensaje' }).fill('¿Beto puede entregar el proyecto el lunes?');
      await dialog.getByRole('button', { name: 'Enviar' }).click();

      await expect(page.locator('section header').getByRole('heading', { name: teacherName })).toBeVisible();
      await expect(page.getByText('Sobre Beto E2E').first()).toBeVisible();
      await expect(page.getByRole('paragraph').filter({ hasText: '¿Beto puede entregar el proyecto el lunes?' })).toBeVisible();
      // Same teacher, parent and child: the teacher's conversation, not a second one.
      await expect(page.getByRole('paragraph').filter({ hasText: 'Beto entregó un trabajo excelente hoy.' })).toBeVisible();
      await expect(page.getByRole('link', { name: /Sobre Beto E2E/ })).toHaveCount(1);
    });
    test('keeps the draft when the dialog closes and restores it for the same teacher; focus returns @FR-COM-006.10 @FR-COM-006.11 @BR-COM-006.4', async ({ page }) => {
      await page.goto('/communication/direct');
      const opener = page.getByRole('button', { name: 'Nuevo mensaje' }).first();
      await opener.click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
      const pickTeacher = async () => {
        await dialog.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Beto/ }).click();
        await dialog.getByRole('radio', { name: new RegExp(teacherName) }).click();
      };
      await pickTeacher();
      const draft = 'Borrador: ¿puedo recoger a Beto temprano el viernes?';
      await dialog.getByRole('textbox', { name: 'Mensaje' }).fill(draft);

      // Closing keeps the text in memory, with no confirmation; the page and the address stay as they were.
      const url = page.url();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
      expect(page.url()).toBe(url);

      await opener.click();
      await expect(dialog.getByRole('textbox', { name: 'Mensaje' })).toBeHidden();
      await pickTeacher();
      await expect(dialog.getByRole('textbox', { name: 'Mensaje' })).toHaveValue(draft);
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    });
  });

  test.describe('as the teacher, again', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test("sees the parent's message and answers it @FR-COM-004.3", async ({ page }) => {
      await page.goto('/communication/direct');
      await page.getByRole('link', { name: /Sobre Beto E2E/ }).click();
      await expect(page.getByRole('paragraph').filter({ hasText: '¿Beto puede entregar el proyecto el lunes?' })).toBeVisible();
      await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).fill('Sí, el lunes está bien.');
      await page.getByRole('textbox', { name: 'Escribe un mensaje…' }).press('Enter');
      await expect(page.getByRole('paragraph').filter({ hasText: 'Sí, el lunes está bien.' })).toBeVisible();
    });
  });
});

test('a parent only reaches the teachers of their own active children @BR-COM-004.1 @BR-COM-004.2 @BR-COM-004.3 @BR-COM-003.7', async ({ request }) => {
  const parent = await bearer(request, 'parent');
  const teacher = await bearer(request, 'teacher');
  const otherTeacher = await bearer(request, 'otherTeacher');
  const { children } = (await (await request.get('/api/v1/home/parent/children', { headers: parent })).json()) as {
    children: { studentId: string; name: string }[];
  };
  const beto = children.find((c) => c.name.startsWith('Beto'))?.studentId ?? '';
  expect(beto).not.toBe('');
  // Carla is on the teacher's course but isn't Paula's child.
  const admin = await bearer(request, 'admin');
  const courses = (await (
    await request.get('/api/v1/courses', { headers: admin, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  const courseId = courses.data.find((c) => c.name === data.courses.teacherOwn.name)?.id ?? '';
  const roster = (await (await request.get(`/api/v1/students/by-course/${courseId}`, { headers: admin })).json()) as {
    id: string;
    firstName: string;
  }[];
  const carla = roster.find((s) => s.firstName === 'Carla')?.id ?? '';
  expect(carla).not.toBe('');

  const send = (data: Record<string, unknown>) => request.post(`${API}/direct/teachers`, { headers: parent, data });
  expect((await send({ teacherUserId: userIdOf(otherTeacher), studentId: beto, body: 'Hola' })).status()).toBe(403);
  // Not Paula's child: as if Carla didn't exist.
  expect((await send({ teacherUserId: userIdOf(teacher), studentId: carla, body: 'Hola' })).status()).toBe(404);
  expect((await request.get(`${API}/direct/teachers`, { headers: parent, params: { studentId: carla } })).status()).toBe(404);
  expect((await send({ teacherUserId: userIdOf(teacher), body: 'Hola' })).status()).toBe(400);
  expect((await send({ teacherUserId: userIdOf(teacher), studentId: beto, body: '' })).status()).toBe(400);

  // Teachers and students don't use this endpoint.
  expect((await request.get(`${API}/direct/teachers`, { headers: teacher, params: { studentId: beto } })).status()).toBe(403);
  const student = await bearer(request, 'student');
  expect((await request.get(`${API}/direct/teachers`, { headers: student, params: { studentId: beto } })).status()).toBe(403);
});

// ── COM-004-S07: teacher preferences ──────────────────────────────────────
const hours = 'Lunes a viernes, 7:00–15:00';

test.describe('Teacher preferences', () => {
  test.describe('as the teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    // COM-006 FR .9: Preferencias is a dialog on the page; the profile form keeps the same stored values (Q5).
    test('sets office hours in the Preferencias dialog @FR-COM-004.6 @FR-COM-006.9 @FR-COM-006.11', async ({ page }) => {
      await page.goto('/communication/direct');
      const open = page.getByTestId('preferences-button');
      await open.click();
      const dialog = page.getByRole('dialog', { name: 'Preferencias' });
      await expect(dialog.getByRole('checkbox', { name: /Recibir mensajes de acudientes/ })).toBeChecked();
      await dialog.getByRole('textbox', { name: /Horario de atención/ }).fill(hours);
      await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
      await expect(dialog).toBeHidden();
      // No navigation: still on Mensajes directos, and focus is back on the button.
      await expect(page).toHaveURL(/\/communication\/direct$/);
      await expect(open).toBeFocused();

      // The value persisted; Escape closes without saving.
      await open.click();
      await expect(dialog.getByRole('textbox', { name: /Horario de atención/ })).toHaveValue(hours);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(open).toBeFocused();

      // Q5: the teacher's own form shows the same value.
      await page.goto('/profile/teacher');
      await expect(page.getByRole('textbox', { name: 'Horario de atención' })).toHaveValue(hours);
    });
  });

  test.describe('as the parent', () => {
    test.use({ storageState: storageStatePath('parent') });

    test("sees the teacher's office hours @FR-COM-004.6", async ({ page }) => {
      await page.goto('/communication/direct');
      await page.getByRole('link', { name: /Sobre Beto E2E/ }).click();
      await expect(page.getByTestId('office-hours')).toContainText(hours);

      await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
      const picker = page.getByRole('dialog', { name: 'Nuevo mensaje' }).getByTestId('parent-new-message');
      await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Beto/ }).click();
      await expect(
        picker.getByRole('radiogroup', { name: /^Docentes/ }).getByRole('radio', { name: new RegExp(teacherName) }),
      ).toContainText(hours);
    });
  });

  test.describe('as the teacher, opting out', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('turns parent messages off @FR-COM-004.5', async ({ page }) => {
      await page.goto('/profile/teacher');
      await page.getByRole('checkbox', { name: /Las familias pueden iniciar conversaciones/ }).uncheck();
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page).toHaveURL(/\/teachers\//);
    });
  });

  test('an opted-out teacher is not offered, but existing conversations go on @BR-COM-004.12', async ({ request }) => {
    const parent = await bearer(request, 'parent');
    const teacher = await bearer(request, 'teacher');
    const { children } = (await (await request.get('/api/v1/home/parent/children', { headers: parent })).json()) as {
      children: { studentId: string; name: string }[];
    };
    const beto = children.find((c) => c.name.startsWith('Beto'))?.studentId ?? '';
    const teachers = (await (
      await request.get(`${API}/direct/teachers`, { headers: parent, params: { studentId: beto } })
    ).json()) as {
      userId: string;
    }[];
    expect(teachers.map((t) => t.userId)).not.toContain(userIdOf(teacher));
    // Paula already talks with Tomás about Beto: that conversation goes on.
    const res = await request.post(`${API}/direct/teachers`, {
      headers: parent,
      data: { teacherUserId: userIdOf(teacher), studentId: beto, body: 'Gracias por avisar.' },
    });
    expect(res.ok()).toBeTruthy();
    // Preferences are the teacher's own.
    expect((await request.get(`${API}/direct/preferences`, { headers: parent })).status()).toBe(403);

    // Put things back for any later run.
    const reset = await request.put(`${API}/direct/preferences`, {
      headers: teacher,
      data: { acceptsParentMessages: true, officeHours: '' },
    });
    expect(await reset.json()).toEqual({ acceptsParentMessages: true, officeHours: null });
  });
});

test('a teacher cannot write to parents outside their courses and groups @BR-COM-003.8', async ({ request }) => {
  const teacher = await bearer(request, 'teacher');
  const otherTeacher = await bearer(request, 'otherTeacher');
  // `otherTeacher` teaches the 8° course; Ana is in 7° and no spec enrols her there (Beto is, for a
  // while, by `course-roster-admin.after`, which runs alongside this file).
  const ana = data.relatedStudents[0];
  const search = async (headers: { Authorization: string }) => {
    const res = await request.get(`${API}/direct/recipients`, { headers, params: { q: ana } });
    expect(res.ok()).toBeTruthy();
    return (await res.json()) as { student: { name: string }; parents: { name: string }[] }[];
  };
  // Ana has a guardian with an account: her course teacher finds them, so the empty result below means something.
  const own = (await search(teacher)).find((r) => r.student.name === `${ana} E2E`);
  expect(own?.parents.map((p) => p.name)).toContain(parentName);
  expect(await search(otherTeacher)).toEqual([]);
});
