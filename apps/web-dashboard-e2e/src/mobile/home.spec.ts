import { expect, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * MOB-003-S01: Inicio for guardians. Paula (`parent`) has Ana (overdue work + charge due soon) and
 * Beto (overdue work + average below the pass mark), both at Colegio E2E (see HOM-001-S06).
 * docs/product/slices/MOB-003-S01-inicio.md
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const ana = `${data.relatedStudents[0]} E2E`;
const beto = `${data.relatedStudents[1]} E2E`;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;

test('Inicio opens on Todos with every child’s alerts, each labelled with child and school @FR-MOB-003.1', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: `Hola, ${personas.parent.firstName}` })).toBeVisible();

  const switcher = page.getByRole('group', { name: 'Elegir hijo' });
  await expect(switcher.getByRole('button', { name: /Todos/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(switcher.getByRole('button', { name: new RegExp(ana) })).toContainText('2 alertas');
  await expect(switcher.getByRole('button', { name: new RegExp(beto) })).toContainText(`${data.school}`);

  const alerts = page.getByRole('region', { name: 'Requiere tu atención · Todos' });
  // Both children have the overdue essay: Ana's one alert, Beto's "2 tareas vencidas".
  const anaOverdue = alerts.getByRole('listitem').filter({ hasText: `${ana} · ${data.school}` }).filter({ hasText: 'Tarea vencida' });
  await expect(anaOverdue).toContainText(data.studentWork.overdue.title);
  await expect(alerts.getByRole('listitem').filter({ hasText: `${beto} · ${data.school}` }).filter({ hasText: '2 tareas vencidas' })).toHaveCount(1);
  await expect(alerts.getByRole('listitem').filter({ hasText: 'Pago próximo a vencer' })).toContainText(ana);
  await expect(alerts.getByRole('listitem').filter({ hasText: `Nota baja en ${data.courses.teacherOwn.name}` })).toContainText(
    `${beto} · ${data.school}`,
  );
  await expect(alerts.getByRole('listitem')).toHaveCount(4);
});

test('focusing one child shows what the web parent home shows, each thing once, and the choice is remembered @FR-MOB-003.2 @FR-MOB-003.3 @FR-MOB-003.17', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();

  const alerts = page.getByRole('region', { name: `Requiere tu atención · ${data.relatedStudents[0]}` });
  await expect(alerts.getByText('Pago próximo a vencer')).toBeVisible();
  await expect(alerts.getByText('Tarea vencida')).toBeVisible();

  const tiles = page.getByTestId('kpi');
  await expect(tiles.filter({ hasText: 'Promedio del periodo' })).toContainText(/4\.0\s*\/ 5\.0/);
  const pending = tiles.filter({ hasText: 'Entregas pendientes' });
  await expect(pending).toContainText('2');
  await expect(pending).toContainText('1 vencida');

  const work = page.getByRole('region', { name: 'Próximas tareas y evaluaciones' });
  await expect(work.getByRole('listitem').filter({ hasText: data.studentWork.pending.title })).toContainText('Pendiente');

  const grades = page.getByRole('region', { name: 'Calificaciones recientes' });
  await expect(grades.getByText(data.publishedGrade.title, { exact: false })).toBeVisible();
  await expect(grades.getByText(data.grade.title, { exact: false })).toHaveCount(0); // unpublished

  const account = page.getByRole('region', { name: 'Estado de cuenta' });
  await expect(account.getByText('Pendiente', { exact: true })).toBeVisible();
  await expect(account).toContainText(data.charge.description);

  // FR-MOB-003.17: each thing once. The overdue essay is in the alerts, not again in the list; the
  // charge is in Estado de cuenta, with no Saldo tile.
  await expect(work.getByRole('listitem').filter({ hasText: data.studentWork.overdue.title })).toHaveCount(0);
  await expect(tiles).toHaveCount(3);
  await expect(tiles.filter({ hasText: 'Saldo' })).toHaveCount(0);

  await expect(page.getByRole('region', { name: 'Mensajes de docentes' }).getByText(teacherName).first()).toBeVisible();

  // FR .3: back on Inicio after another tab, Ana is still the one shown.
  await page.getByTestId('account-link').click();
  await expect(page.getByTestId('account')).toBeVisible();
  await navigateInApp(page, '/home');
  await expect(
    page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('a guardian sees only their own children: another family’s child is refused @BR-MOB-003.1', async ({ request }) => {
  const signIn = async (email: string) => {
    const res = await request.post(`${API}/auth/sign-in/email`, {
      headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
      data: { email, password: E2E_PASSWORD },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
  };
  const marta = await signIn(data.multiSchoolGuardian.email);
  const orgs = (await (await request.get(`${API}/v1/me/organizations`, { headers: marta })).json()) as {
    schools: { children: { id: string }[] }[];
  }[];
  const nicoId = orgs[0].schools[0].children[0].id;

  const paula = await signIn(personas.parent.email);
  expect((await request.get(`${API}/v1/home/parent/child/${nicoId}`, { headers: paula })).status()).toBe(403);
  const mine = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { studentId: string }[];
  };
  expect(mine.children.map((c) => c.studentId)).not.toContain(nicoId);
});

test('a guardian with children in two organizations sees both in Todos @FR-MOB-003.1 @BR-MOB-003.2', async ({ page }) => {
  const marta = data.multiSchoolGuardian;
  await signIn(page, marta.email);
  await expect(page).toHaveURL(/\/schools$/);
  await page.getByTestId('school-picker').getByRole('button', { name: new RegExp(marta.schools[0].school) }).click();
  await expect(page).toHaveURL(/\/home$/);
  const switcher = page.getByRole('group', { name: 'Elegir hijo' });
  for (const s of marta.schools) {
    await expect(switcher.getByRole('button', { name: new RegExp(`${s.child} ${marta.lastName}`) })).toContainText(s.school);
  }
});
