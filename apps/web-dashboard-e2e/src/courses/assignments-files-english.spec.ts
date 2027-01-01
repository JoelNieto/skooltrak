import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { expectEnglish, signIn, switchLanguage, token } from '../support/english-teacher';
import { data } from '../support/fixtures';

/**
 * LOC-001-S16 part 2 — creating an assignment, reviewing a submission, my files and a quiz, in English.
 * docs/product/slices/LOC-001-S16-courses-files-groups.md
 *
 * The teacher of `data.englishGradebook`. What these tests write (an assignment, a review, shares) they undo.
 */
const fx = data.englishGradebook;
const [NORA, OMAR] = fx.students;
const due = '2099-03-01T08:00';

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: 'serial' });

/** Names of this spec's own, besides those `expectEnglish` already leaves out. */
const WRITTEN = [fx.submissionFile, fx.sharedFile, fx.quiz.title, fx.quiz.question, ...fx.quiz.options, `${fx.admin.firstName} ${fx.admin.lastName}`];

/** As `expectEnglish`, with this spec's names taken out of the page first. */
async function english(page: Page, where: string, selector: string) {
  await page.evaluate(
    ([root, names]) => {
      const walker = document.createTreeWalker(document.querySelector(root as string) as Node, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode())
        for (const name of names as string[]) if (node.textContent?.includes(name)) node.textContent = node.textContent.replaceAll(name, '');
      for (const el of document.querySelectorAll('[aria-label],[title]'))
        for (const attribute of ['aria-label', 'title'])
          for (const name of names as string[]) {
            const value = el.getAttribute(attribute);
            if (value?.includes(name)) el.setAttribute(attribute, value.replaceAll(name, ''));
          }
    },
    [selector, WRITTEN] as const,
  );
  await expectEnglish(page, where, selector);
}

async function api(request: APIRequestContext, email: string) {
  return { Authorization: `Bearer ${await token(request, email)}` };
}

async function courseId(request: APIRequestContext): Promise<string> {
  const res = await request.get('/api/v1/courses', { headers: await api(request, fx.teacher.email) });
  const { data: courses } = (await res.json()) as { data: { id: string; name: string }[] };
  return (courses.find((one) => one.name === fx.course.name) as { id: string }).id;
}

test.beforeEach(async ({ page, request }) => signIn(page, request));

test('the teacher creates an assignment in English, keeping it through a language switch', async ({ page, request }) => {
  const posted: string[] = [];
  page.on('request', (sent) => {
    if (sent.method() === 'POST' && new URL(sent.url()).pathname === '/api/v1/assignments') posted.push(sent.url());
  });
  await page.goto(`/courses/${await courseId(request)}`);
  await page.getByRole('button', { name: 'New assignment' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'New assignment' })).toBeVisible();
  await expect(dialog.getByLabel(fx.group)).toBeVisible();

  await dialog.getByRole('button', { name: 'Publish assignment' }).click();
  await expect(dialog.getByText('Enter a title')).toBeVisible();
  await english(page, 'the form with what is missing', 'dialog[open]');

  await dialog.getByRole('textbox', { name: /^Title/ }).fill('Leaf journal');
  await dialog.getByText('Essay', { exact: true }).click();
  await dialog.getByLabel(fx.group).fill(due);
  await switchLanguage(page, 'es', 'app-assignment-form');
  await expect(dialog.getByRole('button', { name: 'Publicar asignación' })).toBeVisible();
  await switchLanguage(page, 'en', 'app-assignment-form');
  await expect(dialog.getByRole('textbox', { name: /^Title/ })).toHaveValue('Leaf journal');
  await expect(dialog.getByRole('radio', { name: /^Essay/ })).toBeChecked();
  await expect(dialog.getByLabel(fx.group)).toHaveValue(due);
  expect(posted).toHaveLength(0);

  const saved = page.waitForResponse(
    (res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/assignments',
  );
  await dialog.getByRole('button', { name: 'Publish assignment' }).dblclick();
  const created = (await (await saved).json()) as { id: string };
  await expect(page.getByText('Assignment published')).toBeVisible();
  expect(posted).toHaveLength(1);

  const removed = await request.delete(`/api/v1/assignments/${created.id}`, {
    headers: await api(request, fx.teacher.email),
  });
  expect(removed.ok()).toBeTruthy();
});

