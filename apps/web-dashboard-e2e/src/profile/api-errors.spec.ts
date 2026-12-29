import { expect, Page, test } from '@playwright/test';
import { storageStatePath } from '../support/fixtures';

/**
 * LOC-001-S04 — API errors in the reader's language.
 * docs/product/slices/LOC-001-S04-api-errors.md
 *
 * A guardian types an enrollment code that doesn't exist. Nothing is saved: the English screen comes from
 * answering `/auth/me` with that language, so no account changes its choice.
 */
const ME = '**/api/v1/auth/me';

const LABELS = {
  es: { addChild: 'Agregar hijo', code: 'Código de matrícula', link: 'Vincular' },
  en: { addChild: 'Add child', code: 'Enrollment code', link: 'Link' },
};

async function typeWrongCode(page: Page, language: keyof typeof LABELS) {
  const labels = LABELS[language];
  await page.goto('/parent/portal');
  await page.getByRole('button', { name: labels.addChild }).click();
  await page.getByPlaceholder(labels.code).fill('NOEXISTE');
  const answered = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/link-child'));
  await page.getByRole('button', { name: labels.link, exact: true }).click();
  const response = await answered;
  expect(response.status()).toBe(400);
  return response.request().headers()['accept-language'];
}

test.describe('API errors in my language (LOC-001-S04)', () => {
  // The browser asks for English on its own; only the language on screen counts.
  test.use({ storageState: storageStatePath('parent'), locale: 'en-US' });

  test('reads Spanish on a Spanish screen, in a browser set to English @FR-LOC-001.9', async ({ page }) => {
    expect(await typeWrongCode(page, 'es')).toBe('es');

    await expect(page.getByText('Código de matrícula inválido')).toBeVisible();
  });

  test('reads English on an English screen @FR-LOC-001.9', async ({ page }) => {
    await page.route(ME, async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), language: 'en', effectiveLanguage: 'en' },
      });
    });
    await page.goto('/parent/portal');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    expect(await typeWrongCode(page, 'en')).toBe('en');

    await expect(page.getByText('Invalid enrollment code')).toBeVisible();
  });
});
