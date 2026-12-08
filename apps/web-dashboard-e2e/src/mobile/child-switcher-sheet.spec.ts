import { expect, Locator, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';
import { chooseChild, childPill, openChildSwitcher, signIn } from './mobile-helpers';

/**
 * MOB-005-S02: the child switcher is a pill in the header that opens a bottom sheet (it replaced
 * DSG-001-S04's avatar row). Paula has Ana (2 alerts) and Beto, both with alerts, in 7°A at Colegio E2E.
 * docs/product/slices/MOB-005-S02-child-switcher-sheet.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const beto = `${data.relatedStudents[1]} E2E`;

test.use({ viewport: { width: 375, height: 800 } });

test('the header has one pill with the choice; it opens a sheet with Todos and every child @FR-MOB-005.6 @FR-MOB-005.7', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);

  await expect(childPill(page)).toHaveCount(1);
  await expect(childPill(page)).toContainText('Todos los hijos');
  // One school: the header already names it, so there is no school line by the pill.
  await expect(page.getByTestId('child-detail')).toHaveCount(0);
  // The 44-point target of MOB-001-S06.
  expect((await childPill(page).boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);

  const sheet = await openChildSwitcher(page);
  await expect(sheet.getByRole('heading', { name: 'Ver información de' })).toBeVisible();
  const rows = sheet.getByRole('radio');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAccessibleName(/^Todos los hijos, 2 hijos, \d+ alertas$/);
  await expect(rows.nth(0)).toHaveAttribute('aria-checked', 'true');
  // One school: no school headings.
  await expect(sheet.getByTestId('switcher-school')).toHaveCount(0);
  // The full name, group, school and count, in words (a child without alerts reads "Al día": unit-tested).
  await expect(rows.nth(1)).toHaveAccessibleName(new RegExp(`^${ana}, ${data.classGroups.related}, .+, 2 alertas$`));
  await expect(rows.nth(2)).toHaveAccessibleName(new RegExp(`^${beto}, .+, \\d+ alertas?$`));
});

test('choosing a child closes the sheet, reloads the screen, and the pill follows @FR-MOB-005.8', async ({ page }) => {
  await signIn(page, personas.parent.email);
  const sheet = await openChildSwitcher(page);
  await sheet.getByRole('radio', { name: new RegExp(`^${ana}`) }).click();
  await expect(sheet).toBeHidden();
  await expect(childPill(page)).toContainText(ana.split(' ')[0]);
  await expect(page.getByTestId('schedule-link')).toBeVisible();
  // Focus is back on the pill, and the choice is ticked next time.
  await expect(childPill(page)).toBeFocused();
  const again = await openChildSwitcher(page);
  await expect(again.getByRole('radio', { name: new RegExp(`^${ana}`) })).toHaveAttribute('aria-checked', 'true');
});

test('closing the sheet without choosing keeps the choice, by Escape, the backdrop and "Cerrar" @FR-MOB-005.8', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await chooseChild(page, new RegExp(`^${beto}`));
  await expect(childPill(page)).toContainText(beto.split(' ')[0]);

  let sheet = await openChildSwitcher(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(childPill(page)).toBeFocused();

  sheet = await openChildSwitcher(page);
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(sheet).toBeHidden();

  sheet = await openChildSwitcher(page);
  await page.mouse.click(187, 20); // the dimmed page above the sheet
  await expect(sheet).toBeHidden();
  await expect(childPill(page)).toContainText(beto.split(' ')[0]);
});

test('the pill has a dot, said in words, while another child has alerts, only on Inicio @FR-MOB-005.6 @BR-MOB-005.2', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await chooseChild(page, new RegExp(`^${beto}`)); // Ana has the alerts
  await expect(childPill(page)).toHaveAccessibleName(/hay alertas en otros hijos/);

  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();
  await expect(childPill(page)).not.toHaveAccessibleName(/hay alertas/);
});

test('the colours match Inicio’s alerts @FR-MOB-005.7', async ({ page }) => {
  await signIn(page, personas.parent.email);
  const colour = (locator: Locator) => locator.first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const sheet = await openChildSwitcher(page);
  const inSheet = new Map<string, string>();
  for (const [initials, name] of [
    ['AE', ana],
    ['BE', beto],
  ]) {
    inSheet.set(initials, await colour(sheet.getByRole('radio', { name: new RegExp(`^${name}`) }).locator('ui-avatar')));
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  const alerts = page.getByRole('region', { name: 'Requiere tu atención · Todos' });
  for (const [initials, expected] of inSheet) {
    expect(await colour(alerts.getByTestId('child-avatar').filter({ hasText: initials }).locator('ui-avatar'))).toBe(expected);
  }
});

test('Cursos has no Todos and no counts @FR-MOB-005.7 @BR-MOB-005.2', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();

  const sheet = await openChildSwitcher(page);
  await expect(sheet.getByRole('radio')).toHaveCount(2);
  await expect(sheet.getByRole('radio', { name: /Todos/ })).toHaveCount(0);
  await expect(sheet.getByTestId('switcher-count')).toHaveCount(0);
  await expect(sheet.getByRole('radio', { name: new RegExp(`^${ana}`) })).toBeVisible();
});

test('a guardian with several schools sees the children grouped by school @FR-MOB-005.7 @BR-MOB-005.3', async ({ page }) => {
  const marta = data.multiSchoolGuardian;
  await signIn(page, marta.email);
  await expect(page).toHaveURL(/\/schools$/);
  await page.getByTestId('school-picker').getByRole('button', { name: new RegExp(marta.schools[0].school) }).click();
  await expect(page).toHaveURL(/\/home$/);

  // BR-MOB-005.3: nothing on Todos; once a child is chosen, a visible line by the pill names their school.
  await expect(page.getByTestId('child-detail')).toHaveCount(0);
  await chooseChild(page, new RegExp(`${marta.schools[0].child} ${marta.lastName}`));
  await expect(page.getByTestId('child-detail')).toBeVisible();
  await expect(page.getByTestId('child-detail')).toContainText(marta.schools[0].school);

  const sheet = await openChildSwitcher(page);
  await expect(sheet.getByTestId('switcher-school')).toHaveText(marta.schools.map((s) => new RegExp(s.school)));
  await expect(sheet.getByRole('radio', { name: /^Todos los hijos/ })).toHaveAccessibleName(
    new RegExp(`${marta.schools.length} escuelas`),
  );
});
