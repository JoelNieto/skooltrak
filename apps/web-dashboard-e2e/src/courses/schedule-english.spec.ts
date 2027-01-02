import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { token } from '../support/english-teacher';
import { data } from '../support/fixtures';

/**
 * LOC-001-S16 part 4 — a group's weekly schedule, edited and read in English.
 * docs/product/slices/LOC-001-S16-courses-files-groups.md
 *
 * `data.englishSchedule`: the editing test leaves the schedule as it was seeded.
 */
const fx = data.englishSchedule;

/** Words of the schedule in Spanish. What the school wrote here has none of them. */
const SPANISH =
  /\b(horario|semana|clases?|agregar|editar|eliminar|duplicar|ver|modo|revisi[oó]n|horas|curso|d[ií]as?|inicio|fin|duraci[oó]n|modalidad|presencial|remoto|recreo|almuerzo|s[aá]bado|domingo|lunes|martes|mi[eé]rcoles|jueves|viernes|hoy|ahora|cancelar|guardar|deshacer|choques?|docente|imprimir|sin)\b/i;

async function expectEnglishIn(page: Page, selector: string): Promise<void> {
  const text = await page
    .locator(selector)
    .first()
    .evaluate((element: HTMLElement) => {
      const labelled = [element, ...element.querySelectorAll('[aria-label],[placeholder],[title]')];
      return [
        element.innerText,
        ...labelled.flatMap((el) => ['aria-label', 'placeholder', 'title'].map((name) => el.getAttribute(name) ?? '')),
      ].join('\n');
    });
  expect(
    text.split('\n').filter((line) => SPANISH.test(line)),
    `Spanish in ${selector}`,
  ).toEqual([]);
}

async function openGroup(page: Page, request: APIRequestContext, email: string): Promise<string> {
  const accessToken = await token(request, email);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
  await page.goto('/groups');
  await page.getByRole('link', { name: fx.group }).click();
  await expect(page.getByRole('heading', { name: 'Weekly schedule', exact: true })).toBeVisible();
  return accessToken;
}

