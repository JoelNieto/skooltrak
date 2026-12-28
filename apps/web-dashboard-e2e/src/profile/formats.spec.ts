import { expect, Page, test } from '@playwright/test';
import { storageStatePath } from '../support/fixtures';

/**
 * LOC-001-S03 — dates and money follow the chosen language without a reload.
 * docs/product/slices/LOC-001-S03-shared-components-and-formats.md
 *
 * The save of the choice is answered here and never reaches the account, so these tests change no data that
 * another spec reads. The pages are only read, and are reached inside the app, without loading them again.
 */
test.use({ storageState: storageStatePath('admin') });

async function answerTheSave(page: Page) {
  await page.route('**/api/v1/auth/me/language', (route) => {
    const { language } = route.request().postDataJSON() as { language: 'es' | 'en' };
    return route.fulfill({ json: { language, organizationLanguage: 'es', effectiveLanguage: language } });
  });
}

/** Moves inside the single-page app, as a link would. */
async function visit(page: Page, path: string) {
  await page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function choose(page: Page, language: 'English' | 'Español') {
  await visit(page, '/profile');
  await page.getByRole('button', { name: language, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', language === 'English' ? 'en' : 'es');
}

/** Neither the document nor the content area scrolls sideways; a wide table scrolls inside its panel. */
async function expectNoSideScroll(page: Page) {
  const overflows = await page.evaluate(() =>
    [document.documentElement, document.querySelector('main')].map((el) => (el ? el.scrollWidth - el.clientWidth : 0)),
  );
  expect(Math.max(...overflows)).toBeLessThanOrEqual(0);
}

const SPANISH_DATE = /\d{1,2} \p{L}{3,4} \d{4}/u;
const US_DATE = /[A-Z][a-z]{2} \d{1,2}, \d{4}/;
const AMOUNT = /\$\d[\d,]*\.\d{2}/;

for (const width of [390, 1280]) {
  test(`a list and the family accounts follow the language at ${width}px @FR-LOC-001.7 @FR-LOC-001.8`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await answerTheSave(page);
    await page.goto('/profile');
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));
    const firstSubject = page.getByRole('main').locator('tbody tr').first();
    const firstAccount = page.getByTestId('account-row').first();

    await choose(page, 'English');
    await visit(page, '/admin/subjects');
    await expect(firstSubject).toContainText(US_DATE);
    await expectNoSideScroll(page);
    await visit(page, '/financial-module/accounts');
    await expect(firstAccount).toContainText(AMOUNT);
    await expectNoSideScroll(page);

    await choose(page, 'Español');
    await visit(page, '/admin/subjects');
    await expect(firstSubject).toContainText(SPANISH_DATE);
    await expectNoSideScroll(page);
    await visit(page, '/financial-module/accounts');
    await expect(firstAccount).toContainText(AMOUNT);
    await expectNoSideScroll(page);

    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  });
}
