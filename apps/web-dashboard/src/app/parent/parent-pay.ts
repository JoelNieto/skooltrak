import { Alert, Button, Card, Loader, PageHeader, UiField, UiInput, UiNum, UiTable, UiTableError, Formats } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { lastLoaded } from '../communication/last-loaded';
import { apiErrorMessage, ShownError, shownError } from '../core/api-error-message';
import { AreaT, I18n } from '../core/i18n/i18n';
import { CARD_BRAND_LABEL, cardBrand, cardDigits, expired, formatCardNumber, luhnValid, parseExpiry, TEST_CARDS } from '../finance/card';
import { FinanceAccountDetail, localToday, PaymentReceipt, toCents } from '../finance/finance.types';
import { financeEs } from '../finance/i18n/finance.es';
import { FINANCE_TEXTS } from '../finance/i18n/finance.texts';

/** A key of the finance texts. */
type FinanceKey = Parameters<AreaT<typeof financeEs>>[0];

interface CheckoutResult {
  status: 'COMPLETED' | 'DECLINED';
  message?: string;
  receipt?: PaymentReceipt;
}

/**
 * Pagar (FR-FIN-001.13): the charges picked in Estado de cuenta, each paid in full except at most
 * one (BR-FIN-001.11), and the card form. "Modo de prueba": the card is checked here and only its
 * brand, last 4 digits and expiry go to the API (BR-FIN-001.12). Each attempt has its own
 * idempotency key, so a double click or a retry never charges twice (BR-FIN-001.13).
 */
