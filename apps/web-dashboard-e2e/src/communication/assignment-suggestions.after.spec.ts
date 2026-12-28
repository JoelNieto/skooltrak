import { APIRequestContext, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * ACA-003-S03: the `#` list in the composers. Creates channels, so it runs with the other message
 * writers in the `after-mentions` project. Uses the seeded assignments: "Proyecto E2E" and its
 * siblings in `teacher`'s course (dated for 7°A, Ana's and Beto's group), and "Tarea 8° E2E" in
 * `otherTeacher`'s course, dated for 8°A only. `outsider` is in 8°A and in none of the teacher's courses.
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const MENTIONABLE = '/api/v1/assignments/mentionable';
const KEY = data.assignmentKeys.project;
const TITLE = data.assignment.title;
const COURSE = data.courses.teacherOwn.name;
const OTHER_KEY = data.assignmentKeys.otherGroup;
const HINT = 'Escribe # para mencionar una asignación';
const EMPTY = 'Sin asignaciones que coincidan';
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;

type Headers = { Authorization: string };
type Row = { id: string; key: string; title: string; courseId: string; courseName: string; dueDate: string };

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function createChannel(
  request: APIRequestContext,
  headers: Headers,
  scope: 'COURSE' | 'SCHOOL',
  target: string,
  name: string,
  post?: string,
) {
  const targets = (await (await request.get(`${API}/channels/targets?scope=${scope}`, { headers })).json()) as {
    id: string;
    name: string;
  }[];
  const targetId = targets.find((t) => t.name === target)?.id;
  expect(targetId).toBeTruthy();
  const created = await request.post(`${API}/channels`, {
    headers,
    data: {
      scope,
      targetId,
      name,
      audienceStudents: true,
      audienceParents: false,
      studentsCanReply: true,
      replyVisibility: 'PUBLIC',
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = (await created.json()) as { id: string };
  if (post) {
    const sent = await request.post(`${API}/channels/${id}/posts`, { headers, data: { body: post } });
    expect(sent.ok(), await sent.text()).toBeTruthy();
  }
  return id;
}

const list = (page: Page) => page.getByRole('listbox', { name: 'Sugerencias' });
const options = (page: Page) => list(page).getByRole('option');
/** The text box by its label: while the list is open it is a combobox, not a textbox. The post composer (COM-005-S02) is a contenteditable. */
const box = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const rowName = (key: string, title: string, course: string) => `${key}, ${title}, ${course}`;

/**
 * Empties a rich-text composer from the keyboard: `fill('')` straight after Esc is sometimes lost by the editor.
 * Waits for its placeholder, so the next "#" is not read as the one typed before.
 */
async function clear(message: Locator) {
  await message.press('ControlOrMeta+A');
  await message.press('Backspace');
  await expect(message.locator('p.is-editor-empty')).toHaveCount(1);
}

async function names(rows: Locator) {
  return rows.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
}

test.describe('The teacher in a course channel @FR-ACA-003.8', () => {
  test.use({ storageState: storageStatePath('teacher') });
  let channelId = '';

  test('creates the channel', async ({ request }) => {
    channelId = await createChannel(
      request,
      await bearer(request, 'teacher'),
      'COURSE',
      COURSE,
      'Sugerencias del curso E2E',
    );
  });

  test('"#" lists up to 8 assignments, the channel course first, and the hint is shown', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const message = box(page, 'Mensaje');
    // The composer is one line until it takes focus; its hint shows once it expands (COM-005 FR .3).
    await message.click();
    await expect(page.getByText(HINT)).toBeVisible();
    await message.pressSequentially('Recuerden #');
    await expect(options(page).first()).toBeVisible();
    await expect(message).toHaveAttribute('aria-expanded', 'true');
    await expect(message).toHaveAttribute('aria-autocomplete', 'list');
    await expect(message).toHaveAttribute('aria-controls', (await list(page).getAttribute('id')) ?? '');

    const rows = await names(options(page));
    expect(rows.length).toBeLessThanOrEqual(8);
    // Rows show the key, the title and the course. Which 8 depends on how many assignments the course has by
    // now (specs that run beside this project add some, dated later than the seeded one), so the seeded
    // "Proyecto E2E" is looked up by its key and title in the next test, not expected among the first 8.
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toMatch(/^[A-Z0-9]+-\d+, .+, .+$/);
    // The channel's course comes first: no row of the other teacher's course before one of this course.
    const courseOf = (row: string) => row.split(', ').pop();
    const firstOther = rows.findIndex((r) => courseOf(r) !== COURSE);
    if (firstOther !== -1) expect(rows.slice(firstOther).every((r) => courseOf(r) !== COURSE)).toBe(true);
  });

  test('filters by key prefix and by title, ignoring case and accents', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const message = box(page, 'Mensaje');
    await message.pressSequentially('#PROYECTO');
    await expect(options(page).filter({ hasText: TITLE }).first()).toBeVisible();
    for (const row of await names(options(page))) expect(row.toLowerCase()).toContain('proyecto');

    await message.fill('#');
    await message.pressSequentially(KEY.toLowerCase().slice(0, -1)); // "mate2e7-"
    await expect(options(page).first()).toBeVisible();
    for (const row of await names(options(page))) expect(row.startsWith(KEY.slice(0, -1))).toBe(true);
  });

  test('picks with the keyboard, then the sent post shows the chip', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const message = box(page, 'Mensaje');
    await message.pressSequentially('Para el viernes #proyecto');
    await expect(options(page).first()).toBeVisible();
    // The list ignores arrows while it loads: wait until it shows only rows for "proyecto".
    await expect
      .poll(async () => (await names(options(page))).every((r) => r.toLowerCase().includes('proyecto')))
      .toBe(true);
    const index = (await names(options(page))).indexOf(rowName(KEY, TITLE, COURSE));
    expect(index).toBeGreaterThanOrEqual(0);
    for (let i = 0; i <= index; i++) await message.press('ArrowDown');
    await expect(message).toHaveAttribute('aria-activedescendant', /.+/);
    await message.press('Enter');

    await expect(list(page)).toHaveCount(0);
    // The composer is a rich text box: its text, not a form value (trailing space is not compared).
    await expect(message).toHaveText(`Para el viernes ${KEY}`);
    // The composer's value follows (Publicar enables from the model, not from the DOM).
    await expect(page.getByRole('button', { name: 'Publicar' })).toBeEnabled();
    await message.pressSequentially('entrega.');
    await page.getByRole('button', { name: 'Publicar' }).click();

    const post = page.getByRole('article', { name: `Publicación de ${teacherName}` }).first();
    await expect(post.getByRole('link', { name: `Asignación ${KEY}, ${TITLE}` })).toBeVisible();
  });

  test('Esc closes the list and leaves "#guia" as typed; nothing matching says so', async ({ page }) => {
    await page.goto(`/communication/channels/${channelId}`);
    const message = box(page, 'Mensaje');
    await message.pressSequentially('#proy');
    await expect(options(page).first()).toBeVisible();
    await message.press('Escape');
    await expect(list(page)).toHaveCount(0);
    await expect(message).toHaveText('#proy');

    await clear(message);
    await message.pressSequentially('#zzz');
    await expect(page.getByText(EMPTY)).toBeVisible();
    await message.press('Space');
    await expect(page.getByText(EMPTY)).toHaveCount(0);

    // A "#" inside a word is not a mention.
    await clear(message);
    await message.pressSequentially('C#');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(page.getByText(EMPTY)).toHaveCount(0);
  });
});

test.describe('The parent writing to the teacher @FR-ACA-003.8', () => {
  test.use({ storageState: storageStatePath('parent') });

  test("lists only the child's work", async ({ page }) => {
    await page.goto('/communication/direct');
    await page.getByRole('button', { name: 'Nuevo mensaje' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje' });
    const picker = dialog.getByTestId('parent-new-message');
    await picker.getByRole('group', { name: 'Acudido' }).getByRole('button', { name: /Beto/ }).click();
    await picker
      .getByRole('radiogroup', { name: /^Docentes/ })
      .getByRole('radio', { name: new RegExp(teacherName) })
      .click();
    await expect(picker.getByText(HINT)).toBeVisible();
    const message = picker.getByLabel('Mensaje', { exact: true });
    await message.pressSequentially('#');
    await expect(options(page).first()).toBeVisible();
    const rows = await names(options(page));
    expect(rows.length).toBeGreaterThan(0);
    // "Tarea 8° E2E" is dated for 8°A only, a group of none of Paula's children.
    expect(rows.some((r) => r.startsWith(`${OTHER_KEY},`))).toBe(false);
    // Her child's assignment is listed (searched by title: the first 8 of "#" depend on the course's newest ones).
    await message.fill('');
    await message.pressSequentially('#proyecto');
    await expect(options(page).filter({ hasText: TITLE }).first()).toBeVisible();
    expect(await names(options(page))).toContain(rowName(KEY, TITLE, COURSE));
    await message.fill('');
    await message.pressSequentially('#cie');
    await expect(page.getByText(EMPTY)).toBeVisible();
    await expect(options(page)).toHaveCount(0);
  });

  test('the API ignores a studentId that is not her child and never widens the list', async ({ request }) => {
    const headers = await bearer(request, 'parent');
    const res = await request.get(`${MENTIONABLE}?studentId=not-her-child&search=${OTHER_KEY}`, { headers });
    expect(res.ok()).toBeTruthy();
    expect(await res.json()).toEqual([]);
    const own = (await (await request.get(`${MENTIONABLE}?search=${KEY}`, { headers })).json()) as Row[];
    // The search is a key prefix (-10, -11… match too), so the row is looked up by its exact key.
    expect(own.find((row) => row.key === KEY)).toMatchObject({ key: KEY, title: TITLE, courseName: COURSE });
  });
});

test.describe('The outsider replying in a channel @FR-ACA-003.8', () => {
  test.use({ storageState: storageStatePath('outsider') });
  let channelId = '';

  test('the admin opens a school channel the outsider may answer', async ({ request }) => {
    channelId = await createChannel(
      request,
      await bearer(request, 'admin'),
      'SCHOOL',
      data.school,
      'Sugerencias del colegio E2E',
      'Pregunten aquí.',
    );
  });

  test('no assignment of the course is listed', async ({ page, request }) => {
    await page.goto(`/communication/channels/${channelId}`);
    await page.getByRole('button', { name: 'Responder' }).click();
    const reply = box(page, 'Escribe una respuesta…');
    await expect(page.getByText(HINT)).toBeVisible();
    await reply.pressSequentially('#mate2e7');
    await expect(page.getByText(EMPTY)).toBeVisible();
    await expect(options(page)).toHaveCount(0);

    const headers = await bearer(request, 'outsider');
    expect(await (await request.get(`${MENTIONABLE}?search=mate2e7&courseId=any`, { headers })).json()).toEqual([]);
    expect(await (await request.get(`${MENTIONABLE}?search=${OTHER_KEY}`, { headers })).json()).toEqual([]);
  });
});

test.describe('Without VIEW_ASSIGNMENTS @FR-ACA-003.8', () => {
  test('office staff get 403 from the API', async ({ request }) => {
    const res = await request.get(`${MENTIONABLE}?search=`, { headers: await bearer(request, 'staff') });
    expect(res.status()).toBe(403);
  });

  test.describe('in the school inbox', () => {
    test.use({ storageState: storageStatePath('staff') });

    test('no hint and no list', async ({ page }) => {
      await page.goto('/communication/inbox');
      // An open question left by school-inbox.after (this project runs once `after` is done): the answer box.
      await page.locator('a[href^="/communication/inbox/"]').first().click();
      const answer = page.getByRole('textbox', { name: 'Escribe un mensaje…' });
      await expect(answer).toBeVisible();
      await answer.pressSequentially('#');
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await expect(page.getByText(HINT)).toHaveCount(0);
    });
  });
});
