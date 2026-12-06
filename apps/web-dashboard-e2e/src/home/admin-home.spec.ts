import { expect, test } from '@playwright/test';
import { data, personas, storageStatePath } from '../support/fixtures';

/**
 * HOM-001-S08/S11 — school admin home: "Para hoy", "La escuela en números", behind
 * VIEW_SCHOOL_DASHBOARD (BR-HOM-001.10, .14, .15, .16, .18–.20).
 * docs/product/slices/HOM-001-S11-admin-para-hoy.md
 *
 * Fixtures: see `data.admin`, `data.period` (closes in 10 days) and the 8° plan without a metric.
 * Attendance today and this month's collection depend on run order and date, so only their rows
 * are checked, not their values. The calm state (.32) and the setup row (.33) need a school with
 * nothing pending or a half-built one, which the shared fixtures are not: both are covered by
 * `apps/web-dashboard/src/app/home.spec.ts` and `admin-home.service.spec.ts`.
 */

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
    await expect(missed).toContainText(/Desde \d{1,2}:\d{2}/);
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

    await expect(figure('Estudiantes activos')).toContainText(String(data.relatedStudents.length));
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

  test('admin endpoints need VIEW_SCHOOL_DASHBOARD and a school of the org @FR-HOM-001.31', async ({ page, request, browser }) => {
    await page.goto('/home');
    const token = await page.evaluate(() => localStorage.getItem('access_token'));
    const headers = { Authorization: `Bearer ${token}` };
    const schools = (await (await request.get('/api/v1/schools', { headers })).json()) as { id: string }[];
    expect((await request.get(`/api/v1/home/admin/kpis?schoolId=${schools[0].id}`, { headers })).status()).toBe(200);
    expect((await request.get('/api/v1/home/admin/attention?schoolId=school-of-another-org', { headers })).status()).toBe(403);

    const ctx = await browser.newContext({ storageState: storageStatePath('teacher') });
    const p = await ctx.newPage();
    await p.goto('/login');
    const teacher = await p.evaluate(() => localStorage.getItem('access_token'));
    await ctx.close();
    const asTeacher = await request.get(`/api/v1/home/admin/attention?schoolId=${schools[0].id}`, {
      headers: { Authorization: `Bearer ${teacher}` },
    });
    expect(asTeacher.status()).toBe(403);
  });
});