@Component({
  selector: 'app-parent-pay',
  imports: [Alert, Button, Card, Loader, PageHeader, RouterLink, UiField, UiInput, UiNum, UiTable, UiTableError],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: i18n.t('nav.accountStatement'), link: '/parent/finances' }, { label: i18n.t('financeTitles.pay') }]"
      [title]="i18n.t('financeTitles.pay')"
      [subtitle]="t('pay.subtitle')"
    />

    @if (!loaded()) {
      @if (accounts.error()) {
        <div uiCard class="max-w-2xl">
          <table uiTable>
            <tbody><tr uiTableError [columns]="1" (retry)="accounts.reload()"></tr></tbody>
          </table>
        </div>
      } @else {
        <div class="flex justify-center py-12"><lib-loader /></div>
      }
    } @else if (!payAccount() || !rows().length) {
      <div uiCard class="p-8 text-center text-ink-muted max-w-2xl">
        {{ t('pay.none') }} <a class="link link-primary" routerLink="/parent/finances">{{ t('pay.back') }}</a>
      </div>
    } @else {
      @let a = payAccount()!;
      <div class="flex flex-col gap-4 max-w-2xl">
        <section uiCard class="overflow-hidden" aria-labelledby="pay-summary-title">
          <h2 id="pay-summary-title" class="px-4 py-3 font-semibold text-ink-strong border-b border-line">
            {{ a.school.name }} · {{ t('account') }} <span class="font-mono">{{ a.number }}</span>
          </h2>
          <table uiTable>
            <thead>
              <tr>
                <th>{{ t('pay.charge') }}</th>
                <th uiNum>{{ t('pay.owed') }}</th>
                <th uiNum class="w-36">{{ t('pay.toPay') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr data-testid="pay-line">
                  <td>
                    <div class="font-medium text-ink-strong">{{ r.description }}</div>
                    <div class="text-xs text-ink-muted">{{ t('pay.lineDue', { student: r.student ?? t('account'), date: date(r.dueDate) }) }}</div>
                  </td>
                  <td uiNum class="whitespace-nowrap">{{ fmt(r.outstandingCents / 100) }}</td>
                  <td uiNum>
                    <input
                      uiInput
                      size="sm"
                      type="number"
                      step="0.01"
                      inputmode="decimal"
                      class="w-full! text-right"
                      [attr.aria-label]="t('pay.amountFor', { description: r.description })"
                      [value]="((amounts().get(r.id) ?? 0) / 100).toFixed(2)"
                      (change)="setAmount(r.id, $any($event.target).value)"
                    />
                  </td>
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <th colspan="2">{{ t('pay.total') }}</th>
                <th uiNum data-testid="pay-total">{{ fmt(totalCents() / 100) }}</th>
              </tr>
            </tfoot>
          </table>
          @if (linesError(); as e) {
            <p class="px-4 pb-3 text-sm text-danger" role="alert">{{ e }}</p>
          } @else {
            <p class="px-4 pb-3 text-xs text-ink-muted">{{ t('pay.partialHint') }}</p>
          }
        </section>

        <form uiCard class="p-4 md:p-5 flex flex-col gap-4" (submit)="submit($event)" aria-labelledby="card-title">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="card-title" class="font-semibold text-ink-strong">{{ t('pay.card') }}</h2>
            <span class="text-xs font-semibold text-warning">{{ t('pay.testMode') }}</span>
          </div>
          <details class="text-sm text-ink-muted">
            <summary class="cursor-pointer">{{ t('pay.testCards') }}</summary>
            <ul class="mt-2 flex flex-col gap-1 font-mono">
              @for (test of testCards; track test.number) {
                <li>{{ test.number }} · <span class="font-sans">{{ outcome(test.outcome) }}</span></li>
              }
            </ul>
            <p class="mt-1">{{ t('pay.testHint') }}</p>
          </details>

          <ui-field [label]="t('pay.holder')">
            <input uiInput type="text" autocomplete="cc-name" [value]="holder()" (input)="holder.set($any($event.target).value)" />
          </ui-field>
          <ui-field [label]="t('pay.number')" [hint]="brandLabel()">
            <input
              uiInput
              type="text"
              inputmode="numeric"
              autocomplete="cc-number"
              [value]="number()"
              (input)="setNumber($any($event.target))"
            />
          </ui-field>
          <div class="grid grid-cols-2 gap-4">
            <ui-field [label]="t('pay.expiry')">
              <input uiInput type="text" inputmode="numeric" autocomplete="cc-exp" maxlength="5" [value]="expiry()" (input)="expiry.set($any($event.target).value)" />
            </ui-field>
            <ui-field [label]="t('pay.cvv')">
              <input uiInput type="password" inputmode="numeric" autocomplete="cc-csc" maxlength="4" [value]="cvv()" (input)="cvv.set($any($event.target).value)" />
            </ui-field>
          </div>

          @if (errorText(); as e) {
            <div uiAlert tone="danger" data-testid="pay-error">{{ e }}</div>
          }

          <button uiButton variant="primary" type="submit" [disabled]="paying() || !!linesError()">
            {{ paying() ? t('pay.processing') : t('pay.submit', { amount: fmt(totalCents() / 100) }) }}
          </button>
        </form>
      </div>
    }
  `,
})
export default class ParentPay {
  protected readonly formats = inject(Formats);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(FINANCE_TEXTS);
  /** `?account=` */
  readonly account = input<string>();
  /** `?charges=a,b` */
  readonly charges = input<string>();

  private http = inject(HttpClient);
  private router = inject(Router);

  protected readonly testCards = TEST_CARDS;
  protected readonly accounts = httpResource<FinanceAccountDetail[]>(() => '/api/v1/finance/me/accounts');
  /** Stays on screen, with what was typed, if asking again after a failed payment fails too. */
  protected readonly loaded = lastLoaded(() => 'accounts', this.accounts);
  protected readonly payAccount = computed(() => this.loaded()?.find((a) => a.id === this.account()) ?? null);

  /** No translated text in here: `amounts` starts again when this changes, and a language switch must not. */
  protected readonly rows = computed(() => {
    const a = this.payAccount();
    if (!a) return [];
    const ids = new Set((this.charges() ?? '').split(',').filter(Boolean));
    const names = new Map(a.students.map((s) => [s.id, s.name]));
    return a.charges
      .filter((c) => ids.has(c.id) && c.outstanding > 0 && c.status !== 'CANCELLED')
      .sort((x, y) => x.dueDate.localeCompare(y.dueDate))
      .map((c) => ({
        id: c.id,
        description: c.description,
        /** Null for a charge of the account itself. */
        student: c.studentId ? (names.get(c.studentId) ?? '') : null,
        dueDate: c.dueDate,
        outstandingCents: toCents(c.outstanding),
      }));
  });

  /** Amount per charge in cents; each starts at what the charge owes. */
  protected readonly amounts = linkedSignal(() => new Map(this.rows().map((r) => [r.id, r.outstandingCents])));
  protected readonly totalCents = computed(() => [...this.amounts().values()].reduce((s, v) => s + v, 0));
  protected readonly linesError = computed(() => {
    const rows = this.rows();
    const amounts = this.amounts();
    if (rows.some((r) => !((amounts.get(r.id) ?? 0) > 0))) return this.t('pay.error.amountZero');
    if (rows.some((r) => (amounts.get(r.id) ?? 0) > r.outstandingCents)) return this.t('pay.error.amountOver');
    if (rows.filter((r) => (amounts.get(r.id) ?? 0) < r.outstandingCents).length > 1) return this.t('pay.error.onePartial');
    if (this.totalCents() < 100) return this.t('pay.error.minimum', { amount: this.fmt(1) });
    return null;
  });

  protected readonly holder = signal('');
  protected readonly number = signal('');
  protected readonly expiry = signal('');
  protected readonly cvv = signal('');
  protected readonly paying = signal(false);
  private readonly error = signal<ShownError<FinanceKey> | null>(null);
  protected readonly errorText = computed(() => {
    const error = this.error();
    return error && shownError(error, this.i18n, this.t);
  });
  protected readonly brandLabel = computed(() => {
    if (cardDigits(this.number()).length < 2) return '';
    const brand = cardBrand(this.number());
    return brand === 'other' ? this.t('otherCardBrand') : CARD_BRAND_LABEL[brand];
  });
  /** One key per attempt; renewed after a decline so another card is a new attempt. */
  private idempotencyKey = crypto.randomUUID();

  protected setAmount(id: string, value: string) {
    const next = new Map(this.amounts());
    next.set(id, toCents(Number(value)));
    this.amounts.set(next);
  }

  protected setNumber(el: HTMLInputElement) {
    const formatted = formatCardNumber(el.value);
    this.number.set(formatted);
    el.value = formatted;
  }

  protected fmt(amount: number) {
    return this.formats.current().money(amount, this.payAccount()?.school.currencyCode);
  }

  protected outcome(outcome: (typeof TEST_CARDS)[number]['outcome']) {
    return this.t(`pay.testOutcome.${outcome}`);
  }

  protected date(d: string) {
    return this.formats.current().date(d, { timeZone: 'UTC' });
  }

  async submit(event: Event) {
    event.preventDefault();
    const a = this.payAccount();
    if (!a || this.linesError() || this.paying()) return;
    const exp = parseExpiry(this.expiry());
    if (!this.holder().trim()) return this.error.set({ key: 'pay.error.holder' });
    if (!luhnValid(this.number())) return this.error.set({ key: 'pay.error.number' });
    if (!exp) return this.error.set({ key: 'pay.error.expiry' });
    if (expired(exp, localToday())) return this.error.set({ key: 'pay.error.expired' });
    if (!/^\d{3,4}$/.test(this.cvv())) return this.error.set({ key: 'pay.error.cvv' });
    this.error.set(null);
    this.paying.set(true);
    // The API answers in this language; after a switch our own text is shown instead.
    const language = this.i18n.language();
    try {
      const digits = cardDigits(this.number());
      const result = await firstValueFrom(
        this.http.post<CheckoutResult>('/api/v1/finance/me/checkout', {
          accountId: a.id,
          idempotencyKey: this.idempotencyKey,
          lines: this.rows().map((r) => ({ chargeId: r.id, amount: (this.amounts().get(r.id) ?? 0) / 100 })),
          // Never the number or the CVV (BR-FIN-001.12).
          card: { brand: cardBrand(digits), last4: digits.slice(-4), expMonth: exp.month, expYear: exp.year },
        }),
      );
      if (result.status === 'COMPLETED' && result.receipt) {
        await this.router.navigate(['/parent/finances/receipts', result.receipt.id]);
        return;
      }
      this.error.set({ key: 'pay.declined', apiText: result.message, language });
      this.idempotencyKey = crypto.randomUUID();
    } catch (err) {
      this.error.set({ key: 'pay.failed', apiText: apiErrorMessage(err, ''), language });
      this.accounts.reload();
    } finally {
      this.paying.set(false);
    }
  }
}
