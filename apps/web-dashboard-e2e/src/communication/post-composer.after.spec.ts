import { APIRequestContext, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S02: `lib-composer` for posts. The teacher writes in a course channel; the stored text is read
 * back through the API. It creates channels and publishes posts the student lists, so it runs with the
 * other message writers (`after-post-composer`).
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const COURSE = data.courses.teacherOwn.name;
const STUDENTS_ONLY = 'Composer alumnos E2E';
const BOTH = 'Composer familias E2E';
const KEY = data.assignmentKeys.project;
const HINT = 'Escribe # para mencionar una asignación';
const LABEL = 'Pedir confirmación de lectura';

type Headers = { Authorization: string };

async function bearer(request: APIRequestContext): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', {
    data: { email: personas.teacher.email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function createChannel(request: APIRequestContext, headers: Headers, name: string, audienceParents: boolean) {
  const targets = (await (await request.get(`${API}/channels/targets?scope=COURSE`, { headers })).json()) as {
    id: string;
    name: string;
  }[];
  const targetId = targets.find((t) => t.name === COURSE)?.id;
  expect(targetId).toBeTruthy();
  const created = await request.post(`${API}/channels`, {
    headers,
    data: { scope: 'COURSE', targetId, name, audienceStudents: true, audienceParents },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  return ((await created.json()) as { id: string }).id;
}

type Post = { body: string; requiresConfirmation: boolean };

async function posts(request: APIRequestContext, channelId: string): Promise<Post[]> {
  const res = await request.get(`${API}/channels/${channelId}`, { headers: await bearer(request) });
  return ((await res.json()) as { posts: Post[] }).posts;
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Mensaje', exact: true });
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Formato del mensaje' });
const footer = (page: Page) => page.locator('lib-composer .lib-composer-footer');
const publish = (page: Page) => page.getByRole('button', { name: 'Publicar' });
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

/**
 * Replaces the editor's text. ProseMirror's focus handler re-applies its own (collapsed) selection 20 ms after the
 * editor gains focus, which on a loaded machine lands after Playwright's select-all and turns the clear into a no-op.
 * So the clear is retried until the editor is really empty.
 */
async function clearDraft(message: Locator) {
  await expect(async () => {
    await message.fill('');
    await expect(message).toHaveText('', { timeout: 1000 });
  }).toPass();
}

/** Types a draft with formats: "Gira" in bold, then a bulleted list of two items. */
async function writeTrip(page: Page, message: Locator) {
  await expect(message).toBeFocused();
  await message.pressSequentially('Gira');
  // Shift+Home is only worth a Ctrl+B once the browser really holds the selection (see `clearDraft`).
  await expect(async () => {
    await message.press('Shift+Home');
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Gira');
  }).toPass();
  await message.press(`${mod}+b`);
  await expect(message.locator('strong')).toHaveText('Gira');
  await message.press('ArrowRight');
  await expect(toolbar(page).getByRole('button', { name: 'Negrita' })).toHaveAttribute('aria-pressed', 'true');
  await message.press(`${mod}+b`);
  await message.press('Enter');
  await toolbar(page).getByRole('button', { name: 'Lista', exact: true }).click();
  await message.pressSequentially('uno');
  await message.press('Enter');
  await message.pressSequentially('dos');
}

let studentsId = '';
let bothId = '';

test.describe('The teacher writes a post @FR-COM-005.3 @FR-COM-005.4 @FR-COM-005.5 @FR-COM-005.6 @FR-COM-005.7', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('the channels exist', async ({ request }) => {
    const headers = await bearer(request);
    studentsId = await createChannel(request, headers, STUDENTS_ONLY, false);
    bothId = await createChannel(request, headers, BOTH, true);
  });

  test('at rest it is one line with the channel in the placeholder, and expands on focus @FR-COM-005.3', async ({ page }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    await expect(box(page)).toBeVisible();
    await expect(page.locator('lib-composer [data-placeholder]')).toHaveAttribute(
      'data-placeholder',
      `Escribe un aviso para ${STUDENTS_ONLY}…`,
    );
    await expect(toolbar(page)).toHaveCount(0);
    await expect(publish(page)).toHaveCount(0);
    await box(page).click();
    await expect(toolbar(page)).toBeVisible();
    await expect(publish(page)).toBeVisible();
    await expect(toolbar(page).getByRole('button')).toHaveCount(6);
    await expect(page.getByText(HINT)).toBeVisible();
  });

  test('stays expanded while it holds a draft @FR-COM-005.3', async ({ page }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    await box(page).fill('Borrador sin enviar');
    await page.getByRole('heading', { name: STUDENTS_ONLY }).click();
    await expect(toolbar(page)).toBeVisible();
    await clearDraft(box(page));
    await page.getByRole('heading', { name: STUDENTS_ONLY }).click();
    await expect(toolbar(page)).toHaveCount(0);
  });

  test('keeps only text, bold, italic, lists and links from a paste @FR-COM-005.4 @BR-COM-005.3', async ({ page }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    const message = box(page);
    await message.click();
    await message.evaluate((el) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData(
        'text/html',
        '<h1>Título</h1><table><tr><td>celda</td></tr></table>' +
          '<p><span style="color:red">rojo</span> <strong>negro</strong> <em>cursivo</em> <a href="https://example.com/g">guía</a></p>' +
          '<ul><li>uno</li></ul>',
      );
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    await expect(message).toContainText('Título');
    await expect(message).toContainText('celda');
    await expect(message.locator('h1, table, td, span, style')).toHaveCount(0);
    await expect(message.locator('strong')).toHaveText('negro');
    await expect(message.locator('em')).toHaveText('cursivo');
    await expect(message.locator('a')).toHaveAttribute('href', 'https://example.com/g');
    await expect(message.locator('ul li')).toHaveText('uno');
    await expect(message).not.toHaveAttribute('style', /.+/);
  });

  test('Asignación types # and opens the assignment suggestions @FR-COM-005.4', async ({ page }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    const message = box(page);
    await message.click();
    await toolbar(page).getByRole('button', { name: 'Asignación' }).click();
    await expect(page.getByRole('listbox', { name: 'Sugerencias' }).getByRole('option').first()).toBeVisible();
    const open = page.getByLabel('Mensaje', { exact: true });
    await expect(open).toHaveText('#');
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    await expect(open).toHaveAttribute('aria-autocomplete', 'list');
    await open.pressSequentially(KEY.toLowerCase());
    // Earlier specs add assignments to this course, so the prefix can match longer keys too ("-1", "-10").
    // The list ignores arrows while it loads, so wait until it shows only rows for the typed query.
    const rows = page.getByRole('listbox', { name: 'Sugerencias' }).getByRole('option');
    await expect(page.getByRole('listbox', { name: 'Sugerencias' }).getByRole('option', { name: new RegExp(`^${KEY},`) })).toHaveCount(1);
    // A row's accessible name is its aria-label ("KEY, title, course"), not its visible text.
    const labels = () => rows.evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') ?? '').trim()));
    await expect.poll(async () => (await labels()).every((n) => n.toUpperCase().startsWith(KEY))).toBe(true);
    const names = await labels();
    const index = names.findIndex((n) => n.trim().startsWith(`${KEY},`));
    expect(index).toBeGreaterThanOrEqual(0);
    for (let i = 0; i <= index; i++) await open.press('ArrowDown');
    await expect(open).toHaveAttribute('aria-activedescendant', (await rows.nth(index).getAttribute('id')) ?? /.+/);
    await open.press('Enter');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    // Exactly KEY, not a longer key it is a prefix of (the trailing space is not compared).
    await expect(open).toHaveText(KEY);
  });

  test('Vista previa shows the draft as members will see it, and goes back @FR-COM-005.5', async ({ page }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    const message = box(page);
    await message.click();
    await writeTrip(page, message);
    await page.getByRole('button', { name: 'Vista previa' }).click();
    const preview = page.locator('lib-composer lib-message-text');
    await expect(preview.locator('strong')).toHaveText('Gira');
    await expect(preview.locator('ul li')).toHaveText(['uno', 'dos']);
    await expect(message).toBeHidden();
    await page.getByRole('button', { name: 'Vista previa' }).click();
    await expect(preview).toHaveCount(0);
    await expect(message).toBeVisible();
    await expect(message.locator('strong')).toHaveText('Gira');
  });

  test('the footer reads the reach, left to right, and leaves out a side with no audience @FR-COM-005.6 @BR-COM-005.4', async ({
    page,
  }) => {
    await page.goto(`/communication/channels/${bothId}`);
    await box(page).click();
    await expect(footer(page).locator('.lib-composer-reach')).toHaveText(/^Llega a \d+ estudiantes? y \d+ acudientes?$/);
    const parts = await footer(page).evaluate((el) => [
      el.querySelector('ui-choice label')?.textContent?.trim(),
      el.querySelector('.lib-composer-reach')?.textContent?.trim().slice(0, 8),
      el.querySelector('.lib-composer-shortcut')?.textContent?.trim().replace(/^(Ctrl|⌘)/, 'Mod'),
      el.querySelector('button')?.textContent?.trim(),
    ]);
    expect(parts).toEqual([LABEL, 'Llega a ', 'Mod + Enter', 'Publicar']);

    await page.goto(`/communication/channels/${studentsId}`);
    await box(page).click();
    await expect(footer(page).locator('.lib-composer-reach')).toHaveText(/^Llega a \d+ estudiantes?$/);
  });

  test('a failed publish keeps the draft and the switch and shows the error above the footer @FR-COM-005.7', async ({
    page,
  }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    await page.route('**/communication/channels/*/posts', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 500, contentType: 'application/json', json: { message: 'No se pudo publicar' } })
        : route.continue(),
    );
    const message = box(page);
    await message.fill('Borrador que no debe perderse');
    await page.getByLabel(LABEL).check();
    await message.press(`${mod}+Enter`);
    const alert = page.locator('lib-composer').getByRole('alert');
    await expect(alert).toHaveText(/No se pudo publicar/);
    await expect(message).toHaveText('Borrador que no debe perderse');
    await expect(page.getByLabel(LABEL)).toBeChecked();
    await expect(publish(page)).toBeEnabled();
    expect(await posts(page.request, studentsId)).toEqual([]);

    // Once the server answers, the same draft goes through.
    await page.unroute('**/communication/channels/*/posts');
    await message.press(`${mod}+Enter`);
    await expect(message).toHaveText('');
    await expect(page.getByLabel(LABEL)).not.toBeChecked();
    await expect(alert).toHaveCount(0);
    await expect.poll(async () => (await posts(page.request, studentsId)).map((p) => p.body)).toEqual([
      'Borrador que no debe perderse',
    ]);
  });

  test('Ctrl+Enter publishes the formatted text with the confirmation, and empties the composer @FR-COM-005.4 @FR-COM-005.6 @BR-COM-005.3', async ({
    page,
    request,
  }) => {
    await page.goto(`/communication/channels/${studentsId}`);
    const message = box(page);
    await message.click();
    await writeTrip(page, message);
    await page.getByLabel(LABEL).check();
    await message.press(`${mod}+Enter`);
    await expect(message).toHaveText('');
    await expect(page.getByLabel(LABEL)).not.toBeChecked();

    // The composer empties once the server saved the post; the page then reloads the channel, which on a loaded
    // machine takes longer than the default 5 s. The stored body is read first: it says whether the bold was kept.
    await expect.poll(async () => (await posts(request, studentsId))[0]).toMatchObject({
      body: '**Gira**\n- uno\n- dos',
      requiresConfirmation: true,
    });
    const post = page.getByRole('article').filter({ hasText: 'uno' });
    await expect(post.locator('strong')).toHaveText('Gira', { timeout: 15_000 });
    await expect(post.locator('ul li')).toHaveText(['uno', 'dos']);
  });
});
