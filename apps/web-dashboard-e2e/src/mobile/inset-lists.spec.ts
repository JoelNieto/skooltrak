import { expect, Locator, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * DSG-001-S06: lists are inset grouped lists (16 pt from each edge, rounded, on the page), and a
 * row says its status once. Read-only. Mensajes and Notificaciones have nothing in the seed (their
 * `after` specs write to Paula), so their answers are stubbed here.
 * docs/product/slices/DSG-001-S06-inset-lists.md
 */
test.use({ viewport: { width: 375, height: 800 } });

const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const GUTTER = 16;
const WIDTH = 375;

/** The group starts and ends 16 pt from the screen's edges and has rounded corners. */
async function expectInset(list: Locator): Promise<void> {
  await expect(list).toBeVisible();
  const box = await list.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs((box?.x ?? 0) - GUTTER)).toBeLessThanOrEqual(1);
  expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) - (WIDTH - GUTTER))).toBeLessThanOrEqual(1);
  const radius = await list.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
  expect(radius).toBeGreaterThan(0);
}

async function open(page: Page, path: string, ready: () => Promise<void>): Promise<void> {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await navigateInApp(page, path);
  await ready();
}

test('Cursos’ Materias is an inset group @FR-DSG-001.10', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await expectInset(page.getByRole('region', { name: 'Materias' }).getByRole('list'));
});

test('a Cursos row shows one chip, and the pending count is in the teacher’s line @FR-DSG-001.10', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();

  const row = page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: course });
  await expect(row.locator('.badge')).toHaveCount(1);
  await expect(row.locator('.badge')).toHaveText('1 vencida');
  await expect(row.getByText('1 pendiente')).toHaveText(`${teacherName} · 1 pendiente`);
});

test('Tareas is an inset group @FR-DSG-001.10', async ({ page }) => {
  await open(page, '/tareas', async () => {
    await expect(page.getByTestId('tareas')).toBeVisible();
  });
  await expectInset(page.getByTestId('tareas').locator('ul.inset-list').first());
});

test('Horario is an inset group @FR-DSG-001.10', async ({ page }) => {
  await open(page, '/schedule', async () => {
    await expect(page.getByTestId('schedule')).toBeVisible();
  });
  await expectInset(page.getByRole('list', { name: 'Clases' }));
});

test('Mensajes is an inset group @FR-DSG-001.10', async ({ page }) => {
  const json = (body: unknown) => ({ contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/v1/communication/channels', (route) => route.fulfill(json([])));
  await page.route('**/api/v1/communication/direct', (route) =>
    route.fulfill(
      json([
        {
          id: 'inset-1',
          kind: 'TEACHER',
          organizationId: 'org',
          counterpart: { id: 't', name: teacherName },
          subject: null,
          inboxStatus: null,
          category: null,
          school: null,
          student: null,
          lastMessageAt: new Date().toISOString(),
          lastMessagePreview: 'Hola',
          lastFromCounterpart: true,
          unread: 0,
        },
      ]),
    ),
  );
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  await expectInset(page.getByRole('list', { name: 'Conversaciones' }));
});

test('Notificaciones is an inset group @FR-DSG-001.10', async ({ page }) => {
  await page.route(
    (url) => url.pathname === '/api/v1/notifications',
    (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          unread: 1,
          notifications: [
            {
              id: 'inset-n1',
              type: 'GRADE_PUBLISHED',
              title: 'Nueva calificación',
              message: 'Se publicó una nota.',
              read: false,
              relatedId: null,
              createdAt: new Date().toISOString(),
              school: null,
              student: null,
              link: null,
            },
          ],
        }),
      }),
  );
  await open(page, '/notifications', async () => {
    await expect(page.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeVisible();
  });
  await expectInset(page.locator('ul.inset-list').first());
});

test('Más is an inset group @FR-DSG-001.10', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('account-link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Más' })).toBeVisible();
  await expectInset(page.getByRole('navigation', { name: 'Pantallas' }));
  await expectInset(page.getByTestId('account').locator('dl.inset-list'));
});

test('Inicio’s work agenda reads the kind as text, with no chip @FR-DSG-001.10', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);

  const work = page.getByRole('region', { name: 'Tareas' });
  const exam = work.getByRole('group', { name: 'Mañana' }).getByRole('listitem').filter({ hasText: data.studentWork.inClass.title }).first();
  await expect(exam).toBeVisible();
  await expect(exam.locator('.row-sub')).toHaveText(/^Examen · vence /);
  await expect(exam.locator('.badge')).toHaveCount(0);
});
