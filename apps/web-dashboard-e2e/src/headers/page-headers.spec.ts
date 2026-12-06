import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * DSG-001-S08 — one title, one action: a page header has one primary button, the rest sit under
 * "Más acciones", and the title is not repeated in the breadcrumb.
 * docs/product/slices/DSG-001-S08-page-headers.md
 *
 * The seeded teacher and admin have COMMUNICATION_VIEW, so they get the Canales tab instead of "Canal":
 * their course header has one primary and no menu. The menu is checked on the student page ("Boletín").
 */
async function courseId(request: APIRequestContext) {
  const login = await request.post('/api/v1/auth/login', {
    data: { email: personas.teacher.email, password: E2E_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  const list = (await (
    await request.get('/api/v1/courses', { headers, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  return list.data.find((c) => c.name === data.courses.teacherOwn.name)?.id as string;
}

test.describe('Page headers @FR-DSG-001.12', () => {
  test.describe('as teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('the course header has one primary, "Nueva asignación" @FR-DSG-001.12', async ({ page, request }) => {
      await page.goto(`/courses/${await courseId(request)}`);
      const header = page.getByTestId('course-header');
      await expect(header.getByRole('button', { name: 'Nueva asignación' })).toBeVisible();
      await expect(header.locator('.ui-btn-primary')).toHaveCount(1);
    });
  });

  test.describe('as admin', () => {
    test.use({ storageState: storageStatePath('admin') });

    test('the course header has one primary and no menu when nothing is secondary @FR-DSG-001.12', async ({
      page,
      request,
    }) => {
      await page.goto(`/courses/${await courseId(request)}`);
      const header = page.getByTestId('course-header');
      await expect(header.locator('.ui-btn-primary')).toHaveCount(1);
      await expect(header.getByRole('button', { name: 'Nueva asignación' })).toBeVisible();
      await expect(header.getByRole('button', { name: 'Más acciones' })).toHaveCount(0);
    });

    test('"Más acciones" works from the keyboard @FR-DSG-001.12', async ({ page, request }) => {
      // A student page has "Boletín" in the menu and "Editar" as the one primary.
      const login = await request.post('/api/v1/auth/login', {
        data: { email: personas.admin.email, password: E2E_PASSWORD },
      });
      const headers = { Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
      const students = (await (await request.get('/api/v1/students', { headers, params: { pageSize: 1 } })).json()) as {
        data: { id: string }[];
      };
      await page.goto(`/students/${students.data[0].id}`);
      const header = page.getByTestId('student-header');
      await expect(header.locator('.ui-btn-primary')).toHaveCount(1);
      const trigger = header.getByRole('button', { name: 'Más acciones' });
      await trigger.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu')).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Boletín' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });

    test('Archivos does not repeat its title in the breadcrumb @FR-DSG-001.12', async ({ page }) => {
      await page.goto('/files');
      await expect(page.getByRole('heading', { level: 1, name: 'Archivos' })).toHaveCount(1);
      const crumbs = page.getByRole('navigation', { name: 'Ruta de navegación' }).getByRole('listitem');
      await expect(crumbs.first()).toBeVisible();
      await expect(crumbs.last()).not.toHaveText('Archivos');
    });
  });

  test.describe('as student', () => {
    test.use({ storageState: storageStatePath('student') });

    test('the course header has one primary, "Preguntar en el curso" @FR-DSG-001.12', async ({ page, request }) => {
      const id = await courseId(request);
      // The course conversation is created by the `after` specs, so stub the channel list here.
      await page.route('**/api/v1/communication/channels', (route) =>
        route.fulfill({
          json: [
            {
              id: 'talk',
              scope: 'COURSE',
              targetName: data.courses.teacherOwn.name,
              schoolId: null,
              studyPlanId: null,
              classGroupId: null,
              courseId: id,
              name: 'talk',
              description: '',
              audienceStudents: true,
              audienceParents: false,
              studentsCanReply: true,
              parentsCanReply: false,
              replyVisibility: 'PUBLIC',
              archived: false,
              role: 'MEMBER',
              unread: 0,
              lastPostAt: '2026-11-01T10:00:00.000Z',
              lastPostPreview: 'Hola',
              children: [],
            },
          ],
        }),
      );
      await page.goto(`/courses/${id}`);
      const header = page.getByTestId('course-header');
      await expect(header.locator('.ui-btn-primary')).toHaveCount(1);
      await expect(header.getByRole('button', { name: 'Preguntar en el curso' })).toBeVisible();
    });
  });
});
