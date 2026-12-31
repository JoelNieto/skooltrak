import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * LOC-001-S13 — family finances, checkout and receipt in English.
 * docs/product/slices/LOC-001-S13-family-finances.md
 *
 * The people (`data.englishFinances`) are this spec's own, in an organization of their own, with the charges and
 * receipts `prepare-db.ts` gives them: R-000001 a bank transfer, R-000002 a card payment, R-000003 voided.
 */
test.describe.configure({ mode: 'serial' });

const fx = data.englishFinances;
const { pending, overdue, partial, paid } = fx.charges;
const nextYear = String(new Date().getFullYear() + 1).slice(-2);

type Persona = 'guardian' | 'admin';

async function signIn(page: Page, request: APIRequestContext, persona: Persona): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { email: fx[persona].email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  const { accessToken } = (await res.json()) as { accessToken: string };
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
  return accessToken;
}

/** The id of a receipt, by its number. */
async function receiptId(page: Page, request: APIRequestContext, number: string): Promise<string> {
  const token = await page.evaluate(() => localStorage.getItem('access_token'));
  const res = await request.get('/api/v1/finance/me/accounts', { headers: { Authorization: `Bearer ${token}` } });
  const [account] = (await res.json()) as { payments: { id: string; receiptNumber: string }[] }[];
  return account.payments.find((p) => p.receiptNumber === number)?.id as string;
}

/** Words of these screens in Spanish; what people wrote is taken out of the text first. */
const SPANISH =
  /[¿¡]|\b(inicio|cuenta|estado|recibo|pagos?|pagar|pagad[ao]|pendiente|vencid[ao]|vence|venció|tarjeta|transferencia|saldo|anulad[ao]|anular|imprimir|colegio|estudiante|concepto|cargos?|monto|fecha|método|referencia|nota|registrado|reembolso|motivo|volver|total a|debe|nombre|número|vencimiento|rechazada|reintentar|seleccionar|cerrar|de|por|la|el|con|sin)\b/i;
const WRITTEN = [
  fx.organization,
  fx.school,
  ...Object.values(fx.charges).map((c) => c.description),
  fx.offline.note,
  fx.offline.reference,
  fx.voidReason,
];

/** Everything a person or a screen reader gets from the page, without what people wrote. */
async function expectEnglish(page: Page, where: string, area = 'body'): Promise<void> {
  let text = await page.evaluate((selector) => {
    const root = document.querySelector(selector) as HTMLElement;
    const labels = [...root.querySelectorAll('[aria-label],[placeholder],[title],[alt]')].filter((el) => el.checkVisibility()).flatMap((el) =>
      ['aria-label', 'placeholder', 'title', 'alt'].map((name) => el.getAttribute(name) ?? ''),
    );
    return [document.title, root.innerText, ...labels].join('\n');
  }, area);
  for (const written of WRITTEN) text = text.replace(new RegExp(written.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '');
  expect(
    text.split('\n').filter((line) => SPANISH.test(line)),
    `Spanish on ${where}`,
  ).toEqual([]);
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function check(page: Page, title: string, area = 'body'): Promise<void> {
  await expect(page).toHaveTitle(`${title} | Skooltrak`);
  expect(await overflow(page), `${title} overflows`).toBeLessThanOrEqual(0);
  await expectEnglish(page, title, area);
}

/** As the reader's language changing under an open screen (the app has no switch on these pages). */
async function switchLanguage(page: Page, screen: string, language: 'es' | 'en'): Promise<void> {
  await page.evaluate(
    async ([selector, to]) => {
      const ng = (window as unknown as { ng: { getComponent(el: Element): unknown } }).ng;
      const { i18n } = ng.getComponent(document.querySelector(selector) as Element) as {
        i18n: { load(l: string): Promise<boolean>; activate(l: string): void };
      };
      await i18n.load(to);
      i18n.activate(to);
    },
    [screen, language] as const,
  );
}

/** Requests that would change something. */
function writes(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) sent.push(`${r.method()} ${r.url()}`);
  });
  return sent;
}

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const amountOf = (page: Page, description: string) => page.getByLabel(`Amount to pay for ${description}`);
const setAmount = async (page: Page, description: string, value: string) => {
  await amountOf(page, description).fill(value);
  await amountOf(page, description).blur();
};
const payButton = (page: Page) => page.locator('form button[type="submit"]');

