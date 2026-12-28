import { expect, Page, test } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { E2E_EMAIL_FILE } from '../../scripts/e2e-env';
import { data } from '../support/fixtures';

/** The signed-out pages: forgot-password and the pending-invitation step of register. */
test.use({ storageState: { cookies: [], origins: [] } });

// Each set-password email replaces the invitee's previous link and these tests count the emails, so one at a time.
test.describe.configure({ mode: 'default' });

const { email: invitee } = data.pendingInvitee;

/** The set-password links emailed to an address. */
function setPasswordLinks(address: string): string[] {
  if (!existsSync(E2E_EMAIL_FILE)) return [];
  return readFileSync(E2E_EMAIL_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { to: string; html: string })
    .filter((m) => m.to === address)
    .flatMap((m) => m.html.match(/https?:\/\/[^"'<\s]+\/reset-password\?token=[^"'<\s]+/)?.[0] ?? [])
    .map((link) => link.replace(/&amp;/g, '&'));
}

async function askForResetLink(page: Page, email: string) {
  await page.goto('/forgot-password');
  await page.getByRole('textbox').fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
}

test('forgot-password shows the same text for an existing and an unknown email', async ({ page }) => {
  for (const email of [invitee, 'sin.cuenta.e2e@skooltrak.test']) {
    await askForResetLink(page, email);
    await expect(
      page.getByText(`Si hay una cuenta con ${email}, te enviamos un enlace para restablecer tu contraseña.`),
    ).toBeVisible();
  }
});

test('register emails the set-password link for a pending invitation and stays on the page', async ({ page }) => {
  const before = setPasswordLinks(invitee).length;

  await page.goto('/register');
  await page.getByRole('textbox').fill(invitee);
  await page.getByRole('button', { name: 'Enviar enlace de verificación' }).click();

  await expect(page.getByRole('heading', { name: 'Invitación pendiente' })).toBeVisible();
  await expect(page.getByText(`Te enviamos un enlace a ${invitee} para configurar tu cuenta.`)).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);

  await expect.poll(() => setPasswordLinks(invitee).length).toBeGreaterThan(before);
  const [link] = setPasswordLinks(invitee)
    .slice(-1)
    .map((url) => new URL(url));
  await page.goto(`${link.pathname}${link.search}`);
  await expect(page.getByRole('heading', { name: 'Nueva contraseña' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar nueva contraseña' })).toBeVisible();
});

test('an invalid set-password link offers a new one by email to a signed-out person', async ({ page }) => {
  const before = setPasswordLinks(invitee).length;

  await page.goto(`/reset-password?token=no-such-token&email=${encodeURIComponent(invitee)}`);
  await page.getByPlaceholder('Mínimo 8 caracteres').fill('Secreta.e2e.123');
  await page.getByPlaceholder('Repite la nueva contraseña').fill('Secreta.e2e.123');
  await page.getByRole('button', { name: 'Guardar nueva contraseña' }).click();

  await expect(page.getByText('El enlace es inválido o ha expirado. Solicita uno nuevo.')).toBeVisible();
  await page.getByRole('button', { name: 'Reenviar invitación' }).click();

  // The page and the toast both say it.
  await expect(
    page
      .getByText('Si hay una invitación pendiente para este correo, te enviamos un enlace nuevo. Revisa tu correo.')
      .first(),
  ).toBeVisible();

  await expect.poll(() => setPasswordLinks(invitee).length).toBeGreaterThan(before);
});
