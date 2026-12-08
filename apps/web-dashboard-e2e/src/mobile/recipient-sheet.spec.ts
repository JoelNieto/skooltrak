import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';
import { aboutPill, navigateInApp, openRecipientSheet, signIn } from './mobile-helpers';

/**
 * MOB-005-S03: *Escribir* picks the child and the recipient in a sheet; COM-006-S06: the first message
 * is then written in the same sheet (the full-screen /messages/new composer is retired).
 * Paula has Ana and Beto in 7°A at Colegio E2E; Tomás teaches Ana and the office's inbox has a handler
 * once the *after* specs ran. Read-only: nothing is sent (the sheet is filled in, not submitted).
 * docs/product/slices/MOB-005-S03-recipient-sheet.md, docs/product/slices/COM-006-S06-phone-sheet-message.md
 */
const ana = data.relatedStudents[0];
const beto = data.relatedStudents[1];
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;

test.use({ viewport: { width: 375, height: 800 } });

async function mensajes(page: import('@playwright/test').Page) {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  await expect(page.getByTestId('messages')).toBeVisible();
}

test('Escribir opens a sheet "Nuevo mensaje" with a Sobre pill per child, starting on one, 44 points tall @FR-MOB-005.10 @FR-MOB-005.11', async ({
  page,
}) => {
  await mensajes(page);
  await page.getByTestId('write').click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo mensaje' });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/messages$/);

  const pills = sheet.getByRole('group', { name: 'Sobre' }).getByRole('button');
  await expect(pills).toHaveCount(2);
  await expect(aboutPill(sheet, ana)).toBeVisible();
  await expect(aboutPill(sheet, beto)).toBeVisible();
  await expect(sheet.getByRole('group', { name: 'Sobre' }).getByRole('button', { pressed: true })).toHaveCount(1);
  for (const box of await Promise.all([aboutPill(sheet, ana).boundingBox(), aboutPill(sheet, beto).boundingBox()])) {
    expect(box?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);
  }
  // Under the pills: the chosen child's group and school.
  await expect(sheet.getByTestId('recipient-child-detail')).toContainText(data.classGroups.related);
});