async function fillCard(page: Page, number: string): Promise<void> {
  await field(page, 'Name on card').fill('Grace Payer');
  await field(page, 'Card number').fill(number);
  await field(page, 'Expiry date (MM/YY)').fill(`12/${nextYear}`);
  await field(page, 'CVV').fill('123');
}

async function openPay(page: Page): Promise<void> {
  await page.goto('/parent/finances');
  await page.getByLabel(`Select ${overdue.description}`).check();
  await page.getByLabel(`Select ${pending.description}`).check();
  await page.getByTestId('pay-bar').getByRole('button', { name: 'Pay (2) · $250.00' }).click();
  await expect(page.getByTestId('pay-line')).toHaveCount(2);
}

test('the statement reads in English, with what people wrote as written @FR-LOC-001.7 @BR-LOC-001.8', async ({
  page,
  request,
}) => {
  await signIn(page, request, 'guardian');
  await page.goto('/parent/finances');

  await expect(page.getByTestId('parent-due')).toHaveText('$300.00');
  await expect(page.getByTestId('parent-charge').filter({ hasText: overdue.description })).toContainText('Overdue');
  await expect(page.getByTestId('parent-charge').filter({ hasText: partial.description })).toContainText('Partly paid');
  await expect(page.getByTestId('parent-charge').filter({ hasText: pending.description })).toContainText('Pending');
  await expect(page.getByTestId('parent-charge').filter({ hasText: paid.description })).toContainText('Paid');
  await expect(page.getByTestId('parent-payment')).toHaveCount(3);
  await check(page, 'Account statement');
});

test('the payment page refuses bad amounts and a declined card in English @FR-LOC-001.9', async ({ page, request }) => {
  await signIn(page, request, 'guardian');
  await openPay(page);
  await check(page, 'Pay');

  await setAmount(page, overdue.description, '0');
  await expect(page.getByRole('alert')).toHaveText('Each amount must be more than zero');
  await setAmount(page, overdue.description, '150');

  await payButton(page).click();
  await expect(page.getByTestId('pay-error')).toHaveText('Enter the name on the card');

  await fillCard(page, '4000 0000 0000 0002');
  await payButton(page).click();
  await expect(page.getByTestId('pay-error')).toHaveText('Card declined');
  await check(page, 'Pay');
});

test('a language switch keeps what was typed and sends nothing @FR-LOC-001.7', async ({ page, request }) => {
  await signIn(page, request, 'guardian');
  await openPay(page);
  await setAmount(page, overdue.description, '45.50');
  await fillCard(page, '4242 4242 4242 4242');
  const sent = writes(page);

  await switchLanguage(page, 'app-parent-pay', 'es');
  await expect(page).toHaveTitle('Pagar | Skooltrak');
  await expect(page.getByLabel(`Monto a pagar de ${overdue.description}`)).toHaveValue('45.50');
  await expect(field(page, 'Nombre en la tarjeta')).toHaveValue('Grace Payer');
  await expect(field(page, 'Número de tarjeta')).toHaveValue('4242 4242 4242 4242');
  await expect(field(page, 'CVV')).toHaveValue('123');

  await switchLanguage(page, 'app-parent-pay', 'en');
  await expect(amountOf(page, overdue.description)).toHaveValue('45.50');
  await expect(payButton(page)).toHaveText('Pay $145.50');
  expect(sent).toEqual([]);
});

