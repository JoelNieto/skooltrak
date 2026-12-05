import { expect, Page, test } from '@playwright/test';
import { data } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * DSG-001-S02: the family app follows the school's ramp. With Colegio Norte E2E (#0a7d4f) chosen, the
 * action colour (--color-primary) meets 4.5:1 on the page in light and in dark.
 * docs/product/slices/DSG-001-S02-school-ramp.md
 */
const marta = data.multiSchoolGuardian;
const [north] = marta.schools;

type Rgb = [number, number, number];

/** Resolves any CSS colour (hex, oklch, var) to sRGB by painting it on a canvas. */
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
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as [number, number, number];
  }, css);
}

const luminance = ([r, g, b]: Rgb) => {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('the family app uses the school action colour in light and dark, readable on the page @FR-DSG-001.5', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await signIn(page, marta.email);
  await page
    .getByTestId('school-picker')
    .getByRole('button', { name: new RegExp(north.school) })
    .click();
  await expect(page.getByTestId('active-school')).toContainText(north.school);

  const root = (name: string) => page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name);
  const lightAction = await root('--app-school-primary');
  const darkAction = await root('--app-school-primary-dark');
  expect(lightAction).toBe(north.primaryColor); // #0a7d4f already reads, so it is used as is

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect
      .poll(async () => (await resolved(page, 'var(--color-primary)')).join(','))
      .toBe((await resolved(page, scheme === 'light' ? lightAction : darkAction)).join(','));
    const action = await resolved(page, 'var(--color-primary)');
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const pageBg = await resolved(page, background);
    expect(contrast(action, pageBg), `${scheme}: action on page`).toBeGreaterThanOrEqual(4.5);
    const content = await resolved(page, 'var(--color-primary-content)');
    expect(contrast(content, action), `${scheme}: content on action`).toBeGreaterThanOrEqual(4.5);
  }
});
