import { expect, test } from '@playwright/test';
import { data, personas, storageStatePath } from '../support/fixtures';

/**
 * HOM-001-S08/S11/S12 — school admin home: "Para hoy", "La escuela en números", "La jornada de hoy", behind
 * VIEW_SCHOOL_DASHBOARD (BR-HOM-001.10, .14, .15, .16, .18–.21).
 * docs/product/slices/HOM-001-S11-admin-para-hoy.md
 *
 * Fixtures: see `data.admin`, `data.period` (closes in 10 days) and the 8° plan without a metric.
 * Attendance today and this month's collection depend on run order and date, so only their rows
 * are checked, not their values. The calm state (.32) and the setup row (.33) need a school with
 * nothing pending or a half-built one, which the shared fixtures are not: both are covered by
 * `apps/web-dashboard/src/app/home.spec.ts` and `admin-home.service.spec.ts`.
 */

type Page = import('@playwright/test').Page;

/** A crafted "today" answer, so the clock-dependent states do not depend on when the suite runs. */
const dayAt = (now: string, blocks: unknown[] = DAY_BLOCKS, totals = { slots: 12, taken: 9, absent: 12, late: 5 }) => ({
  date: '2026-12-07',
  now,
  blocks,
  totals,
});
const block = (label: string, start: string, end: string, over: Record<string, unknown> = {}) => ({
  start,
  end,
  kind: 'class',
  label,
  slots: 4,
  started: true,
  inProgress: false,
  missed: 0,
  ...over,
});
const DAY_BLOCKS = [
  block('Bloque 1', '08:00', '08:45'),
  block('Bloque 2', '08:45', '09:30', { missed: 2 }),
  block('Recreo', '09:30', '09:50', { kind: 'break', slots: 0 }),
  block('Bloque 3', '09:50', '10:51', { inProgress: true }),
  block('Bloque 4', '11:00', '11:45', { started: false }),
];

const jornada = (page: Page) => page.getByRole('region', { name: 'La jornada de hoy' });

function today(page: import('@playwright/test').Page) {
  return page.getByRole('region', { name: 'Para hoy' });
}

function row(page: import('@playwright/test').Page, title: string | RegExp) {
  return today(page).getByRole('listitem').filter({ hasText: title });
}

