import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { navigateInApp, signIn } from './mobile-helpers';

/**
 * MOB-003-S06: offline reading. Paula loads Mensajes, her conversation with Tomás about Ana and
 * Ana's Horario; the connection drops; what she loaded stays readable, a banner says so, and the
 * message box is read-only. Opening the app without a connection (the session kept on the phone) is
 * covered by the unit tests: a browser can't load the app's files offline, the phone can.
 * docs/product/slices/MOB-003-S06-offline.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const course = data.courses.teacherOwn.name;

test('what Paula loaded stays readable offline, read-only, with a banner @FR-MOB-003.11', async ({ page, context }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);

  // Load the screens while online.
  await page.getByTestId('messages-tab').click();
  const conversation = page
    .getByRole('list', { name: 'Conversaciones' })
    .getByRole('listitem')
    .filter({ hasText: `Sobre ${ana}` })
    .filter({ hasText: teacherName });
  await conversation.click();
  const bubbles = page.getByRole('log', { name: 'Mensajes' }).locator('lib-message-bubble');
  await expect(bubbles.first()).toBeVisible();
  const conversationUrl = new URL(page.url()).pathname;
  await navigateInApp(page, '/home');
  await page.getByRole('group', { name: 'Elegir hijo' }).getByRole('button', { name: new RegExp(ana) }).click();
  await page.getByTestId('schedule-link').click();
  await expect(page.getByRole('list', { name: 'Clases' }).getByRole('link').first()).toContainText(course);
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);

  await context.setOffline(true);
  await expect(page.getByTestId('offline-banner')).toHaveText(/Sin conexión/);

  await navigateInApp(page, '/messages');
  await expect(conversation).toBeVisible();
  await expect(page.getByTestId('offline-banner')).toHaveText(/Sin conexión · actualizado hace (un momento|\d+ min)/);

  await navigateInApp(page, conversationUrl);
  await expect(bubbles.first()).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Mensaje' })).not.toBeEditable();
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  await expect(page.getByTestId('offline-note')).toContainText('Sin conexión');

  await navigateInApp(page, '/schedule');
  await expect(page.getByRole('list', { name: 'Clases' }).getByRole('link').first()).toContainText(course);

  await context.setOffline(false);
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);
});
