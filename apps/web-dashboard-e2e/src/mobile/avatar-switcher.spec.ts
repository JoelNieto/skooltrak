import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * DSG-001-S04: children are avatars in a row, the chosen one ringed, a dot on whoever has alerts. Paula
 * has Ana (2 alerts) and Beto in 7°A at Colegio E2E.
 * docs/product/slices/DSG-001-S04-avatar-switcher.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const beto = `${data.relatedStudents[1]} E2E`;

test.use({ viewport: { width: 375, height: 800 } });

test('the switcher is a row of avatars, all on screen, and the ring follows the choice @FR-DSG-001.7', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);

  const switcher = page.getByRole('group', { name: 'Elegir hijo' });
  const items = switcher.getByRole('button');
  await expect(items).toHaveCount(3);
  for (const item of await items.all()) {
    const box = await item.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  }

  const todos = switcher.getByRole('button', { name: /^Todos, 2 hijos$/ });
  const anaButton = switcher.getByRole('button', { name: new RegExp(ana) });
  await expect(todos).toHaveAttribute('aria-pressed', 'true');
  await expect(anaButton).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('child-detail')).toHaveCount(0);

  await anaButton.click();
  await expect(anaButton).toHaveAttribute('aria-pressed', 'true');
  await expect(todos).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('child-detail')).toHaveText(data.classGroups.related);
});

test('a child with alerts has a dot and the count in the name; the colours match Inicio’s alerts @FR-DSG-001.7', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  const switcher = page.getByRole('group', { name: 'Elegir hijo' });

  const anaButton = switcher.getByRole('button', { name: /Ana E2E, 2 alertas/ });
  await expect(anaButton).toBeVisible();
  await expect(anaButton.getByTestId('child-alert-dot')).toBeVisible();
  await expect(switcher.getByTestId('child-alert-dot')).toHaveCount(2);

  const colour = (locator: import('@playwright/test').Locator) =>
    locator.first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const alerts = page.getByRole('region', { name: 'Requiere tu atención · Todos' });
  for (const [initials, name] of [
    ['AE', ana],
    ['BE', beto],
  ]) {
    const inSwitcher = switcher.getByRole('button', { name: new RegExp(name) }).getByTestId('child-avatar');
    const inAlerts = alerts.getByTestId('child-avatar').filter({ hasText: initials });
    expect(await colour(inSwitcher)).toBe(await colour(inAlerts));
  }
});

test('Cursos shows the children without Todos and without dots @FR-DSG-001.7', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();

  const switcher = page.getByRole('group', { name: 'Elegir hijo' });
  await expect(switcher.getByRole('button')).toHaveCount(2);
  await expect(switcher.getByRole('button', { name: /Todos/ })).toHaveCount(0);
  await expect(switcher.getByTestId('child-alert-dot')).toHaveCount(0);
  await expect(switcher.getByRole('button', { name: new RegExp(`^${ana}$`) })).toBeVisible();
});
