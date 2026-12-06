import { expect, test } from '@playwright/test';
import { storageStatePath } from '../support/fixtures';

/**
 * DSG-001-S01: the web home's figures use tabular figures, and neither the sidebar nor the
 * home set labels in uppercase. docs/product/slices/DSG-001-S01-tuned-palette.md
 */
test.describe('Look: web home', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('stat card values are tabular and no label is uppercase @FR-DSG-001.3 @FR-DSG-001.4', async ({ page }) => {
    await page.goto('/home');
    // HOM-001-S11: the admin's figures are plain numbers in "La escuela en números", not stat cards.
    const figures = page.getByRole('region', { name: 'La escuela en números' }).locator('dd.type-num');
    await expect(figures.first()).toBeVisible();

    for (const value of await figures.all()) {
      expect(await value.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
    }

    const uppercase = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[appSidebar] *, main *'))
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return getComputedStyle(el).textTransform === 'uppercase' && box.width > 0 && box.height > 0;
        })
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
    );
    expect(uppercase).toEqual([]);
  });
});

test.describe('Look: login', () => {
  test('the login eyebrows are not uppercase @FR-DSG-001.4', async ({ page }) => {
    await page.goto('/login');
    const eyebrows = page.locator('.eyebrow, .hero-eyebrow, .or-divider');
    await expect(eyebrows.first()).toBeVisible();
    for (const el of await eyebrows.all()) {
      expect(await el.evaluate((node) => getComputedStyle(node).textTransform)).not.toBe('uppercase');
    }
  });
});
