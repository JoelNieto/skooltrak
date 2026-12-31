import { APIRequestContext, expect, Locator, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S12 — channels, direct messages and the school inbox in English.
 * docs/product/slices/LOC-001-S12-messages.md
 *
 * The people (`data.englishMessages`) are this spec's own, in an organization whose default language is English.
 * What they write to each other is made here, through the API and in English, so that any Spanish on screen is
 * the app's.
 */
test.describe.configure({ mode: 'serial' });

const fx = data.englishMessages;
const API = '/api/v1/communication';

type Persona = 'admin' | 'spanishAdmin' | 'teacher' | 'staff' | 'guardian' | 'student';
type Headers = Record<string, string>;

const CHANNEL = 'Lab safety';
const POST = 'Bring your lab coats on Friday.';
const REPLY = 'Are gloves needed too?';
const SUBJECT = 'Enrollment certificate';
const QUESTION = 'Could we get a certificate this week?';
const TO_TEACHER = 'Sam missed the lab yesterday.';
const FROM_ADMIN = 'Please sign the permission form.';
const STORED_REASON = 'Acoso o amenazas';

let channelId = '';
let teacherConversationId = '';
let reportedConversationId = '';
let inboxConversationId = '';

async function token(request: APIRequestContext, persona: Persona): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { email: fx[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

const bearer = async (request: APIRequestContext, persona: Persona): Promise<Headers> => ({
  Authorization: `Bearer ${await token(request, persona)}`,
});

async function get<T>(request: APIRequestContext, headers: Headers, path: string): Promise<T> {
  const res = await request.get(path, { headers });
  expect(res.ok(), `${path}: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

async function send<T>(
  request: APIRequestContext,
  headers: Headers,
  path: string,
  body: object = {},
  method: 'post' | 'patch' = 'post',
): Promise<T> {
  const res = await request[method](path, { headers, data: body });
  expect(res.ok(), `${path}: ${await res.text()}`).toBeTruthy();
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function signIn(page: Page, request: APIRequestContext, persona: Persona): Promise<void> {
  const accessToken = await token(request, persona);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
}

let categoryNames: string[] = [];

test.beforeAll(async ({ request }) => {
  const [admin, spanishAdmin, teacher, staff, guardian] = await Promise.all(
    (['admin', 'spanishAdmin', 'teacher', 'staff', 'guardian'] as const).map((p) => bearer(request, p)),
  );

  const [school] = await get<{ id: string }[]>(request, admin, `${API}/channels/targets?scope=SCHOOL`);
  // Read first by the admin who reads Spanish: the starting categories follow the organization, not them.
  const categories = await get<{ name: string }[]>(
    request,
    spanishAdmin,
    `${API}/inbox/schools/${school.id}/categories`,
  );
  categoryNames = categories.map((c) => c.name);
  const handlers = await get<{ candidates: { userId: string; name: string }[] }>(
    request,
    admin,
    `${API}/inbox/schools/${school.id}/handlers`,
  );
  const stella = handlers.candidates.find((c) => c.name.startsWith(fx.staff.firstName));
  if (stella) await send(request, admin, `${API}/inbox/schools/${school.id}/handlers`, { userId: stella.userId });

  const courses = await get<{ id: string; name: string }[]>(request, teacher, `${API}/channels/targets?scope=COURSE`);
  channelId = (
    await send<{ id: string }>(request, teacher, `${API}/channels`, {
      scope: 'COURSE',
      targetId: courses[0].id,
      name: CHANNEL,
      description: 'Rules for the laboratory.',
      audienceStudents: true,
      audienceParents: true,
      studentsCanReply: true,
      parentsCanReply: true,
      replyVisibility: 'PRIVATE',
    })
  ).id;
  const post = await send<{ id: string }>(request, teacher, `${API}/channels/${channelId}/posts`, {
    body: POST,
    requiresConfirmation: true,
  });
  await send(request, guardian, `${API}/channels/${channelId}/posts/${post.id}/replies`, { body: REPLY });

  const { children } = await get<{ children: { studentId: string }[] }>(
    request,
    guardian,
    '/api/v1/home/parent/children',
  );
  const studentId = children[0].studentId;
  const [terry] = await get<{ userId: string }[]>(request, guardian, `${API}/direct/teachers?studentId=${studentId}`);
  teacherConversationId = (
    await send<{ id: string }>(request, guardian, `${API}/direct/teachers`, {
      teacherUserId: terry.userId,
      studentId,
      body: TO_TEACHER,
    })
  ).id;
  await send(request, teacher, `${API}/direct/${teacherConversationId}/messages`, { body: 'Thanks for telling me.' });

  const [recipient] = await get<{ student: { id: string }; parents: { id: string }[] }[]>(
    request,
    admin,
    `${API}/direct/recipients?q=${fx.student.firstName}`,
  );
  reportedConversationId = (
    await send<{ id: string }>(request, admin, `${API}/direct`, {
      parentUserId: recipient.parents[0].id,
      studentId: recipient.student.id,
      body: FROM_ADMIN,
    })
  ).id;

  const [inbox] = await get<{ categories: { id: string; name: string }[] }[]>(
    request,
    guardian,
    `${API}/direct/schools?studentId=${studentId}`,
  );
  inboxConversationId = (
    await send<{ id: string }>(request, guardian, `${API}/direct/inbox`, {
      studentId,
      categoryId: inbox.categories[1].id,
      subject: SUBJECT,
      body: QUESTION,
    })
  ).id;
  // A history of one of each kind of line.
  const thread = `${API}/inbox/${inboxConversationId}`;
  await send(request, staff, `${thread}/assign`);
  await send(request, staff, `${thread}/messages`, { body: 'We will prepare it.' });
  await send(request, staff, thread, { categoryId: inbox.categories[4].id }, 'patch');
  await send(request, staff, `${thread}/resolve`);
  await send(request, staff, `${thread}/reopen`);
});

/** Words of these screens in Spanish; what was seeded is taken out of the text first. */
const SPANISH =
  /[¿¡]|\b(inicio|canal(es)?|mensajes?|acudientes?|estudiantes?|escuela|conversaci[oó]n(es)?|responder|respuestas?|publicar|guardar|cancelar|docentes?|reintentar|buscar|todas|todos|nuevo|enviar|escribe|le[ií]do|confirmado|asignad[ao]|resuelt[ao]|reportar|reporte|miembros|grupo|curso|bandeja|detalles|preferencias|archivad[ao]|sin|por|de|la|el)\b/i;
const SEEDED = [fx.organization, fx.school, fx.course.name, `Familia ${fx.student.lastName}`, STORED_REASON];

async function expectEnglish(area: Locator, where: string): Promise<void> {
  let text = await area.innerText();
  for (const value of SEEDED) text = text.split(value).join(' ');
  const found = text.split('\n').filter((line) => SPANISH.test(line));
  expect(found, `Spanish on ${where}`).toEqual([]);
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The screen's tab title, no sideways scroll and no Spanish. */
async function check(page: Page, title: string): Promise<void> {
  await expect(page).toHaveTitle(`${title} | Skooltrak`);
  expect(await overflow(page), `${title} overflows`).toBeLessThanOrEqual(0);
  await expectEnglish(page.locator('main'), title);
}

/** An open dialog or sheet: in English and inside the window. */
async function checkDialog(page: Page, name: string): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  await expectEnglish(dialog, name);
  expect(await overflow(page), `${name} overflows`).toBeLessThanOrEqual(0);
  return dialog;
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const bubble = (page: Page, text: string) => page.getByRole('paragraph').filter({ hasText: text });

test('writes the starting inbox categories in the organization’s language @BR-LOC-001.4', () => {
  expect(categoryNames).toEqual([
    'Payments and account statement',
    'Enrollment and documents',
    'Schedules and calendar',
    'Transportation',
    'Other',
  ]);
});

test('reports a conversation in English with a listed reason, read in Spanish by a Spanish reader @FR-LOC-001.7', async ({
  page,
  request,
}) => {
  await signIn(page, request, 'guardian');
  await page.goto(`/communication/direct/${reportedConversationId}`);
  await expect(bubble(page, FROM_ADMIN)).toBeVisible();
  const details = page.getByTestId('details-toggle');
  if ((await details.getAttribute('aria-expanded')) !== 'true') await details.click();
  await page.getByRole('button', { name: 'Report conversation' }).click();
  const dialog = await checkDialog(page, 'Report conversation');
  await dialog.getByRole('radio', { name: 'Harassment or threats' }).click();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('reported-badge')).toContainText('Reported');

  await signIn(page, request, 'spanishAdmin');
  await page.goto(`/communication/direct-reports/${reportedConversationId}`);
  const review = page.getByRole('region', { name: 'Conversación reportada' });
  await expect(review.getByText(STORED_REASON, { exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Conversaciones reportadas | Skooltrak');
});

for (const width of [1280, 390]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test(`a teacher reads channels, a channel, its form and members @FR-LOC-001.7 @BR-LOC-001.8`, async ({
      page,
      request,
    }) => {
      await signIn(page, request, 'teacher');
      await page.goto('/communication/channels');
      await expect(heading(page, 'Channels')).toBeVisible();
      await expect(page.getByRole('link', { name: new RegExp(CHANNEL) }).first()).toBeVisible();
      await check(page, 'Channels');

      await page.goto(`/communication/channels/${channelId}`);
      await expect(heading(page, CHANNEL)).toBeVisible();
      await expect(page.getByText(POST).first()).toBeVisible();
      await page.getByRole('button', { name: 'View details' }).click();
      await expect(page.getByText('Who has read the post')).toBeAttached();
      await page.getByRole('button', { name: /1 conversation/ }).click();
      await expect(page.getByText(REPLY)).toBeVisible();
      await check(page, 'Channel');

      await page.goto('/communication/channels/new');
      await expect(heading(page, 'New channel')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Create channel' })).toBeVisible();
      await check(page, 'New channel');

      await page.goto(`/communication/channels/${channelId}/edit`);
      await expect(page.getByRole('button', { name: 'Archive channel' })).toBeVisible();
      await expect(page.getByLabel('Name')).toHaveValue(CHANNEL);
      await check(page, 'Edit channel');

      await page.goto(`/communication/channels/${channelId}/members`);
      await expect(page.getByTestId('member-list')).toContainText(fx.guardian.firstName);
      await check(page, 'Members');
    });

    test(`a student and a guardian read the channel as members @FR-LOC-001.7 @BR-LOC-001.8`, async ({
      page,
      request,
    }) => {
      for (const persona of ['student', 'guardian'] as const) {
        await signIn(page, request, persona);
        await page.goto('/communication/channels');
        await expect(page.getByRole('link', { name: new RegExp(CHANNEL) }).first()).toBeVisible();
        await check(page, 'Channels');
        await page.goto(`/communication/channels/${channelId}`);
        await expect(page.getByText(POST).first()).toBeVisible();
        await expect(page.getByTestId('post-footer')).toContainText('asks you to confirm you’ve read this.');
        await check(page, 'Channel');
      }
    });

    test(`a guardian reads direct messages, the details and a new message @FR-LOC-001.7 @BR-LOC-001.8`, async ({
      page,
      request,
    }) => {
      await signIn(page, request, 'guardian');
      await page.goto('/communication/direct');
      await expect(heading(page, 'Direct messages')).toBeVisible();
      await expect(page.getByRole('link', { name: new RegExp(SUBJECT) })).toBeVisible();
      await check(page, 'Direct messages');

      await page.goto(`/communication/direct/${teacherConversationId}`);
      await expect(bubble(page, TO_TEACHER)).toBeVisible();
      await check(page, 'Direct messages');
      const toggle = page.getByTestId('details-toggle');
      if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      await expect(page.getByTestId('details-content')).toContainText('Started by you on');
      await expectEnglish(page.locator('#direct-details'), 'details');
      await page.getByRole('button', { name: 'Report conversation' }).click();
      const report = await checkDialog(page, 'Report conversation');
      await page.keyboard.press('Escape');
      await expect(report).toBeHidden();

      await page.goto('/communication/direct');
      await page.getByRole('button', { name: 'New message' }).first().click();
      const dialog = await checkDialog(page, 'New message');
      await expect(dialog).toContainText(`School staff · ${fx.school}`);
      await expectEnglish(dialog, 'New message');
    });

    test(`a teacher reads direct messages, a new message and the preferences @FR-LOC-001.7`, async ({
      page,
      request,
    }) => {
      await signIn(page, request, 'teacher');
      await page.goto(`/communication/direct/${teacherConversationId}`);
      await expect(bubble(page, TO_TEACHER)).toBeVisible();
      await check(page, 'Direct messages');
      const toggle = page.getByTestId('details-toggle');
      if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      await expect(page.getByTestId('message-count')).toHaveText('2 messages');
      await expectEnglish(page.locator('#direct-details'), 'details');

      await page.goto('/communication/direct');
      await page.getByRole('button', { name: 'New message' }).first().click();
      const dialog = await checkDialog(page, 'New message');
      await dialog.getByRole('searchbox').fill(fx.student.firstName);
      await expect(dialog.getByRole('radio', { name: new RegExp(fx.guardian.firstName) })).toBeVisible();
      await expectEnglish(dialog, 'New message');
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();

      await page.getByTestId('preferences-button').click();
      await checkDialog(page, 'Preferences');
    });

    test(`the office staff reads the inbox and its history @FR-LOC-001.7 @BR-LOC-001.8`, async ({ page, request }) => {
      await signIn(page, request, 'staff');
      await page.goto('/communication/inbox');
      await expect(heading(page, 'School inbox')).toBeVisible();
      await expect(page.getByRole('link', { name: new RegExp(SUBJECT) })).toBeVisible();
      await check(page, 'School inbox');

      await page.goto(`/communication/inbox/${inboxConversationId}`);
      await expect(bubble(page, QUESTION)).toBeVisible();
      const events = page.getByTestId('inbox-event');
      await expect(events.filter({ hasText: 'took the conversation' })).toHaveCount(1);
      await expect(events.filter({ hasText: 'changed the category to Other' })).toHaveCount(1);
      await expect(events.filter({ hasText: 'marked the conversation as resolved' })).toHaveCount(1);
      await expect(events.filter({ hasText: 'reopened the conversation' })).toHaveCount(1);
      await check(page, 'School inbox');
    });

    test(`an admin reads the reported conversations @FR-LOC-001.7`, async ({ page, request }) => {
      await signIn(page, request, 'admin');
      await page.goto('/communication/direct-reports');
      await expect(heading(page, 'Reported conversations')).toBeVisible();
      await expect(page.getByRole('list', { name: 'Reports' })).toContainText('Harassment or threats');
      await page.goto(`/communication/direct-reports/${reportedConversationId}`);
      const review = page.getByRole('region', { name: 'Reported conversation' });
      await expect(review).toContainText('Read only');
      await expect(review.getByText('Harassment or threats', { exact: true })).toBeVisible();
      // The stored reason is shown translated here, so it is no longer taken out as seeded text.
      await expect(review).not.toContainText(STORED_REASON);
      await check(page, 'Reported conversations');
    });
  });
}

test('refuses a post in an archived channel in English @FR-LOC-001.9', async ({ page, request }) => {
  const teacher = await bearer(request, 'teacher');
  const courses = await get<{ id: string }[]>(request, teacher, `${API}/channels/targets?scope=COURSE`);
  const { id } = await send<{ id: string }>(request, teacher, `${API}/channels`, {
    scope: 'COURSE',
    targetId: courses[0].id,
    name: 'Old news',
    audienceStudents: true,
    audienceParents: false,
  });
  await signIn(page, request, 'teacher');
  await page.goto(`/communication/channels/${id}`);
  const composer = page.locator('lib-composer');
  await composer.locator('[contenteditable]').fill('Too late.');
  await send(request, teacher, `${API}/channels/${id}`, { archived: true }, 'patch');
  const refused = page.waitForResponse((r) => r.url().endsWith(`/channels/${id}/posts`));
  await composer.getByRole('button', { name: 'Post', exact: true }).click();
  expect((await refused).status()).toBe(403);
  // The reload after it may already have replaced the composer with the archived notice.
  await expect(page.getByText(/The channel is archived|This channel is archived/).first()).toBeVisible();
});

test.describe('a change of language', () => {
  test.afterEach(async ({ request }) => {
    await send(request, await bearer(request, 'guardian'), '/api/v1/auth/me/language', { language: 'en' }, 'patch');
  });

  test('is followed by an open conversation and its server-written labels @FR-LOC-001.7 @BR-LOC-001.8', async ({
    page,
    request,
  }) => {
    await signIn(page, request, 'guardian');
    await page.goto(`/communication/direct/${inboxConversationId}`);
    await expect(bubble(page, QUESTION)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: `School staff · ${fx.school}` })).toBeVisible();

    await send(request, await bearer(request, 'guardian'), '/api/v1/auth/me/language', { language: 'es' }, 'patch');
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: `Personal de la escuela · ${fx.school}` })).toBeVisible();
    await expect(bubble(page, QUESTION)).toBeVisible();
  });
});
