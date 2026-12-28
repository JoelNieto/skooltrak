import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * HOM-001-S01 / S13 — teacher home "Tu día" and the scoped attendance KPI.
 * docs/product/slices/HOM-001-S01-teacher-my-day.md, HOM-001-S13-teacher-tu-dia.md
 *
 * Fixtures schedule `teacher`'s course in `related` at 00:00 and 23:30 on every weekday, and the other
 * teacher's course in `homeroomOnly` at 00:00. Real data in the daytime is "between classes": the
 * early class has ended without attendance, the late one is ahead. The in-class state is reached by
 * moving the response's clock to 00:10, and "no classes" by emptying its slots. The tests run in
 * order: the real-data ones first, then the one that takes the early class's attendance.
 */

const ownCourse = data.courses.teacherOwn.name;
const ownGroup = data.classGroups.related;
const ownTitle = `${ownCourse}, ${ownGroup}`;

function tuDia(page: Page) {
  return page.getByRole('region', { name: 'Tu día' });
}

/** Serves the real `today`, changed by `patch` (the clock, the slots, the next class). */
async function patchToday(page: Page, patch: (today: { time: string; slots: unknown[]; next: unknown }) => void) {
  await page.route('**/api/v1/home/teacher/today*', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { time: string; slots: unknown[]; next: unknown };
    patch(json);
    await route.fulfill({ response, json });
  });
}

async function bearerFromPage(page: Page) {
  const token = await page.evaluate(() => localStorage.getItem('access_token'));
  return { Authorization: `Bearer ${token}` };
}

