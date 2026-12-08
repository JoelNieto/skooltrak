import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * ACA-003-S02: a key typed in a message becomes a chip for the readers who may open the assignment,
 * and stays plain text for everyone else. Writes messages and channels, so it runs last (see the
 * `after-mentions` project). Uses the seeded assignment `data.assignmentKeys.project` ("Proyecto
 * E2E", in `teacher`'s course, dated for the 7°A group of Ana and Beto, Paula's children).
 * `outsider` is in the 8° group and in none of the teacher's courses.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const KEY = data.assignmentKeys.project;
const TITLE = data.assignment.title;
const COURSE = data.courses.teacherOwn.name;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const chipName = `Asignación ${KEY}, ${TITLE}`;

type Headers = { Authorization: string };
type Mention = { key: string; assignmentId?: string; title?: string; courseName?: string };
type Channel = { id: string; posts: { id: string; body: string; mentions: Mention[] }[] };

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function channelWithPost(
  request: APIRequestContext,
  headers: Headers,
  scope: 'COURSE' | 'SCHOOL',
  target: string,
  name: string,
  body: string,
) {
  const targets = (await (await request.get(`${API}/channels/targets?scope=${scope}`, { headers })).json()) as {
    id: string;
    name: string;
  }[];
  const targetId = targets.find((t) => t.name === target)?.id;
  expect(targetId).toBeTruthy();
  const created = await request.post(`${API}/channels`, {
    headers,
    data: { scope, targetId, name, audienceStudents: true, audienceParents: false },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = (await created.json()) as { id: string };
  const post = await request.post(`${API}/channels/${id}/posts`, { headers, data: { body } });
  expect(post.ok(), await post.text()).toBeTruthy();
  return id;
}

async function postsOf(request: APIRequestContext, headers: Headers, channelId: string) {
  const res = await request.get(`${API}/channels/${channelId}`, { headers });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as Channel).posts;
}

test.describe('Parent → teacher direct message @FR-ACA-003.6 @FR-ACA-003.7', () => {
  const message = `Tengo una duda sobre ${KEY.toLowerCase()}, gracias`;

  test.describe('as the parent', () => {
    test.use({ storageState: storageStatePath('parent') });

    test('writes the key in lower case and the text is kept as written', async ({ page, request }) => {
      await page.goto('/communication/direct');
      await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
      const picker = dialog.getByTestId('parent-new-message');
      await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Beto/ }).click();
      await picker
        .getByRole('radiogroup', { name: /^Docentes/ })
        .getByRole('radio', { name: new RegExp(teacherName) })
        .click();
      await picker.getByRole('textbox', { name: 'Mensaje' }).fill(message);
      await dialog.getByRole('button', { name: 'Enviar' }).click();

      await expect(page.locator('section header').getByRole('heading', { name: teacherName })).toBeVisible();
      // Paula may open the assignment of her child's course, so she gets the chip too.
      await expect(page.getByRole('link', { name: chipName })).toBeVisible();

      // The stored body is what she typed; only the response carries the mention.
      const headers = await bearer(request, 'parent');
      const list = (await (await request.get(`${API}/direct`, { headers })).json()) as {
        id: string;
        counterpart: { name: string };
      }[];
      const conversation = list.find((c) => c.counterpart.name === teacherName);
      const detail = (await (await request.get(`${API}/direct/${conversation?.id}`, { headers })).json()) as {
        messages: { body: string; mentions: Mention[] }[];
      };
      const sent = detail.messages.find((m) => m.body === message);
      expect(sent?.mentions).toEqual([expect.objectContaining({ key: KEY, title: TITLE, courseName: COURSE })]);
    });
  });

  test.describe('as the teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test('sees the chip in place of the key and opens the assignment from it', async ({ page }) => {
      await page.goto('/communication/direct');
      await page.getByRole('link', { name: /Sobre Beto E2E/ }).click();
      const text = page.locator('lib-message-text', { hasText: 'Tengo una duda sobre' });
      await expect(text).toHaveText(`Tengo una duda sobre ${KEY} · ${TITLE}, gracias`);

      const chip = text.getByRole('link', { name: chipName });
      await expect(chip).toHaveText(`${KEY} · ${TITLE}`);
      await chip.click();
      await expect(page).toHaveURL(new RegExp(`/assignments/${KEY}$`));
      await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    });
  });
});

test.describe('Channel post with "#KEY" @FR-ACA-003.6 @FR-ACA-003.7', () => {
  const body = `Se extiende #${KEY} hasta el viernes`;
  let courseChannel = '';
  let schoolChannel = '';

  test('the teacher posts in the course channel and the admin in a school-level one', async ({ request }) => {
    const teacher = await bearer(request, 'teacher');
    courseChannel = await channelWithPost(request, teacher, 'COURSE', COURSE, 'Menciones del curso E2E', body);
    const admin = await bearer(request, 'admin');
    schoolChannel = await channelWithPost(request, admin, 'SCHOOL', data.school, 'Menciones del colegio E2E', body);

    // Stored as written, with the mention resolved for the author.
    const [post] = await postsOf(request, teacher, courseChannel);
    expect(post.body).toBe(body);
    expect(post.mentions).toEqual([expect.objectContaining({ key: KEY, title: TITLE })]);
  });

  test.describe('a student of the course', () => {
    test.use({ storageState: storageStatePath('student') });

    test('sees the chip in the course channel and opens the assignment', async ({ page }) => {
      await page.goto(`/communication/channels/${courseChannel}`);
      const text = page.locator('lib-message-text', { hasText: 'Se extiende' });
      await expect(text).toHaveText(`Se extiende ${KEY} · ${TITLE} hasta el viernes`);
      await text.getByRole('link', { name: chipName }).click();
      await expect(page).toHaveURL(new RegExp(`/assignments/${KEY}$`));
      await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    });

    test('sees the chip in the school-level channel too', async ({ page }) => {
      await page.goto(`/communication/channels/${schoolChannel}`);
      await expect(page.getByRole('link', { name: chipName })).toBeVisible();
    });
  });

  test.describe('the outsider', () => {
    test.use({ storageState: storageStatePath('outsider') });

    test('reads the same post as plain text, with no title and no link', async ({ page, request }) => {
      await page.goto(`/communication/channels/${schoolChannel}`);
      const text = page.locator('lib-message-text', { hasText: 'Se extiende' });
      await expect(text).toHaveText(body);
      await expect(page.getByRole('link', { name: chipName })).toHaveCount(0);
      await expect(text.getByRole('link')).toHaveCount(0);
      await expect(page.getByText(TITLE)).toHaveCount(0);

      // The API carries the key only: nothing to infer the assignment from.
      const headers = await bearer(request, 'outsider');
      const [post] = await postsOf(request, headers, schoolChannel);
      expect(post.body).toBe(body);
      expect(post.mentions).toEqual([{ key: KEY }]);
    });
  });
});
