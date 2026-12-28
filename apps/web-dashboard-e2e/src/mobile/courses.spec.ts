import { expect, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { navigateInApp, signIn, chooseChild, childPill, openChildSwitcher } from './mobile-helpers';

/**
 * MOB-003-S04: Cursos. Paula (`parent`) has Ana and Beto in 7°A, both enrolled in the teacher's
 * course. Ana scored 4.0 in the published grade, Beto 2.0 (below the 3.0 pass mark). Their group
 * has an overdue essay, a pending homework, an in-class exam and the project Ana handed in.
 * docs/product/slices/MOB-003-S04-cursos.md
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const ana = `${data.relatedStudents[0]} E2E`;
const beto = `${data.relatedStudents[1]} E2E`;
const subject = data.subjects.teacherOwn;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;

async function openCursos(page: import('@playwright/test').Page, child: string) {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();
  await chooseChild(page, new RegExp(child));
}

test('Cursos lists a child’s courses for the current period, with average and work @FR-MOB-003.9 @FR-MOB-003.20', async ({ page }) => {
  await openCursos(page, ana);

  // MOB-005: no Todos and no alert counts on Cursos.
  const sheet = await openChildSwitcher(page);
  await expect(sheet.getByRole('radio', { name: /Todos/ })).toHaveCount(0);
  await expect(sheet.getByTestId('switcher-count')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  // FR-MOB-003.20: the school year has several periods, so they can be chosen; it opens on the current one.
  const periods = page.getByRole('group', { name: 'Elegir periodo' });
  await expect(periods.getByRole('button', { name: data.period.name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(periods.getByRole('button', { name: data.reviewPeriod.name, exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  const summary = page.getByRole('region', { name: 'Resumen del periodo' });
  await expect(summary).toContainText('aprueba con 3.0');
  // The summary doesn't repeat the rows' vencidas / pendientes.
  await expect(summary).not.toContainText('vencida');

  const row = page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject });
  // The title is the subject, not the course's long name.
  await expect(row.locator('.row-title')).toHaveText(subject);
  await expect(row).toContainText(teacherName);
  await expect(row).toContainText('4.0');
  // DSG-001-S06: one chip, the most urgent; the pending count is in the teacher's line.
  await expect(row.locator('.badge')).toHaveText(['1 vencida']);
  await expect(row.locator('.row-sub')).toHaveText(`${teacherName} · 1 pendiente`);
  // The bar says what it is.
  await expect(row.getByRole('progressbar')).toHaveAccessibleName(/^Promedio 4\.0 de 5\.0$/);
});

test('another child shows their own averages, and the choice is remembered @FR-MOB-003.9', async ({ page }) => {
  await openCursos(page, beto);

  const row = page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject });
  await expect(row).toContainText('2.0');
  await expect(row.locator('.grade-value')).toHaveAttribute('data-band', 'BELOW');

  await page.getByTestId('account-link').click();
  await expect(page.getByTestId('account')).toBeVisible();
  await navigateInApp(page, '/courses');
  await expect(childPill(page)).toContainText(beto.split(' ')[0]);
});

test('a course’s detail shows its figures, work, published grades and attendance @FR-MOB-003.13', async ({ page }) => {
  await openCursos(page, ana);
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject }).click();

  const detail = page.getByTestId('course-detail');
  await expect(detail.getByRole('heading', { name: subject, exact: true })).toBeVisible();
  await expect(detail).toContainText(teacherName);

  const figures = page.getByRole('region', { name: 'Resumen del curso' });
  await expect(figures).toContainText('Promedio');
  await expect(figures).toContainText('4.0');
  await expect(figures).toContainText('1/3');

  const work = page.getByRole('tabpanel', { name: 'Tareas' });
  const status = (title: string) => work.getByRole('listitem').filter({ hasText: title });
  await expect(status(data.studentWork.overdue.title)).toContainText('Vencida');
  await expect(status(data.studentWork.pending.title)).toContainText('Pendiente');
  await expect(status(data.assignment.title)).toContainText('Entregado');
  await expect(status(data.studentWork.inClass.title)).toContainText('Presencial');

  await page.getByRole('tab', { name: 'Notas' }).click();
  const grades = page.getByRole('tabpanel', { name: 'Notas' });
  await expect(grades.getByRole('listitem').filter({ hasText: data.publishedGrade.title })).toContainText('4.0');
  await expect(grades.getByText(data.grade.title)).toHaveCount(0); // unpublished

  await page.getByRole('tab', { name: 'Asistencia' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Asistencia' })).toBeVisible();
});

test('another family’s child, a course the child isn’t in, and a foreign period are refused @BR-MOB-003.7 @BR-MOB-003.8', async ({
  request,
}) => {
  const auth = async (email: string) => {
    const res = await request.post(`${API}/auth/sign-in/email`, {
      headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
      data: { email, password: E2E_PASSWORD },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
  };

  const paula = await auth(personas.parent.email);
  const mine = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { studentId: string; name: string }[];
  };
  const anaId = mine.children.find((c) => c.name === ana)?.studentId;
  expect(anaId).toBeTruthy();

  // Another family's child (Marta's Nico, another organization): 403.
  const marta = await auth(data.multiSchoolGuardian.email);
  const orgs = (await (await request.get(`${API}/v1/me/organizations`, { headers: marta })).json()) as {
    schools: { children: { id: string }[] }[];
  }[];
  const nicoId = orgs[0].schools[0].children[0].id;
  expect((await request.get(`${API}/v1/home/parent/child/${nicoId}/courses`, { headers: paula })).status()).toBe(403);

  // A course of the same school Ana isn't enrolled in (the 8° course): 404.
  const admin = await auth(personas.admin.email);
  const found = (await (
    await request.get(`${API}/v1/courses`, { headers: admin, params: { search: data.courses.otherTeachers.code } })
  ).json()) as { data: { id: string }[] };
  const eighthId = found.data[0]?.id;
  expect(eighthId).toBeTruthy();
  const notEnrolled = await request.get(`${API}/v1/home/parent/child/${anaId}/courses/${eighthId}`, { headers: paula });
  expect(notEnrolled.status()).toBe(404);
  expect(await notEnrolled.text()).toContain('Curso no encontrado');

  // A period that isn't of Ana's school year: 404.
  const foreign = await request.get(`${API}/v1/home/parent/child/${anaId}/courses`, {
    headers: paula,
    params: { periodId: 'not-a-period' },
  });
  expect(foreign.status()).toBe(404);
  expect(await foreign.text()).toContain('Periodo no encontrado');
});