test('the teacher reviews a submission in English', async ({ page }) => {
  await page.goto(`/assignments/${fx.assignment.key}`);
  const review = page.locator('app-assignment-submissions-list');
  const nora = review.getByRole('row').filter({ hasText: NORA.firstName });
  await expect(nora).toContainText('Submitted');
  await expect(review.getByRole('row').filter({ hasText: OMAR.firstName })).toContainText('Pending');
  await english(page, 'the submissions', 'app-assignment-submissions-list');

  await nora.getByRole('button', { name: 'Mark as reviewed' }).click();
  await expect(nora).toContainText('Reviewed');
  await nora.getByRole('button', { name: 'Undo review' }).click();
  await expect(nora.getByRole('button', { name: 'Mark as reviewed' })).toBeVisible();
});

test('the teacher reads their files and shares one in English', async ({ page, request }) => {
  const headers = await api(request, fx.teacher.email);
  const ids: string[] = [];
  for (const email of [fx.admin.email, fx.guardian.email]) {
    const me = await request.get('/api/v1/auth/me', { headers: await api(request, email) });
    ids.push(((await me.json()) as { id: string }).id);
  }

  await page.goto('/files');
  await expect(page).toHaveTitle('Files | Skooltrak');
  await expect(page.getByRole('cell', { name: fx.sharedFile, exact: true })).toBeVisible();
  await expect(page.getByText('Can view', { exact: true })).toBeVisible();
  await english(page, 'the files shared with me', 'app-files');

  await page.getByRole('tab', { name: 'My files' }).click();
  const row = page.getByRole('row').filter({ hasText: fx.file });
  const openShare = async () => {
    await row.getByRole('button', { name: /^Actions for/ }).click();
    await page.getByRole('menuitem', { name: 'Share' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Share file' })).toBeVisible();
  };
  await openShare();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Share with').selectOption({ label: 'User' });
  for (const id of ids) {
    await dialog.getByPlaceholder('Paste an ID and add it').fill(id);
    await dialog.getByRole('button', { name: 'Add' }).click();
  }
  await dialog.getByLabel('Permission').selectOption({ label: 'Can edit' });
  await english(page, 'sharing', 'dialog[open]');
  await switchLanguage(page, 'es', 'app-file-share-form');
  await expect(dialog.getByRole('heading', { name: 'Compartir archivo' })).toBeVisible();
  await switchLanguage(page, 'en', 'app-file-share-form');
  await expect(dialog.getByRole('button', { name: /^Remove/ })).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();

  // Removing one of the two shares.
  await openShare();
  await dialog.getByLabel('Share with').selectOption({ label: 'User' });
  await dialog.getByRole('button', { name: `Remove ${fx.guardian.firstName} ${fx.guardian.lastName}` }).click();
  await dialog.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const owned = await request.get('/api/v1/files/owned', { headers });
  const { data: files } = (await owned.json()) as { data: { id: string; name: string }[] };
  const file = files.find((one) => one.name === fx.file) as { id: string };
  const undone = await request.post('/api/v1/files/share/remove', {
    headers,
    data: { fileId: file.id, targetType: 'USER', targetId: ids[0] },
  });
  expect(undone.ok()).toBeTruthy();
});

test('the teacher reads a quiz’s results, an attempt and the extra time dialog in English', async ({ page }) => {
  await page.goto('/quizzes');
  await page.getByRole('link', { name: fx.quiz.title }).click();
  await page.getByRole('tab', { name: 'Results' }).click();
  await expect(page.getByTestId('results-summary')).toBeVisible();
  await expect(page.getByTestId('results-publishing')).toContainText('When students see their results');
  await expect(page.locator('[uiSkeleton]')).toHaveCount(0);
  await english(page, 'the results', 'app-quiz-results-tab');

  await page.getByRole('button', { name: new RegExp(`to ${OMAR.firstName}`) }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
  await english(page, 'the extra time dialog', 'dialog[open]');
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('link', { name: `${NORA.firstName} ${NORA.lastName}` }).click();
  await expect(page.getByTestId('attempt-back')).toContainText('Back to results');
  await expect(page.getByTestId('attempt-score')).toContainText('Score');
  await english(page, 'one attempt', 'app-quiz-attempt');
});
