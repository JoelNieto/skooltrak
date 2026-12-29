import { expect, Page, test } from '@playwright/test';
import { emailedLinks, emailsTo } from '../support/emails';
import { data } from '../support/fixtures';

/**
 * LOC-001-S07 — account emails in the recipient's language.
 * docs/product/slices/LOC-001-S07-account-emails.md
 *
 * Read from the file the e2e API writes its emails to. The suite's locale is `es-PA`.
 */
const fx = data.accountEmails;
test.use({ storageState: { cookies: [], origins: [] } });

/** Asks for a sign-up confirmation from the page, as a new address, and returns the email. */
async function signUpEmail(page: Page, texts: { heading: string; send: string }, tag: string) {
  // New on every run, so a retry starts from no account.
  const email = `email.signup.${tag}.${Date.now()}@skooltrak.test`;
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: texts.heading })).toBeVisible();
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: texts.send }).click();
  await expect.poll(() => emailsTo(email).length).toBe(1);
  return emailsTo(email)[0];
}

test.describe('@FR-LOC-001.11 @BR-LOC-001.4 sign-up confirmation', () => {
  test('is in Spanish when asked from the page in Spanish', async ({ page }) => {
    const mail = await signUpEmail(page, { heading: 'Crea tu Cuenta', send: 'Enviar enlace de verificación' }, 'es');
    expect(mail.subject).toBe('Confirma tu correo para crear tu cuenta');
    expect(mail.html).toContain('<html lang="es"');
  });

  test.describe('from a browser in English', () => {
    test.use({ locale: 'en-US' });

    test('is in English', async ({ page }) => {
      const mail = await signUpEmail(page, { heading: 'Create your account', send: 'Send verification link' }, 'en');
      expect(mail.subject).toBe('Confirm your email to create your account');
      expect(mail.html).toContain('<html lang="en"');
    });
  });
});

test('a new password for someone who chose English, asked from the page in Spanish, is in English @FR-LOC-001.11 @BR-LOC-001.4', async ({
  page,
}) => {
  const { email } = fx.englishReader;
  const before = emailsTo(email).length;
  await page.goto('/forgot-password');
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect.poll(() => emailsTo(email).length).toBeGreaterThan(before);

  const mail = emailsTo(email).slice(-1)[0];
  expect(mail.subject).toBe('Reset your Skooltrak password');
  expect(mail.html).toContain('<html lang="en"');
  expect(mail.html).toContain('Create new password');
});

test("a welcome email follows the organization's English default, and so does its link @FR-LOC-001.11 @BR-LOC-001.4", async ({
  page,
  request,
}) => {
  const { email } = fx.pendingInvitee;
  const before = emailsTo(email).length;
  const asked = await request.post('/api/v1/auth/create-invitation-access-link', {
    data: { email },
    headers: { 'Accept-Language': 'es' },
  });
  expect(await asked.json()).toEqual({ sent: true });
  await expect.poll(() => emailsTo(email).length).toBeGreaterThan(before);

  const mail = emailsTo(email).slice(-1)[0];
  expect(mail.subject).toBe(`Set up your account at ${fx.englishOrganization}`);
  expect(mail.html).toContain('<html lang="en"');

  await page.goto(emailedLinks(email, '/reset-password').slice(-1)[0]);
  await expect(page.getByRole('heading', { name: 'New password' })).toBeVisible();
});
