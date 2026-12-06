import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { signIn } from './mobile-helpers';

/**
 * DSG-001-S03: an alert on Inicio is one row that opens its screen, and Todos names the child by
 * avatar. Paula's two children share Colegio E2E, so no row names the school. The several-schools case
 * (Marta) has no alerts in the fixtures, so it is covered by the unit test of Home.
 * docs/product/slices/DSG-001-S03-quiet-alerts.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const beto = `${data.relatedStudents[1]} E2E`;

test('Todos shows each alert as a row with the child’s avatar, and tapping it opens its screen @FR-DSG-001.6', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);

  const alerts = page.getByRole('region', { name: 'Requiere tu atención · Todos' });
  const rows = alerts.getByRole('button');
  await expect(rows).toHaveCount(4);

  // Avatars by family order: Ana's initials "AE" and Beto's "BE", two alerts each.
  await expect(alerts.getByTestId('child-avatar').filter({ hasText: 'AE' })).toHaveCount(2);
  await expect(alerts.getByTestId('child-avatar').filter({ hasText: 'BE' })).toHaveCount(2);
  // The row's name carries the child; both children are in one school, so no row says which.
  await expect(alerts.getByRole('button', { name: `${ana}: Tarea vencida` })).toHaveCount(1);
  await expect(alerts.getByRole('button', { name: new RegExp(`^${beto}: `) })).toHaveCount(2);
  await expect(alerts).not.toContainText(data.school);
  // No separate "Ver …" button.
  await expect(alerts.getByRole('button', { name: /^Ver / })).toHaveCount(0);
  await expect(alerts).not.toContainText(/\bVer \w/);

  await alerts.getByRole('button', { name: `${ana}: Tarea vencida` }).click();
  await expect(page).toHaveURL(/\/tareas\?child=/);
});

test('one child keeps the kind icon on a tinted tile, with no avatar, and the row opens its screen @FR-DSG-001.6', async ({
  page,
}) => {
  await signIn(page, personas.parent.email);
  await page
    .getByRole('group', { name: 'Elegir hijo' })
    .getByRole('button', { name: new RegExp(ana) })
    .click();

  const alerts = page.getByRole('region', { name: `Requiere tu atención · ${data.relatedStudents[0]}` });
  await expect(alerts.getByRole('button')).toHaveCount(2);
  await expect(alerts.getByTestId('child-avatar')).toHaveCount(0);
  await expect(alerts.locator('ui-icon.ico')).toHaveCount(2);

  await alerts.getByRole('button', { name: /^Tarea vencida/ }).click();
  await expect(page).toHaveURL(/\/tareas\?child=/);
});
