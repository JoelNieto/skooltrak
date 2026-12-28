import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { aboutPill, signIn, chooseChild } from './mobile-helpers';

/**
 * MOB-003-S11: teachers have initials, the course's teacher card offers Escribir, and a conversation
 * fills the screen. Read-only: nothing is sent.
 * docs/product/slices/MOB-003-S11-personas-y-conversaciones.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const subject = data.subjects.teacherOwn;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const initials = `${personas.teacher.firstName[0]}${personas.teacher.lastName[0]}`.toUpperCase();

test('a course’s teacher has initials and Escribir opens the recipient sheet on the child and the teacher @FR-MOB-003.18 @FR-MOB-005.10', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await page.getByTestId('courses-tab').click();
  await chooseChild(page, new RegExp(ana));
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject }).click();
  await expect(page.getByTestId('course-detail')).toBeVisible();

  await expect(page.getByTestId('teacher-avatar')).toHaveText(initials);
  await page.getByTestId('course-write').click();
  // FR-MOB-005.10: the sheet opens with Ana and the teacher already chosen (nothing is sent).
  const sheet = page.getByRole('dialog', { name: 'Nuevo mensaje' });
  await expect(sheet).toBeVisible();
  await expect(aboutPill(sheet, data.relatedStudents[0])).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByRole('radio', { name: new RegExp(`^${teacherName}`) })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByRole('button', { name: `Escribir a ${teacherName}` })).toBeEnabled();
});

test('a conversation fills the screen, and the tabs come back on the list @FR-MOB-003.18 @FR-MOB-001.20', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await page.getByTestId('messages-tab').click();
  const list = page.getByRole('list', { name: 'Conversaciones' });
  await list.locator('a[data-kind="direct"]').first().click();
  await expect(page).toHaveURL(/\/messages\/direct\//);
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toHaveCount(0);
  // FR-MOB-001.20: it slid down out of view and can't be reached.
  const tabs = page.locator('nav.tabs');
  await expect(tabs).toHaveAttribute('inert');
  expect(await tabs.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix\(1, 0, 0, 1, 0, \d/);
  // FR-MOB-003.23: the floating bar leaves the screen altogether, not just its own height.
  await expect.poll(() => tabs.evaluate((el) => el.getBoundingClientRect().top - window.innerHeight)).toBeGreaterThanOrEqual(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toBeVisible();
  await expect(page.locator('nav.tabs')).not.toHaveAttribute('inert', /.*/);
});
