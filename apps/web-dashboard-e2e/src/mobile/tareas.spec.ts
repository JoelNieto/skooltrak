import { expect, Page, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * MOB-003-S09: Tareas, week by week. Paula's Ana has, in the teacher's course, an essay overdue by
 * 2 days, the project due now (handed in), an in-class exam tomorrow and a homework due in 3 days.
 * The seed is relative to today, so which week each lands in depends on the weekday: the overdue
 * essay is always on the current week, either under *Vencidas* or on its day. Read-only.
 * docs/product/slices/MOB-003-S09-calendario-tareas.md
 */
const API = `http://localhost:${E2E_API_PORT}/api`;
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;
const essay = data.studentWork.overdue.title;

async function openTareas(page: Page) {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await page.getByTestId('tareas-link').click();
  await expect(page.getByTestId('tareas')).toBeVisible();
}

test('Tareas opens on the child and the current week, filters, moves by week and opens an assignment @FR-MOB-003.16', async ({
  page,
}) => {
  await openTareas(page);
  await expect(page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('list', { name: 'Días de la semana' }).locator('li.today')).toHaveCount(1);

  const row = (title: string) => page.getByTestId('tareas').getByRole('link').filter({ hasText: title });
  await expect(row(essay)).toContainText('Vencida');
  await expect(row(essay)).toContainText(course);

  const filters = page.getByRole('group', { name: 'Filtrar tareas' });
  await expect(filters.getByRole('button', { name: /^Vencidas [1-9]/ })).toBeVisible();
  await filters.getByRole('button', { name: /Pendientes/ }).click();
  await expect(row(essay)).toHaveCount(0);
  await filters.getByRole('button', { name: /Todas/ }).click();

  // Next week, and back with "Esta semana".
  const range = page.getByTestId('week-range');
  const thisWeek = (await range.textContent()) ?? '';
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  await expect(range).not.toHaveText(thisWeek);
  await expect(page.getByRole('heading', { name: 'Vencidas' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Esta semana' }).click();
  await expect(range).toHaveText(thisWeek);

  await row(essay).click();
  await expect(page.getByTestId('assignment').getByRole('heading', { level: 1 })).toHaveText(essay);
});

test('the filter chips stay on one line and fit the 375 pt screen @FR-MOB-003.16', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openTareas(page);
  const chips = page.getByRole('group', { name: 'Filtrar tareas' }).getByRole('button');
  await expect(chips).toHaveCount(3);
  for (const chip of await chips.all()) {
    const box = await chip.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height ?? 99).toBeLessThanOrEqual(44);
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375);
  }
});

test('a course’s Calendario and Inicio’s overdue alert open Tareas on that child @FR-MOB-003.16', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  const alerts = page.getByRole('region', { name: 'Requiere tu atención · Todos' });
  await alerts.getByRole('button', { name: `${ana}: Tarea vencida` }).click();
  await expect(page).toHaveURL(/\/tareas\?child=/);
  await expect(page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByTestId('courses-tab').click();
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: course }).click();
  await page.getByTestId('course-calendar').click();
  await expect(page.getByTestId('tareas')).toBeVisible();
  await expect(page.getByTestId('tareas').getByRole('link').filter({ hasText: essay })).toBeVisible();
});

test('a week outside the school year, a malformed week and another family’s child are refused @BR-MOB-003.12', async ({
  request,
}) => {
  const bearer = async (email: string) => {
    const res = await request.post(`${API}/auth/sign-in/email`, {
      headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
      data: { email, password: E2E_PASSWORD },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
  };
  const paula = await bearer(personas.parent.email);
  const mine = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { studentId: string; name: string }[];
  };
  const anaId = mine.children.find((c) => c.name === ana)?.studentId;
  expect(anaId).toBeTruthy();

  const current = await request.get(`${API}/v1/home/parent/child/${anaId}/work`, { headers: paula });
  expect(current.ok()).toBeTruthy();
  const body = (await current.json()) as { week: string; firstWeek: string; lastWeek: string };
  expect(body.firstWeek <= body.week && body.week <= body.lastWeek).toBe(true);

  const outside = await request.get(`${API}/v1/home/parent/child/${anaId}/work`, { headers: paula, params: { week: '2000-01-03' } });
  expect(outside.status()).toBe(404);
  expect(await outside.text()).toContain('Semana fuera del año escolar');
  const malformed = await request.get(`${API}/v1/home/parent/child/${anaId}/work`, { headers: paula, params: { week: 'next' } });
  expect(malformed.status()).toBe(400);

  // Marta's Nico (another organization): 403.
  const marta = await bearer(data.multiSchoolGuardian.email);
  const orgs = (await (await request.get(`${API}/v1/me/organizations`, { headers: marta })).json()) as {
    schools: { children: { id: string }[] }[];
  }[];
  const nicoId = orgs[0].schools[0].children[0].id;
  expect((await request.get(`${API}/v1/home/parent/child/${nicoId}/work`, { headers: paula })).status()).toBe(403);
});
