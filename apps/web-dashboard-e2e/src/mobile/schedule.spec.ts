import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * MOB-003-S07: Horario. Paula (`parent`) has Ana in 7°A, whose group has the teacher's course in
 * Aula 7 every day of the week, early (00:00) and late (23:30). Read-only.
 * docs/product/slices/MOB-003-S07-horario.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const course = data.courses.teacherOwn.name;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;

test('Horario opens from Inicio on the chosen child and today, with the day’s classes @FR-MOB-003.8', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await page.getByTestId('schedule-link').click();

  await expect(page.getByTestId('schedule')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // The school has classes every day, so the weekend shows too, and today is chosen.
  const days = page.getByRole('group', { name: 'Elegir día' }).getByRole('button');
  await expect(days).toHaveCount(7);
  await expect(page.getByRole('group', { name: 'Elegir día' }).getByRole('button', { name: /\(hoy\)$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('schedule-day')).toContainText('hoy');
  // FR-MOB-003.20: Tareas' strip, each day with its date, all on screen.
  for (const day of await days.all()) await expect(day).toBeInViewport({ ratio: 1 });
  await expect(days.first().locator('b')).toHaveText(/^\d{1,2}$/);
  await expect(page.getByTestId('schedule-day')).toContainText(data.classGroups.related);

  const classes = page.getByRole('list', { name: 'Clases' }).getByRole('link');
  await expect(classes).toHaveCount(2);
  await expect(classes.first()).toContainText('12:00 a. m.');
  await expect(classes.first()).toContainText(course);
  await expect(classes.first()).toContainText(`${teacherName} · Aula 7`);
  await expect(classes.last()).toContainText('11:30 p. m.');
});

test('a class opens its course, and Horario is also in Más @FR-MOB-003.8', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('account-link').click();
  await page.getByTestId('account').getByTestId('schedule-link').click();
  await expect(page.getByTestId('schedule')).toBeVisible();

  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await page.getByRole('group', { name: 'Elegir día' }).getByRole('button', { name: /^Lunes/ }).click();
  await expect(page.getByTestId('schedule-day')).toContainText('Lunes');

  await page.getByRole('list', { name: 'Clases' }).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/courses\/[^/]+\/[^/?]+/);
  await expect(page.getByRole('heading', { name: course })).toBeVisible();
});

test('Horario’s back arrow returns where it was opened from, or to Inicio @FR-MOB-003.8', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('account-link').click();
  await page.getByTestId('account').getByTestId('schedule-link').click();
  await expect(page.getByTestId('schedule')).toBeVisible();
  // Choosing a child and a day doesn't add steps to go back through.
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await page.getByRole('group', { name: 'Elegir día' }).getByRole('button', { name: /^Lunes/ }).click();
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page).toHaveURL(/\/account$/);

  // Opened directly (a link, a notification), with nothing behind it in the app: back goes to Inicio.
  await navigateInApp(page, '/schedule');
  await expect(page.getByTestId('schedule')).toBeVisible();
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page).toHaveURL(/\/home$/);
});