test.describe('A group’s schedule in English (LOC-001-S16)', () => {
  test.describe.configure({ mode: 'serial' });
  test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } });

  // A failed run removes what it added too, so a retry starts from the seeded schedule.
  let groupId = '';
  test.afterAll(async ({ request }) => {
    if (!groupId) return;
    const headers = { authorization: `Bearer ${await token(request, fx.admin.email)}` };
    const response = await request.get(`/api/v1/groups-schedules/by-class-group/${groupId}`, { headers });
    const slots = (await response.json()) as { id: string; weekday: string; startTime: string }[];
    for (const slot of slots) {
      if (fx.seeded.some((s) => s.weekday === slot.weekday && s.startTime === slot.startTime)) continue;
      await request.delete(`/api/v1/groups-schedules/${slot.id}`, { headers });
    }
  });

  test('is read without editing @FR-LOC-001.7', async ({ page, request }) => {
    await openGroup(page, request, fx.teacher.email);
    const schedule = page.locator('app-group-schedule');
    const week = schedule.getByRole('region', { name: 'Weekly schedule' });

    await expect(schedule.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    await week.getByRole('button', { name: `${fx.courses.first.name}, Monday 7:00 AM to 7:45 AM` }).click();
    const selected = schedule.getByRole('region', { name: 'Selected class' });
    await expect(selected.getByText('Monday, 7:00 AM – 7:45 AM (45 min)')).toBeVisible();
    await expect(selected.getByRole('link', { name: 'Go to course' })).toBeVisible();
    await expect(schedule.getByRole('region', { name: 'Hours per week' })).toContainText('1 h 30 min total');
    await expectEnglishIn(page, 'app-group-schedule');
  });

  test('adds, refuses a clash, edits and deletes a class @FR-LOC-001.7 @FR-LOC-001.9', async ({ page, request }) => {
    const accessToken = await openGroup(page, request, fx.admin.email);
    const schedule = page.locator('app-group-schedule');
    const week = schedule.getByRole('region', { name: 'Weekly schedule' });
    const panel = page.locator('app-group-schedule-form dialog');
    const first = fx.courses.first.name;
    groupId = new URL(page.url()).pathname.split('/').pop() as string;
    const block = (day: string, from: string, to: string) =>
      week.getByRole('button', { name: `${first}, ${day} ${from} to ${to}` });

    await schedule.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(schedule.getByText('Editing.')).toBeVisible();
    await expectEnglishIn(page, 'app-group-schedule');

    const openAdd = async (day: string, start: string, end: string) => {
      await schedule.getByRole('button', { name: 'Add class', exact: true }).click();
      const course = panel.getByLabel('Course');
      const value = await course.locator('option', { hasText: first }).getAttribute('value');
      await course.selectOption(value);
      await panel.getByRole('button', { name: day, exact: true }).click();
      await panel.getByLabel('Start').fill(start);
      await panel.getByLabel('End').fill(end);
    };

    // A clash the panel sees as it is typed.
    await openAdd('Monday', '07:15', '07:30');
    await expect(panel.getByRole('alert')).toContainText(
      `${fx.group} already has ${first} on Monday from 7:00 AM to 7:45 AM.`,
    );
    await expect(panel.getByRole('button', { name: 'Add to schedule' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Cancel' }).click();

    // A clash only the API knows of: someone else adds a class while the panel is open.
    await openAdd('Thursday', '10:00', '10:45');
    await expect(panel.getByRole('status')).toContainText('No clashes.');
    await expectEnglishIn(page, 'app-group-schedule-form');
    const headers = { authorization: `Bearer ${accessToken}`, 'accept-language': 'en' };
    const existing = await request.get(`/api/v1/groups-schedules/by-class-group/${groupId}`, { headers });
    const [slot] = (await existing.json()) as { courseId: string; course: { name: string } }[];
    expect(slot.course.name).toBe(first);
    const other = await request.post('/api/v1/groups-schedules', {
      headers,
      data: {
        classGroupId: groupId,
        courseId: slot.courseId,
        weekday: 'THURSDAY',
        startTime: '10:00',
        endTime: '10:45',
        location: fx.room,
        remote: false,
        remoteLink: '',
      },
    });
    expect(other.ok()).toBeTruthy();
    const { id: otherId } = (await other.json()) as { id: string };
    await panel.getByRole('button', { name: 'Add to schedule' }).click();
    await expect(
      page.getByText(`Thursday: ${fx.group} already has ${first} on Thursday from 10:00 AM to 10:45 AM`),
    ).toBeVisible();
    await panel.getByRole('button', { name: 'Cancel' }).click();
    expect((await request.delete(`/api/v1/groups-schedules/${otherId}`, { headers })).ok()).toBeTruthy();

    // Add, edit and delete.
    await openAdd('Tuesday', '10:00', '10:45');
    await panel.getByRole('button', { name: 'Add to schedule' }).click();
    await expect(schedule.getByText('Class added to the schedule')).toBeVisible();

    await block('Tuesday', '10:00 AM', '10:45 AM').click();
    await schedule.getByRole('region', { name: 'Selected class' }).getByRole('button', { name: 'Edit' }).click();
    await expect(panel.getByRole('heading', { name: 'Edit class' })).toBeVisible();
    await panel.getByLabel('Start').fill('11:00');
    await panel.getByLabel('End').fill('11:45');
    await panel.getByRole('button', { name: 'Save changes' }).click();
    await expect(schedule.getByText('Changes saved')).toBeVisible();
    await expect(block('Tuesday', '11:00 AM', '11:45 AM')).toBeVisible();

    await schedule.getByRole('region', { name: 'Selected class' }).getByRole('button', { name: 'Delete' }).click();
    const confirmation = page.getByRole('dialog').filter({ hasText: 'Delete this class from the schedule?' });
    await expect(confirmation).toContainText('Only this block of the week is removed.');
    await confirmation.getByRole('button', { name: 'Delete' }).click();
    await expect(schedule.getByText(`${first} deleted from the schedule`)).toBeVisible();
    await expect(block('Tuesday', '11:00 AM', '11:45 AM')).toHaveCount(0);

    // The schedule is as it was seeded.
    const left = await request.get(`/api/v1/groups-schedules/by-class-group/${groupId}`, { headers });
    const times = ((await left.json()) as { weekday: string; startTime: string }[]).map(
      (s) => `${s.weekday} ${s.startTime}`,
    );
    expect(times).toEqual(fx.seeded.map((s) => `${s.weekday} ${s.startTime}`));
  });
});