test('the recipients are Docentes de the group, with what they teach, and one choice enables the button @FR-MOB-005.12 @FR-MOB-005.14', async ({
  page,
}) => {
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  await aboutPill(sheet, ana).click();
  await expect(sheet.getByText(`Docentes de ${data.classGroups.related}`)).toBeVisible();

  const tomas = sheet.getByRole('radio', { name: new RegExp(`^${teacherName}`) });
  await expect(tomas).toContainText(data.courses.teacherOwn.name);
  expect((await tomas.boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);

  const write = sheet.getByTestId('recipient-confirm');
  await expect(write).toBeDisabled();
  await tomas.click();
  await expect(tomas).toHaveAttribute('aria-checked', 'true');
  await expect(write).toBeEnabled();
  await expect(write).toHaveText(`Escribir a ${teacherName}`);
  expect((await write.boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);

  // By keyboard too: Space chooses the row it is on.
  await tomas.focus();
  await page.keyboard.press('Space');
  await expect(tomas).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByRole('radio', { checked: true })).toHaveCount(1);
});

test('another child reloads the recipients under their pill @FR-MOB-005.11', async ({ page }) => {
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  await aboutPill(sheet, ana).click();
  await sheet.getByRole('radio', { name: new RegExp(`^${teacherName}`) }).click();
  await expect(sheet.getByTestId('recipient-confirm')).toBeEnabled();

  await aboutPill(sheet, beto).click();
  await expect(aboutPill(sheet, beto)).toHaveAttribute('aria-pressed', 'true');
  await expect(aboutPill(sheet, ana)).toHaveAttribute('aria-pressed', 'false');
  // Their list loads (or says there is nobody).
  await expect(sheet.getByRole('radio').first().or(sheet.getByTestId('recipient-empty'))).toBeVisible();
});

test('with few recipients there is no search @FR-MOB-005.13', async ({ page }) => {
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  // The filter itself (over eight recipients, ignoring accents) is covered in the pattern's stories and unit tests.
  await expect(sheet.getByRole('radio').first()).toBeVisible();
  expect(await sheet.getByRole('radio').count()).toBeLessThanOrEqual(8);
  await expect(sheet.getByRole('searchbox', { name: 'Buscar docente o materia' })).toHaveCount(0);
});

test('closing the sheet by Cerrar, the backdrop or Escape sends and opens nothing @FR-MOB-005.10', async ({ page }) => {
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  await sheet.getByRole('radio').first().click();
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByTestId('write')).toBeFocused();

  const again = await openRecipientSheet(page);
  // The choice doesn't survive closing.
  await expect(again.getByTestId('recipient-confirm')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(again).toBeHidden();
  await expect(page).toHaveURL(/\/messages$/);
});

test('the school is written to in the sheet, with its category and subject; Cambiar returns to the list @FR-MOB-005.15 @FR-COM-006.13 @BR-COM-006.7', async ({
  page,
}) => {
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  await aboutPill(sheet, ana).click();
  const office = sheet.getByRole('radio', { name: /^Personal de la escuela/ });
  // The office's inbox appears once it has a handler (the compose spec adds one when it runs).
  test.skip((await office.count()) === 0, 'the school’s inbox has no handler yet');
  await expect(office).toContainText('Pagos, documentos, horarios, transporte…');
  await office.click();
  await sheet.getByRole('button', { name: 'Escribir a la escuela' }).click();

  // Still the sheet, on Mensajes: the list folded to "Para · …", the message fields and Enviar.
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(sheet.getByTestId('recipient-para')).toContainText('Para');
  await expect(sheet.getByTestId('recipient-para-name')).toContainText('Personal de la escuela');
  await expect(sheet.getByRole('radio', { name: /^Personal de la escuela/ })).toHaveCount(0);
  await expect(sheet.getByRole('radiogroup', { name: 'Categoría' })).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Asunto' })).toBeVisible();
  await expect(sheet.getByText('Te responde el personal de la escuela.')).toBeVisible();
  const message = sheet.getByRole('textbox', { name: 'Mensaje' });
  await message.fill('Texto sin enviar');
  const send = sheet.getByTestId('recipient-send');
  await expect(send).toHaveText('Enviar');
  await expect(send).toBeDisabled(); // no category or subject yet
  expect((await send.boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);
  await sheet.getByRole('radiogroup', { name: 'Categoría' }).getByRole('radio').first().click();
  await sheet.getByRole('textbox', { name: 'Asunto' }).fill('Constancia de estudios');
  await expect(send).toBeEnabled();

  // Cambiar goes back to the list with the school chosen; writing again finds the text.
  const change = sheet.getByRole('button', { name: 'Cambiar' });
  expect((await change.boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);
  await change.click();
  await expect(sheet.getByRole('radio', { name: /^Personal de la escuela/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Escribir a la escuela' }).click();
  await expect(message).toHaveValue('Texto sin enviar');
  await expect(sheet.getByRole('textbox', { name: 'Asunto' })).toHaveValue('Constancia de estudios');
  await expect(page).toHaveURL(/\/messages$/);
});

test('the retired /messages/new address opens Mensajes with the sheet @BR-COM-006.7', async ({ page }) => {
  await mensajes(page);
  await navigateInApp(page, '/messages/new');
  const sheet = page.getByRole('dialog', { name: 'Nuevo mensaje' });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByTestId('messages')).toBeVisible();
  // The full-screen composer is gone: arriving there shows the recipient list in the sheet over
  // Mensajes (the tab bar stays under it), with no message box until a recipient is chosen.
  await expect(page.getByTestId('new-message')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Mensaje' })).toHaveCount(0);
  await expect(sheet.getByTestId('recipient-confirm')).toBeDisabled();
});

test('without a connection the sheet still opens, with the button off and why @FR-MOB-005.16', async ({ page, context }) => {
  await mensajes(page);
  // Load the lists while online, so they are saved.
  const first = await openRecipientSheet(page);
  await aboutPill(first, ana).click();
  await expect(first.getByRole('radio').first()).toBeVisible();
  await first.getByRole('button', { name: 'Cerrar' }).click();
  await expect(first).toBeHidden();

  await context.setOffline(true);
  const sheet = await openRecipientSheet(page);
  await expect(sheet.getByRole('radio').first()).toBeVisible();
  await sheet.getByRole('radio').first().click();
  await expect(sheet.getByTestId('recipient-confirm')).toBeDisabled();
  await expect(sheet.getByTestId('recipient-offline')).toHaveText('Sin conexión: podrás hacerlo cuando vuelvas a tener señal.');
  await context.setOffline(false);
});
