import { expect, Page, test } from '@playwright/test';
import { storageStatePath } from '../support/fixtures';

/**
 * DSG-001-S02: a school's colour is never a raw large fill. The sidebar's monogram crest is painted
 * with the school's deep step, white text on it is at least 4.5:1, and the action colour reads on the
 * page. The seeded school has no colour, so the schools list the sidebar reads (GET /api/v1/me/schools)
 * is intercepted to give it the pale yellow the slice is about, with no logo so the monogram shows.
 * docs/product/slices/DSG-001-S02-school-ramp.md
 */
const RAW = '#fde047';
const RAW_RGB = [253, 224, 71];

type Rgb = number[];

/** Resolves any CSS colour (hex, var(), oklch) to sRGB through a canvas pixel. */
async function resolved(page: Page, css: string): Promise<Rgb> {
  return page.evaluate((value) => {
    const probe = document.createElement('i');
    probe.style.color = value;
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
  }, css);
}

const lum = ([r, g, b]: Rgb) => {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test.describe('Look: school crest', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('the monogram tile uses the deep step with readable text @FR-DSG-001.5 @BR-DSG-001.3', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.route(
      (url) => url.pathname === '/api/v1/me/schools',
      async (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        const response = await route.fetch();
        const schools = (await response.json()) as Record<string, unknown>[];
        await route.fulfill({
          response,
          json: schools.map((s) => ({ ...s, primaryColor: RAW, logo: null, logoUrl: null })),
        });
      },
    );

    await page.goto('/home');
    const tile = page.locator('[appSidebar] app-school-crest span').first();
    await expect(tile).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-school-brand'))).toBe(true);

    const bg = await tile.evaluate((el) => getComputedStyle(el).backgroundColor);
    const fg = await tile.evaluate((el) => getComputedStyle(el).color);
    const [tileBg, tileFg, deep] = [
      await resolved(page, bg),
      await resolved(page, fg),
      await resolved(
        page,
        await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-school-deep')),
      ),
    ];
    expect(tileBg).not.toEqual(RAW_RGB);
    expect(tileBg).toEqual(deep);
    expect(contrast(tileFg, tileBg)).toBeGreaterThanOrEqual(4.5);

    // The action colour (buttons, links) reads on the page too, although #fde047 itself would not.
    const action = await resolved(page, 'var(--color-primary)');
    expect(action).not.toEqual(RAW_RGB);
    // On the page (Paper) and on cards (white); <body> itself is transparent.
    for (const surface of ['var(--ui-surface-0)', 'var(--ui-surface-1)']) {
      expect(contrast(action, await resolved(page, surface))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