test('pays part of a charge and keeps a receipt in English, on screen and printed @FR-LOC-001.13', async ({
  page,
  request,
}) => {
  await signIn(page, request, 'guardian');
  await openPay(page);
  await setAmount(page, overdue.description, '50');
  await fillCard(page, '4242 4242 4242 4242');
  await payButton(page).click();

  await expect(page).toHaveURL(/\/parent\/finances\/receipts\//);
  await expect(page.getByTestId('receipt-number')).toHaveText('R-000004');
  await expect(page.getByTestId('receipt-method')).toHaveText('Card');
  await expect(page.getByTestId('receipt-reference')).toHaveText('Visa ···· 4242');
  await expect(page.getByTestId('receipt-total')).toHaveText('$150.00');
  await expect(page.getByRole('link', { name: '← Account statement' })).toBeVisible();
  await check(page, 'Receipt R-000004');

  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  await expect(page.getByTestId('receipt')).toContainText('Payment receipt');
  await expect(page.getByTestId('receipt')).toContainText('Recorded on');
  await check(page, 'Receipt R-000004');
});

test('reads an offline receipt and a voided one in English @FR-LOC-001.13', async ({ page, request }) => {
  await signIn(page, request, 'guardian');

  await page.goto(`/parent/finances/receipts/${await receiptId(page, request, 'R-000001')}`);
  await expect(page.getByTestId('receipt-method')).toHaveText('Bank transfer / ACH');
  await expect(page.getByTestId('receipt-reference')).toHaveText(fx.offline.reference);
  await expect(page.getByTestId('receipt')).toContainText(`Note: ${fx.offline.note}`);
  await expect(page.getByTestId('receipt')).toContainText(`by ${fx.admin.firstName} ${fx.admin.lastName}.`);
  await check(page, 'Receipt R-000001');

  await page.goto(`/parent/finances/receipts/${await receiptId(page, request, 'R-000003')}`);
  await expect(page.getByTestId('receipt-void')).toContainText(
    new RegExp(`Voided on \\w{3} \\d+, \\d{4} by Adele Treasurer: “${fx.voidReason}”\\.\\s+Test refund ${fx.refundRef}\\.`),
  );
  await expect(page.getByTestId('receipt')).toContainText('VOIDED');
  await expect(page.getByRole('button', { name: 'Void payment' })).toHaveCount(0);
  await check(page, 'Receipt R-000003');
  await page.emulateMedia({ media: 'print' });
  await check(page, 'Receipt R-000003');
  await page.emulateMedia({ media: 'screen' });

  const sent = writes(page);
  await switchLanguage(page, 'app-finance-receipt', 'es');
  await expect(page).toHaveTitle('Recibo R-000003 | Skooltrak');
  await expect(page.getByTestId('receipt')).toContainText('Recibo de pago');
  await switchLanguage(page, 'app-finance-receipt', 'en');
  await expect(page).toHaveTitle('Receipt R-000003 | Skooltrak');
  await expect(page.getByTestId('receipt')).toContainText('Payment receipt');
  expect(sent).toEqual([]);

  await page.getByRole('link', { name: '← Account statement' }).click();
  await expect(page).toHaveTitle('Account statement | Skooltrak');
});

test('a finance administrator reads a receipt and voids it in English @FR-LOC-001.13', async ({ page, request }) => {
  await signIn(page, request, 'guardian');
  const id = await receiptId(page, request, 'R-000002');
  await signIn(page, request, 'admin');
  await page.goto(`/financial-module/payments/${id}`);
  await expect(page.getByTestId('receipt-number')).toHaveText('R-000002');
  await expect(page.getByRole('link', { name: '← Payments' })).toBeVisible();
  // The finance section around the receipt is Spanish until S20; the receipt and what gets printed are not.
  await check(page, 'Receipt R-000002', 'app-finance-receipt');
  await page.emulateMedia({ media: 'print' });
  await check(page, 'Receipt R-000002');
  await page.emulateMedia({ media: 'screen' });

  await page.getByRole('button', { name: 'Void payment' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Void payment R-000002');
  await dialog.getByLabel('Reason').fill(fx.voidReason);
  await expectEnglish(page, 'the void dialog', 'lib-modal');

  const sent = writes(page);
  await switchLanguage(page, 'app-finance-receipt', 'es');
  await expect(dialog.getByRole('heading')).toHaveText('Anular pago R-000002');
  await expect(dialog.getByLabel('Motivo')).toHaveValue(fx.voidReason);
  await switchLanguage(page, 'app-finance-receipt', 'en');
  await expect(dialog.getByLabel('Reason')).toHaveValue(fx.voidReason);
  expect(sent).toEqual([]);

  await dialog.getByRole('button', { name: 'Void payment' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('receipt-void')).toContainText('Test refund');
  await check(page, 'Receipt R-000002', 'app-finance-receipt');
});
