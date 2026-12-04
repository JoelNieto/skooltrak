import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * MOB-003-S14: Más is the family's menu. Read-only: nothing is sent.
 * docs/product/slices/MOB-003-S14-mas.md
 */
const beto = `${data.relatedStudents[1]} E2E`;

test('Más opens Tareas and Horario on Inicio’s child, and Notificaciones @FR-MOB-003.21', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  // Inicio remembers Beto.
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(beto) }).click();
  await expect(page.getByTestId('schedule-link')).toBeVisible();

  const openMas = async () => {
    await page.getByTestId('account-link').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Más' })).toBeVisible();
  };
  await openMas();
  const menu = page.getByRole('navigation', { name: 'Pantallas' });
  await expect(menu.getByRole('link')).toHaveText([/Tareas/, /Horario de clases/, /Notificaciones/]);
  await expect(page.getByTestId('account')).toContainText(personas.parent.email);

  await menu.getByRole('link', { name: 'Tareas' }).click();
  await expect(page.getByTestId('week-range')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(beto) })).toHaveAttribute('aria-pressed', 'true');

  await openMas();
  await menu.getByRole('link', { name: 'Horario de clases' }).click();
  await expect(page).toHaveURL(/\/schedule/);
  await expect(page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(beto) })).toHaveAttribute('aria-pressed', 'true');

  await openMas();
  await menu.getByRole('link', { name: /^Notificaciones/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeVisible();
});

test('Tareas’ back arrow returns where it was opened from, or to Cursos @FR-MOB-003.16', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('account-link').click();
  await page.getByRole('navigation', { name: 'Pantallas' }).getByRole('link', { name: 'Tareas' }).click();
  await expect(page.getByTestId('week-range')).toBeVisible();
  // Moving a week doesn't add steps to go back through.
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  await page.getByTestId('tareas-back').click();
  await expect(page).toHaveURL(/\/account$/);

  // Opened directly, with nothing behind it in the app: back goes to Cursos.
  await navigateInApp(page, '/tareas');
  await expect(page.getByTestId('week-range')).toBeVisible();
  await page.getByTestId('tareas-back').click();
  await expect(page).toHaveURL(/\/courses$/);
});