test.describe('Admin home', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('Para hoy ranks what needs the admin, each with its action @FR-HOM-001.31', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`, ${personas.admin.firstName}$`) })).toBeVisible();

    // BR-HOM-001.18 order, whatever the counts.
    const titles = await today(page).locator('li p:first-child').allTextContents();
    const order = [/^El .+ cierra en \d+ días$/, /clases? sin asistencia$/, /cargos? vencidos?$/, /solicitud(es)? de ingreso$/];
    const at = order.map((re) => titles.findIndex((t) => re.test(t.trim())));
    expect(at.every((i) => i >= 0), `rows: ${titles.join(' | ')}`).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));

    // Period close first, with its meter.
    await expect(row(page, `El ${data.period.name} cierra en`).first()).toContainText(/\d+ de \d+ cursos tienen sus notas completas/);
    await expect(row(page, `El ${data.period.name} cierra en`).getByRole('progressbar')).toBeVisible();
    await expect(row(page, `El ${data.period.name} cierra en`).getByRole('link')).toHaveAttribute('href', '/admin/courses');
    await expect(row(page, `El ${data.period.name} cierra en`)).toContainText(/Cierra \d+ \w+/);

    const missed = row(page, /clases? sin asistencia/);
    await expect(missed).toContainText(/Desde \d{1,2}:\d{2}\s[ap]\.\sm\./);
    await expect(missed.getByRole('link', { name: 'Revisar' })).toHaveAttribute('href', '/admin/attendance-reporting');

    const charges = row(page, /cargos? vencidos?/);
    await expect(charges).toContainText('1 familia');
    await expect(charges).toContainText(String(data.admin.overdueCharge.amount));
    await expect(charges).toContainText('Vencidos');
    await expect(charges.getByRole('link', { name: 'Ver cuentas' })).toHaveAttribute('href', /^\/financial-module\/accounts\?overdue=true/);

    const joins = row(page, /solicitud(es)? de ingreso/);
    await expect(joins).toContainText('1 docente');
    await expect(joins).toContainText(/Hoy|Hace \d+ días?/);
    await expect(joins.getByRole('link', { name: 'Revisar' })).toHaveAttribute('href', '/admin/join-requests');

    // What can wait sits under its own heading, apart from the ranked rows.
    await expect(today(page).getByText('Cuando tengas un momento')).toBeVisible();
    await expect(today(page).getByText(/1 importación con errores/)).toBeVisible();
    await expect(today(page).getByRole('link', { name: 'Ver errores' })).toHaveAttribute('href', '/admin/imports');
    await expect(today(page).getByText(/1 plan de estudios sin escala de notas/)).toBeVisible();
    await expect(today(page).getByText('Todo al día')).toHaveCount(0);
  });

  test('shows the numbers with their comparison, and no welcome banner @FR-HOM-001.34 @FR-HOM-001.33', async ({ page }) => {
    await page.goto('/home');
    const numbers = page.getByRole('region', { name: 'La escuela en números' });
    const figure = (label: string | RegExp) => numbers.locator('dl > div').filter({ hasText: label });

    // The related students plus the ACA-003-S01 `outsider`, who sits in the 8° group.
    await expect(figure('Estudiantes activos')).toContainText(String(data.relatedStudents.length + 1));
    await expect(figure('Asistencia de hoy')).toBeVisible();
    await expect(figure(/^Cobranza de /)).toBeVisible();
    // Published scores 4.0, 2.0, 4.5 on a 3.0 pass mark: one below the pass mark in some course.
    await expect(figure('Aprueban todas las materias')).toContainText('1 estudiante bajo la nota mínima en alguna');

    // The school is fully set up, so no setup row and no welcome banner.
    await expect(today(page).getByText(/Termina de configurar/)).toHaveCount(0);
    await expect(page.locator('app-welcome-banner')).toHaveCount(0);
  });

  test('the figures fail alone: Reintentar, and Para hoy still renders @FR-HOM-001.34', async ({ page }) => {
    let failing = true;
    await page.route('**/api/v1/home/admin/kpis*', (route) =>
      failing ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
    );
    await page.goto('/home');

    const numbers = page.getByRole('region', { name: 'La escuela en números' });
    await expect(numbers.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(row(page, /cargos? vencidos?/)).toBeVisible();

    failing = false;
    await numbers.getByRole('button', { name: 'Reintentar' }).click();
    await expect(numbers.getByText('Estudiantes activos')).toBeVisible();
  });

  test('header has the greeting, date, period and a search entry that opens the palette; old cards are gone @FR-HOM-001.36', async ({ page }) => {
    await page.goto('/home');

    await expect(page.getByText(new RegExp(`^(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo) \\d+ de \\w+, ${data.period.name}$`))).toBeVisible();
    await page.getByRole('button', { name: /Buscar o ir a…/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(page.getByRole('button', { name: 'Nuevo canal' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Nuevo canal' })).toHaveCount(0);
    for (const gone of ['Acciones rápidas', 'Últimos estudiantes', 'Docentes recientes', 'Requiere tu atención']) {
      await expect(page.getByRole('heading', { name: gone })).toHaveCount(0);
    }
    await expect(page.getByRole('heading', { name: 'Lo último en canales' })).toBeVisible();
  });

  test('La jornada de hoy draws the school day with attendance totals @FR-HOM-001.35', async ({ page }) => {
    await page.goto('/home');
    const section = jornada(page);

    // Fixture slots on every weekday: 00:00–00:30 and 23:30–23:59, so two blocks in time order.
    await expect(section.locator('ui-day-track')).toBeVisible();
    const blocks = section.getByRole('list', { name: 'Bloques de la jornada' }).getByRole('listitem');
    await expect(blocks).toHaveCount(2);
    await expect(blocks.nth(0)).toHaveText(/^Bloque 1, 12:00\sa\.\sm\. a 12:30\sa\.\sm\., /);
    await expect(blocks.nth(1)).toHaveText(/^Bloque 2, 11:30\sp\.\sm\. a 11:59\sp\.\sm\., /);
    await expect(section.getByText(/^\d+ de \d+ clases con asistencia$/)).toBeVisible();
    await expect(section.getByText(/ausentes?$/)).toBeVisible();
    await expect(section.getByText(/tardanzas?$/)).toBeVisible();
    // Same rule as the "Para hoy" row: the 00:00 class has started without attendance.
    await expect(section.getByText(/ya empezó sin tomar asistencia\.|ya empezaron sin tomar asistencia\.|tomaron asistencia\./)).toBeVisible();
  });

  test('a block in progress, "N sin tomar" and the clock moving on @FR-HOM-001.35', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-07T15:50:00Z') });
    await page.route('**/api/v1/home/admin/today*', (route) => route.fulfill({ json: dayAt('10:50') }));
    await page.goto('/home');
    const section = jornada(page);

    await expect(section.getByText('2 sin tomar')).toBeVisible();
    await expect(section.getByText('2 clases ya empezaron sin tomar asistencia.')).toBeVisible();
    await expect(section.getByText('9 de 12 clases con asistencia')).toBeVisible();
    await expect(section.getByText('12 ausentes')).toBeVisible();
    await expect(section.getByText('5 tardanzas')).toBeVisible();
    await expect(section.getByText('Bloque 3 en curso, termina 10:51 a. m.')).toBeVisible();
    await expect(section.locator('[data-runner]')).toBeVisible();
    await expect(section.getByRole('listitem').filter({ hasText: /^Bloque 2, 8:45\sa\.\sm\. a 9:30\sa\.\sm\./ })).toHaveText(/2 clases sin asistencia/);

    // A minute later block 3 has ended: no block in progress.
    await page.clock.fastForward(61_000);
    await expect(section.getByText(/en curso/)).toHaveCount(0);
  });

  test('says "Hoy no hay clases" on a day without blocks @FR-HOM-001.35', async ({ page }) => {
    await page.route('**/api/v1/home/admin/today*', (route) =>
      route.fulfill({ json: dayAt('10:50', [], { slots: 0, taken: 0, absent: 0, late: 0 }) }),
    );
    await page.goto('/home');

    await expect(jornada(page).getByText('Hoy no hay clases')).toBeVisible();
    await expect(jornada(page).locator('ui-day-track')).toHaveCount(0);
  });

  test('the day fails alone: Reintentar, and Para hoy still renders @FR-HOM-001.35', async ({ page }) => {
    let failing = true;
    await page.route('**/api/v1/home/admin/today*', (route) =>
      failing ? route.fulfill({ status: 500, body: '{}' }) : route.fulfill({ json: dayAt('10:50') }),
    );
    await page.goto('/home');

    await expect(jornada(page).getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(row(page, /cargos? vencidos?/)).toBeVisible();

    failing = false;
    await jornada(page).getByRole('button', { name: 'Reintentar' }).click();
    await expect(jornada(page).getByText('Bloque 3 en curso, termina 10:51 a. m.')).toBeVisible();
  });

  test('admin endpoints need VIEW_SCHOOL_DASHBOARD and a school of the org @FR-HOM-001.31', async ({ page, request, browser }) => {
    await page.goto('/home');
    const token = await page.evaluate(() => localStorage.getItem('access_token'));
    const headers = { Authorization: `Bearer ${token}` };
    const schools = (await (await request.get('/api/v1/schools', { headers })).json()) as { id: string }[];
    expect((await request.get(`/api/v1/home/admin/kpis?schoolId=${schools[0].id}`, { headers })).status()).toBe(200);
    expect((await request.get('/api/v1/home/admin/attention?schoolId=school-of-another-org', { headers })).status()).toBe(403);
    expect((await request.get(`/api/v1/home/admin/today?schoolId=${schools[0].id}`, { headers })).status()).toBe(200);
    expect((await request.get('/api/v1/home/admin/today?schoolId=school-of-another-org', { headers })).status()).toBe(403);

    const ctx = await browser.newContext({ storageState: storageStatePath('teacher') });
    const p = await ctx.newPage();
    await p.goto('/login');
    const teacher = await p.evaluate(() => localStorage.getItem('access_token'));
    await ctx.close();
    const asTeacher = await request.get(`/api/v1/home/admin/attention?schoolId=${schools[0].id}`, {
      headers: { Authorization: `Bearer ${teacher}` },
    });
    expect(asTeacher.status()).toBe(403);
    const asTeacherToday = await request.get(`/api/v1/home/admin/today?schoolId=${schools[0].id}`, {
      headers: { Authorization: `Bearer ${teacher}` },
    });
    expect(asTeacherToday.status()).toBe(403);
  });
});
