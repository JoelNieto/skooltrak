import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-006-S03: the direct-messages list. Search by person, student and subject, the
 * Todas · Sin leer · Por responder filter with counts, and choosing a row without the list reloading
 * (side by side from 1024 px, alternating below). Tomás (teacher) has conversations with Paula about
 * Ana (seeded) and Beto (made here through the API, the way S01/S02 do), so the spec doesn't depend on
 * what the other direct-message specs left. An `after` spec: it adds a message from Paula and opens
 * conversations, which marks them read for the teacher.
 * docs/product/frd/COM-006-direct-messages-redesign.md · docs/product/slices/COM-006-S03-web-list.md
 */
test.describe.configure({ mode: 'serial' });

const API = '/api/v1/communication';
const parentName = `${personas.parent.firstName} ${personas.parent.lastName}`;
const [anaFirst, betoFirst] = data.relatedStudents;
const ana = `${anaFirst} E2E`;
const beto = `${betoFirst} E2E`;

type Headers = Record<string, string>;
type Row = { id: string; unread: number; lastFromCounterpart: boolean; student: { name: string } | null };
const ids = { ana: '', beto: '' };

async function bearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post('/api/v1/auth/login', { data: { email: personas[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function startWith(request: APIRequestContext, teacher: Headers, student: string, body: string): Promise<string> {
  const recipients = (await (await request.get(`${API}/direct/recipients`, { headers: teacher, params: { q: student } })).json()) as {
    student: { id: string; name: string };
    parents: { id: string }[];
  }[];
  const target = recipients.find((r) => r.student.name.startsWith(student) && r.parents.length);
  expect(target, `${student} and a guardian`).toBeTruthy();
  const res = await request.post(`${API}/direct`, { headers: teacher, data: { parentUserId: target?.parents[0].id, studentId: target?.student.id, body } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { id: string }).id;
}

const send = (request: APIRequestContext, headers: Headers, id: string, body: string) =>
  request.post(`${API}/direct/${id}/messages`, { headers, data: { body } }).then((r) => expect(r.ok()).toBeTruthy());

/** Ana's conversation: unread and waiting for the teacher. Beto's: read, and the teacher spoke last. */
async function arrange(request: APIRequestContext) {
  const teacher = await bearer(request, 'teacher');
  const parent = await bearer(request, 'parent');
  ids.ana = await startWith(request, teacher, anaFirst, 'Ana participó bien hoy. (S03)');
  ids.beto = await startWith(request, teacher, betoFirst, 'Beto entregó su tarea. (S03)');
  await request.get(`${API}/direct/${ids.beto}`, { headers: teacher });
  await send(request, teacher, ids.beto, 'Gracias por el apoyo en casa. (S03)');
  await send(request, parent, ids.ana, '¿Podemos hablar del taller de Ana? (S03)');
}

const rows = (page: Page) => page.getByRole('complementary', { name: 'Conversaciones' }).getByRole('list').getByRole('link');
const search = (page: Page) => page.getByRole('searchbox', { name: 'Buscar acudiente o estudiante' });
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}`) });

test.beforeAll(async ({ request }) => {
  await arrange(request);
});

test.describe('as the teacher on a wide screen', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 1280, height: 900 } });

  test('searches by parent and by student, with or without accents @FR-COM-006.6', async ({ page }) => {
    await page.goto('/communication/direct');
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toBeVisible();
    await expect(rows(page).filter({ hasText: `Sobre ${beto}` })).toBeVisible();

    await search(page).fill('PAULA acudiénte');
    await expect(rows(page).filter({ hasText: parentName }).first()).toBeVisible();
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toBeVisible();

    await search(page).fill('beto');
    await expect(rows(page).filter({ hasText: `Sobre ${beto}` })).toBeVisible();
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toHaveCount(0);

    await search(page).fill('ána e2e');
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toBeVisible();
    await expect(rows(page).filter({ hasText: `Sobre ${beto}` })).toHaveCount(0);

    await search(page).fill('zzzz');
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByText('Ninguna conversación coincide con «zzzz»')).toBeVisible();

    await search(page).fill('');
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toBeVisible();
  });

  test('counts Sin leer and Por responder and filters the list by them @FR-COM-006.6', async ({ page, request }) => {
    await arrange(request);
    const teacher = await bearer(request, 'teacher');
    const list = (await (await request.get(`${API}/direct`, { headers: teacher })).json()) as Row[];
    const unread = list.filter((c) => c.unread > 0);
    const toAnswer = list.filter((c) => c.lastFromCounterpart);
    expect(unread.length).toBeGreaterThan(0);
    expect(toAnswer.length).toBeGreaterThan(0);

    await page.goto('/communication/direct');
    await expect(tab(page, 'Todas')).toHaveText(new RegExp(`· ${list.length}$`));
    await expect(tab(page, 'Sin leer')).toHaveText(new RegExp(`· ${unread.length}$`));
    await expect(tab(page, 'Por responder')).toHaveText(new RegExp(`· ${toAnswer.length}$`));

    await tab(page, 'Sin leer').click();
    await expect(rows(page)).toHaveCount(unread.length);
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toBeVisible();
    await expect(rows(page).filter({ hasText: `Sobre ${beto}` })).toHaveCount(0);

    await tab(page, 'Por responder').click();
    await expect(rows(page)).toHaveCount(toAnswer.length);
    await expect(rows(page).filter({ hasText: `Sobre ${ana}` })).toBeVisible();

    // The search narrows the rows, not the counts.
    await search(page).fill('zzzz');
    await expect(tab(page, 'Por responder')).toHaveText(new RegExp(`· ${toAnswer.length}$`));

    await tab(page, 'Todas').click();
    await search(page).fill('');
    await expect(rows(page)).toHaveCount(list.length);
  });

  test('choosing a row changes the conversation and the URL without reloading the list @FR-COM-006.5', async ({ page }) => {
    await page.goto('/communication/direct');
    const aside = page.getByRole('complementary', { name: 'Conversaciones' });
    const betoRow = rows(page).filter({ hasText: `Sobre ${beto}` });
    const anaRow = rows(page).filter({ hasText: `Sobre ${ana}` });
    await expect(betoRow).toBeVisible();
    const total = await rows(page).count();

    // Keep a handle on the row's element: a reloaded list would build new ones.
    const handle = await anaRow.elementHandle();
    await betoRow.click();
    await expect(page).toHaveURL(new RegExp(`/communication/direct/${ids.beto}$`));
    await expect(page.getByTestId('student-chip')).toContainText(`Sobre ${beto}`);
    await expect(aside).toBeVisible();
    await expect(rows(page)).toHaveCount(total);
    await expect(page.getByTestId('direct-list-skeleton')).toHaveCount(0);
    expect(await handle?.evaluate((el) => el.isConnected)).toBe(true);
    await expect(betoRow).toHaveAttribute('aria-current', 'page');

    await anaRow.click();
    await expect(page).toHaveURL(new RegExp(`/communication/direct/${ids.ana}$`));
    await expect(page.getByTestId('student-chip')).toContainText(`Sobre ${ana}`);
    await expect(rows(page)).toHaveCount(total);
    expect(await handle?.evaluate((el) => el.isConnected)).toBe(true);
    await expect(anaRow).toHaveAttribute('aria-current', 'page');
    await expect(betoRow).not.toHaveAttribute('aria-current', 'page');
  });
});

test.describe('as the teacher on a narrow screen', () => {
  test.use({ storageState: storageStatePath('teacher'), viewport: { width: 800, height: 900 } });

  test('shows the list or the conversation, one at a time @FR-COM-006.5', async ({ page }) => {
    await page.goto('/communication/direct');
    const aside = page.getByRole('complementary', { name: 'Conversaciones' });
    await expect(aside).toBeVisible();
    await expect(page.getByText('Elige una conversación')).toBeHidden();

    await rows(page).filter({ hasText: `Sobre ${beto}` }).click();
    await expect(page).toHaveURL(new RegExp(`/communication/direct/${ids.beto}$`));
    await expect(page.getByTestId('student-chip')).toContainText(`Sobre ${beto}`);
    await expect(aside).toBeHidden();

    await page.getByTestId('back-to-list').click();
    await expect(page).toHaveURL(/\/communication\/direct$/);
    await expect(aside).toBeVisible();
    await expect(page.getByTestId('student-chip')).toBeHidden();
  });
});
