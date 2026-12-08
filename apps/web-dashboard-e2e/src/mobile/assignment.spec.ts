import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { signIn, chooseChild } from './mobile-helpers';

/**
 * MOB-003-S08: an assignment's page. Paula (`parent`) opens Ana's work in the teacher's course: the
 * project Ana handed in (not yet reviewed), the overdue essay and the in-class exam. The 8° course's
 * homework (another group, a course Ana isn't in) is refused. Read-only: nothing is sent.
 * docs/product/slices/MOB-003-S08-tarea.md
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;
const subject = data.subjects.teacherOwn;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;

async function openWork(page: Page, title: string) {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await chooseChild(page, new RegExp(ana));
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject }).click();
  await page.getByRole('tabpanel', { name: 'Tareas' }).getByRole('link').filter({ hasText: title }).click();
  await expect(page).toHaveURL(/\/courses\/[^/]+\/[^/]+\/assignments\/[^/]+$/);
}

async function phoneBearer(request: APIRequestContext, email: string) {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

test('a handed-in assignment shows its course, due date, instructions and Ana’s submission @FR-MOB-003.15 @BR-COM-006.7', async ({ page }) => {
  await openWork(page, data.assignment.title);

  const page$ = page.getByTestId('assignment');
  await expect(page$.getByRole('heading', { level: 1 })).toHaveText(data.assignment.title);
  await expect(page$).toContainText(`${subject} · ${data.relatedStudents[0]}`);
  await expect(page.getByTestId('assignment-status')).toHaveText('Entregado');
  await expect(page.getByTestId('assignment-due')).toBeVisible();
  await expect(page.getByTestId('assignment-details')).toContainText('Entrega de prueba');
  const submission = page.getByTestId('assignment-submission');
  await expect(submission).toContainText('proyecto.pdf');
  await expect(submission).toContainText('por revisar');
  await expect(page.getByTestId('assignment-grade')).toContainText('Aparecerá cuando el docente la publique.');
  await expect(page$).toContainText(teacherName);

  // Escribir: Mensajes' sheet opens on Ana and Tomás, straight to the message about the assignment
  // (nothing is sent). COM-006 BR .7: /messages/new is retired; the link goes to Mensajes.
  await page.getByTestId('assignment-write').click();
  await expect(page).toHaveURL(/\/messages$/);
  const sheet = page.getByRole('dialog', { name: 'Nuevo mensaje' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: /Mensaje/ })).toHaveValue(`Sobre la tarea «${data.assignment.title}»: `);
  await expect(sheet.getByTestId('recipient-para-name')).toHaveText(teacherName);
});

test('an overdue assignment says how late it is; an in-class one has no submission @FR-MOB-003.15', async ({ page }) => {
  await openWork(page, data.studentWork.overdue.title);
  await expect(page.getByTestId('assignment-status')).toHaveText('Vencida');
  await expect(page.getByTestId('assignment')).toContainText(/Venció (ayer|hace \d+ días)/);
  await expect(page.getByTestId('assignment-submission')).toContainText('Sin entregar: la fecha ya pasó.');

  await page.getByRole('link', { name: `Volver a ${subject}` }).click();
  await page.getByRole('tabpanel', { name: 'Tareas' }).getByRole('link').filter({ hasText: data.studentWork.inClass.title }).click();
  await expect(page.getByTestId('assignment-status')).toHaveText('Presencial');
  await expect(page.getByTestId('assignment-submission')).toHaveCount(0);
  await expect(page.getByTestId('assignment')).toContainText('se entrega en clase');
});

test('another group’s assignment, and another student’s file, are refused @BR-MOB-003.11', async ({ request }) => {
  const paula = await phoneBearer(request, personas.parent.email);
  const children = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { studentId: string; name: string }[];
  };
  const anaId = children.children.find((c) => c.name === ana)?.studentId;
  const betoId = children.children.find((c) => c.name === `${data.relatedStudents[1]} E2E`)?.studentId;
  expect(anaId && betoId).toBeTruthy();

  // The 8° course's homework: another group, a course Ana isn't in.
  const admin = await phoneBearer(request, personas.admin.email);
  const found = (await (
    await request.get(`${API}/v1/courses`, { headers: admin, params: { search: data.courses.otherTeachers.code } })
  ).json()) as { data: { id: string }[] };
  const eighth = (await (
    await request.get(`${API}/v1/assignments/by-course`, {
      headers: admin,
      params: { courseId: found.data[0]?.id ?? '', startDate: '2000-01-01', endDate: '2100-01-01' },
    })
  ).json()) as { id: string; title: string }[];
  const foreign = eighth.find((a) => a.title === data.studentWork.otherGroup.title);
  expect(foreign).toBeTruthy();
  const refused = await request.get(`${API}/v1/home/parent/child/${anaId}/assignments/${foreign?.id}`, { headers: paula });
  expect(refused.status()).toBe(404);
  expect(await refused.text()).toContain('Tarea no encontrada');

  // Ana's project: Beto (same group) handed in nothing, so his page has no file to open.
  const course$ = (await (
    await request.get(`${API}/v1/home/parent/child/${anaId}/courses`, { headers: paula })
  ).json()) as { courses: { id: string; name: string }[] };
  const courseId = course$.courses.find((c) => c.name === course)?.id;
  const detail = (await (
    await request.get(`${API}/v1/home/parent/child/${anaId}/courses/${courseId}`, { headers: paula })
  ).json()) as { work: { assignmentId: string; title: string }[] };
  const project = detail.work.find((w) => w.title === data.assignment.title)?.assignmentId;
  const betoFile = await request.get(`${API}/v1/home/parent/child/${betoId}/assignments/${project}/submission-file`, {
    headers: paula,
  });
  expect(betoFile.status()).toBe(404);
});