async function bearerFor(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

test.describe('Teacher home — Tu día', () => {
  test.describe.configure({ mode: 'serial' });
  test.use({ storageState: storageStatePath('teacher') });

  test('between classes names the next own class, its room and students, without a primary button @FR-HOM-001.37', async ({
    page,
  }) => {
    await page.goto('/home');
    const day = tuDia(page);

    await expect(day.getByText('Estás libre hasta las 11:30 p. m.')).toBeVisible();
    await expect(day.getByRole('heading', { level: 2, name: ownCourse, exact: true })).toBeVisible();
    await expect(day.getByText(new RegExp(`^${ownGroup}\\. Bloque \\d+, de 11:30\\sp\\.\\sm\\. a 11:59\\sp\\.\\sm\\.`))).toBeVisible();
    await expect(day.getByText(/\d+ estudiantes/).first()).toBeVisible();
    await expect(day.getByText(/Empieza en/)).toBeVisible();
    await expect(day.getByRole('link', { name: 'Ver la clase' })).toBeVisible();
    // Only the teacher's own classes; the other teacher's course never shows.
    await expect(day.getByText(data.courses.otherTeachers.name)).toHaveCount(0);
    await expect(day.getByText(data.classGroups.homeroomOnly)).toHaveCount(0);
    // The early class has no attendance, but the only primary action is for the class in progress.
    await expect(page.getByRole('button', { name: 'Tomar asistencia', exact: true })).toHaveCount(0);
    await expect(page.locator('app-teacher-home .btn-primary')).toHaveCount(0);
    // "Y luego" ends with "Terminas por hoy".
    await expect(day.getByRole('heading', { name: 'Y luego' })).toBeVisible();
    await expect(day.getByText('Terminas por hoy', { exact: true })).toBeVisible();
  });

  test('draws the day track with the own classes, "Sin tomar" and a summary line @FR-HOM-001.38', async ({ page }) => {
    await page.goto('/home');
    const day = tuDia(page);
    const track = day.locator('ui-day-track');

    await expect(track).toBeVisible();
    await expect(track.locator('[data-runner]')).toBeVisible();
    await expect(track.getByText('Sin tomar')).toBeVisible();
    // Screen-reader list: the early class's block is missed, the late one is upcoming.
    await expect(track.locator('ol li', { hasText: '12:00 a. m. a 12:30 a. m.' })).toContainText('1 clase sin asistencia');
    await expect(track.locator('ol li', { hasText: '11:30 p. m. a 11:59 p. m.' })).toContainText('por empezar');
    await expect(day.getByText('2 clases hoy. Diste 1. Te queda 1.')).toBeVisible();
    await expect(day.getByText('1 sin asistencia:')).toBeVisible();

    // A caption that does not fit is not drawn at all: hidden, and never an ellipsis ("7°…").
    const captions = await track.locator('[data-caption]').evaluateAll((nodes) =>
      nodes.map((n) => {
        const cell = n.parentElement as HTMLElement;
        return {
          hidden: getComputedStyle(n).visibility === 'hidden',
          fits: cell.scrollWidth <= cell.clientWidth,
          overflow: getComputedStyle(cell).textOverflow,
        };
      }),
    );
    expect(captions.length).toBeGreaterThan(0);
    for (const c of captions) {
      expect(c.overflow).toBe('clip');
      expect(c.hidden || c.fits).toBe(true);
    }
    await track.screenshot({ path: test.info().outputPath('day-track.png') });
  });

  test('a class without attendance can be taken from the summary line, as a link @FR-HOM-001.38', async ({ page }) => {
    await page.goto('/home');
    const day = tuDia(page);

    const link = day.getByRole('button', { name: `Tomar asistencia de ${ownGroup}` });
    await expect(link).toBeVisible();
    await expect(link).not.toHaveClass(/btn-primary/);
    await expect(page.locator('app-teacher-home .btn-primary')).toHaveCount(0);
    await link.click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('#classGroupId option:checked')).toHaveText(ownGroup);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });

  test('header has the greeting, date and period and the search entry, and no "Tomar asistencia" @FR-HOM-001.42', async ({
    page,
  }) => {
    await page.goto('/home');
    const header = page.locator('app-teacher-home header');

    await expect(header.getByRole('heading', { level: 1, name: /^(Buenos días|Buenas tardes|Buenas noches), / })).toBeVisible();
    await expect(
      header.getByText(new RegExp(`^(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo) \\d+ de \\w+, ${data.period.name}$`)),
    ).toBeVisible();
    await expect(header.getByRole('button', { name: /Tomar asistencia/ })).toHaveCount(0);
    await header.getByRole('button', { name: /Buscar o ir a…/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('with no classes today names the next class and its day @FR-HOM-001.37', async ({ page }) => {
    await patchToday(page, (today) => {
      today.slots = [];
      today.next = {
        date: '2026-12-08',
        weekday: 'TUESDAY',
        slot: {
          startTime: '07:00',
          endTime: '07:45',
          location: 'Aula 7',
          remote: false,
          remoteLink: '',
          course: { id: 'c', name: data.courses.teacherOwn.name },
          classGroup: { id: 'g', name: data.classGroups.related },
          blockLabel: 'Bloque 1',
        },
      };
    });
    await page.goto('/home');
    const day = tuDia(page);

    await expect(day.getByText('Hoy no tienes clases')).toBeVisible();
    await expect(day.getByText(`Tu próxima clase es ${ownTitle}, `)).toBeVisible();
    await expect(day.getByRole('heading', { level: 3 })).toBeVisible();
    await expect(day.locator('ui-day-track')).toHaveCount(0);
    await expect(day.getByText('Hoy no hay clases en tu horario.')).toBeVisible();
    await expect(page.locator('app-teacher-home .btn-primary')).toHaveCount(0);
  });

  test('shows an inline error with "Reintentar" @FR-HOM-001.37', async ({ page }) => {
    let failing = true;
    await page.route('**/api/v1/home/teacher/today*', async (route) => {
      if (failing) return route.fulfill({ status: 500, json: { message: 'boom' } });
      return route.continue();
    });
    await page.goto('/home');

    await expect(tuDia(page).getByText('No se pudo cargar tu horario de hoy.')).toBeVisible();
    failing = false;
    await tuDia(page).getByRole('button', { name: 'Reintentar' }).click();
    await expect(tuDia(page).getByRole('heading', { level: 2 })).toBeVisible();
  });

  test('in class, "Tomar asistencia" is the one primary button; taking it shows "Asistencia tomada" @FR-HOM-001.37 @FR-HOM-001.7', async ({
    page,
  }) => {
    await patchToday(page, (today) => {
      today.time = '00:10';
    });
    await page.goto('/home');
    const day = tuDia(page);

    await expect(day.getByText('En clase, termina en 20 minutos')).toBeVisible();
    await expect(day.getByRole('heading', { level: 2, name: ownCourse, exact: true })).toBeVisible();
    await expect(day.getByRole('link', { name: 'Abrir la clase' })).toBeVisible();
    await expect(day.getByRole('heading', { name: 'Después' })).toBeVisible();
    await expect(page.locator('app-teacher-home .btn-primary')).toHaveCount(1);
    await day.getByRole('button', { name: 'Tomar asistencia', exact: true }).click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('#classGroupId option:checked')).toHaveText(data.classGroups.related);
    for (const name of data.relatedStudents) {
      await expect(dialog.getByText(`${name} E2E`)).toBeVisible();
    }
    await dialog.getByRole('button', { name: 'Guardar' }).click();

    const total = data.relatedStudents.length;
    await expect(day.getByText(`Asistencia tomada, ${total} de ${total}`)).toBeVisible();
    await expect(day.getByRole('button', { name: 'Tomar asistencia', exact: true })).toHaveCount(0);
    await expect(page.locator('app-teacher-home .btn-primary')).toHaveCount(0);
    const kpi = page.locator('lib-stat-card', { hasText: 'Asistencia de mis grupos' });
    await expect(kpi).toContainText(/100\s?%/);
  });

  test('API is scoped: teacher record required, school must be in the org @FR-HOM-001.6', async ({ page, request }) => {
    await page.goto('/home');
    const teacher = await bearerFromPage(page);
    const schools = (await (await request.get('/api/v1/schools', { headers: teacher })).json()) as { id: string }[];
    const schoolId = schools[0]?.id;
    expect(schoolId).toBeTruthy();

    const ok = await request.get(`/api/v1/home/teacher/today?schoolId=${schoolId}`, { headers: teacher });
    expect(ok.status()).toBe(200);
    const body = (await ok.json()) as { day: { blocks: unknown[] }; slots: { blockLabel: string | null; studentCount: number }[] };
    expect(body.day.blocks.length).toBeGreaterThan(0);
    expect(body.slots.every((s) => 'blockLabel' in s && typeof s.studentCount === 'number')).toBe(true);

    const otherOrg = await request.get('/api/v1/home/teacher/today?schoolId=school-of-another-org', {
      headers: teacher,
    });
    expect(otherOrg.status()).toBe(403);

    // The org admin passes the permission check but has no Teacher record.
    const admin = await bearerFor(request, personas.admin.email);
    const asAdmin = await request.get(`/api/v1/home/teacher/today?schoolId=${schoolId}`, { headers: admin });
    expect(asAdmin.status()).toBe(403);
  });
});
