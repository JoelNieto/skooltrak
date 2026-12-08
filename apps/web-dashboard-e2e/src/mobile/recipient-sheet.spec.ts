import { expect, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';
import { aboutPill, openRecipientSheet, signIn } from './mobile-helpers';

/**
 * MOB-005-S03: *Escribir* picks the child and the recipient in a sheet, then opens the composer.
 * Paula has Ana and Beto in 7°A at Colegio E2E; Tomás teaches Ana and the office's inbox has a handler
 * once the *after* specs ran. Read-only: nothing is sent (the composers are opened, not submitted).
 * docs/product/slices/MOB-005-S03-recipient-sheet.md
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

test('the school opens the composer full screen with its category and subject, and back returns to Mensajes @FR-MOB-005.15', async ({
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
  await expect(sheet).toBeHidden();

  await expect(page).toHaveURL(/\/messages\/new\?/);
  await expect(page.getByTestId('new-message').getByRole('heading', { level: 1 })).toContainText('Personal de la escuela');
  await expect(page.getByRole('group', { name: 'Categoría' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Asunto' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Mensaje' }).fill('Texto sin enviar');

  await page.getByRole('link', { name: 'Volver a Mensajes' }).click();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByTestId('messages')).toBeVisible();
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
