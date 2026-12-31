import { Alert, Badge, Button, Card, Icon, Loader, Modal, UiTable, UiTableError, Formats } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import Auth from '../auth/auth';
import { isRefusal } from '../communication/action-error';
import { lastLoaded } from '../communication/last-loaded';
import { onLanguageChange } from '../communication/on-language-change';
import { I18n, TranslationKey } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { TranslatedTitleStrategy } from '../core/title.strategy';
import ReasonDialog from './reason-dialog';
import { cardBrandName } from './card';
import { PaymentReceipt } from './finance.types';
import { FINANCE_TEXTS } from './i18n/finance.texts';

/**
 * A payment's receipt (FR-FIN-001.15), print-friendly: the print button uses the browser's print, which
 * also saves it as PDF under the tab's title. Shared by staff (`/financial-module/payments/:id`) and
 * guardians (`/parent/finances/receipts/:id`); the API decides who may read it. What people wrote (note,
 * reason, charge descriptions, names, reference) is shown as written.
 */
@Component({
  selector: 'app-finance-receipt',
  imports: [Alert, Badge, Button, Card, Icon, Loader, RouterLink, UiTable, UiTableError],
  styles: `
    @media print {
      :host .no-print {
        display: none !important;
      }
    }
  `,
  template: `
    <nav class="no-print flex flex-wrap gap-3 justify-between items-center mb-4" [attr.aria-label]="t('receipt.breadcrumbs')">
      <a class="link link-primary text-sm" [routerLink]="back().link">← {{ back().label }}</a>
      @if (loaded(); as r) {
        <div class="flex gap-2">
          <!-- A receipt that could not be asked for again may be out of date: no voiding from it. -->
          @if (canVoid() && r.status === 'COMPLETED' && !receipt.error()) {
            <button uiButton variant="danger" size="sm" type="button" (click)="voidPayment(r)"><ui-icon name="circle-x" /> {{ t('receipt.void') }}</button>
          }
          <button uiButton variant="secondary" size="sm" type="button" (click)="print()"><ui-icon name="printer" /> {{ t('receipt.print') }}</button>
        </div>
      }
    </nav>

    @if (loaded(); as r) {
      @if (receipt.error()) {
        <div uiCard class="no-print mb-4 max-w-2xl">
          <table uiTable>
            <tbody><tr uiTableError [columns]="1" [title]="errorText()" (retry)="receipt.reload()"></tr></tbody>
          </table>
        </div>
      }
      <article uiCard class="p-6 md:p-8 max-w-2xl flex flex-col gap-6" data-testid="receipt" aria-labelledby="receipt-title">
        <header class="flex flex-wrap gap-4 justify-between items-start">
          <div class="flex items-center gap-3">
            @if (r.school.logo) {
              <img [src]="r.school.logo" alt="" class="h-12 w-12 object-contain" />
            }
            <div>
              <div class="font-semibold text-ink-strong">{{ r.school.name }}</div>
              <div class="text-sm text-ink-muted">{{ t('receipt.title') }}</div>
            </div>
          </div>
          <div class="text-right">
            <h1 id="receipt-title" class="type-heading-lg font-mono text-ink-strong" data-testid="receipt-number">{{ r.receiptNumber }}</h1>
            @if (r.status === 'VOIDED') {
              <span uiBadge tone="danger">{{ t('receipt.voidedBadge') }}</span>
            }
          </div>
        </header>

        @if (r.status === 'VOIDED') {
          <div uiAlert tone="danger" data-testid="receipt-void">
            <p>
              {{ voidedText(r) }}
              @if (r.refundRef) {
                <!-- One sentence, split only to set the reference apart. -->
                {{ refund()[0] }}<span class="font-mono break-all">{{ r.refundRef }}</span>{{ refund()[1] }}
              }
            </p>
          </div>
        }

        <dl class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt class="text-ink-muted">{{ t('account') }}</dt>
            <dd class="text-ink-strong">{{ r.account.name }} · <span class="font-mono">{{ r.account.number }}</span></dd>
          </div>
          <div>
            <dt class="text-ink-muted">{{ t('receipt.paidBy') }}</dt>
            <dd class="text-ink-strong">{{ r.payers.length ? r.payers.join(', ') : r.account.name }}</dd>
          </div>
          <div>
            <dt class="text-ink-muted">{{ t('receipt.date') }}</dt>
            <dd class="text-ink-strong">{{ day(r.receivedAt) }}</dd>
          </div>
          <div>
            <dt class="text-ink-muted">{{ t('receipt.method') }}</dt>
            <dd class="text-ink-strong" data-testid="receipt-method">{{ methodLabel(r) }}</dd>
          </div>
          <div class="col-span-2">
            <dt class="text-ink-muted">{{ r.method === 'CARD' ? t('method.CARD') : t('receipt.reference') }}</dt>
            <dd class="text-ink-strong font-mono" data-testid="receipt-reference">
              {{ r.method === 'CARD' ? card(r) : r.reference }}
            </dd>
          </div>
        </dl>

        <table uiTable class="text-sm">
          <thead>
            <tr>
              <th>{{ t('receipt.item') }}</th>
              <th>{{ t('receipt.student') }}</th>
              <th class="text-right">{{ t('receipt.amount') }}</th>
            </tr>
          </thead>
          <tbody>
            @for (l of r.lines; track l.chargeId) {
              <tr data-testid="receipt-line">
                <td class="whitespace-normal!">{{ l.description }}</td>
                <td class="whitespace-normal!">{{ l.student ?? '—' }}</td>
                <td class="text-right">{{ fmt(r, l.amount) }}</td>
              </tr>
            }
            @if (r.creditAmount > 0) {
              <tr data-testid="receipt-credit">
                <td colspan="2">{{ t('statement.creditBalance') }}</td>
                <td class="text-right">{{ fmt(r, r.creditAmount) }}</td>
              </tr>
            }
          </tbody>
          <tfoot>
            <tr>
              <th colspan="2">{{ t('pay.total') }}</th>
              <th class="text-right" data-testid="receipt-total">{{ fmt(r, r.amount) }}</th>
            </tr>
          </tfoot>
        </table>

        @if (r.note) {
          <p class="text-sm text-ink-muted">{{ t('receipt.note', { note: r.note }) }}</p>
        }
        <footer class="text-xs text-ink-subtle">{{ recordedText(r) }}</footer>
      </article>
    } @else if (refused()) {
      <div uiCard class="p-8 text-center text-ink-muted max-w-2xl" role="alert">{{ errorText() }}</div>
    } @else if (receipt.error()) {
      <div uiCard>
        <table uiTable>
          <tbody><tr uiTableError [columns]="1" [title]="errorText()" (retry)="receipt.reload()"></tr></tbody>
        </table>
      </div>
    } @else {
      <div class="flex justify-center py-12"><lib-loader /></div>
    }
  `,
})
export default class ReceiptView {
  protected readonly formats = inject(Formats);
  private i18n = inject(I18n);
  protected readonly t = this.i18n.area(FINANCE_TEXTS);
  /** Payment id (route param). */
  readonly id = input.required<string>();
  /** From the route's data (guardians); route input binding leaves them undefined on the staff route. */
  readonly backLink = input<string>();
  readonly backLabel = input<TranslationKey>();
  protected readonly back = computed(() => {
    const label = this.backLabel();
    return {
      link: this.backLink() ?? '/financial-module/payments',
      label: label ? this.i18n.t(label) : this.t('receipt.payments'),
    };
  });

  protected readonly receipt = httpResource<PaymentReceipt>(() => `/api/v1/finance/payments/${this.id()}/receipt`);
  /** Stays on screen while it is asked for again, and if that fails. */
  protected readonly loaded = lastLoaded(() => this.id(), this.receipt);
  protected readonly refused = computed(() => isRefusal(this.receipt.error()));
  protected readonly errorText = loadErrorText(
    () => this.receipt.error(),
    this.i18n.language,
    () => {
      const status = (this.receipt.error() as { status?: number } | undefined)?.status;
      return this.t(status === 404 ? 'receipt.notFound' : status === 403 ? 'receipt.denied' : 'receipt.loadFailed');
    },
  );
  /** The sentence around the refund's reference. */
  protected readonly refund = computed(() => this.t('receipt.testRefund', { ref: '\n' }).split('\n'));

  private auth = inject(Auth);
  private modal = inject(Modal);
  private http = inject(HttpClient);
  /** FR-FIN-001.16: finance managers void payments; guardians never see the action. */
  protected readonly canVoid = computed(() => this.auth.hasPermission('MANAGE_FINANCIALS') && !this.auth.isParent());

  constructor() {
    // The API writes the family name in the reader's language.
    onLanguageChange(this.receipt);
    inject(TranslatedTitleStrategy).titleScreen(
      computed(() => {
        const number = this.loaded()?.receiptNumber;
        return number ? this.t('receipt.tabTitle', { number }) : null;
      }),
    );
  }

  protected voidPayment(r: PaymentReceipt) {
    this.modal.open(ReasonDialog, {
      title: () => this.t('voidDialog.title', { number: r.receiptNumber ?? '' }),
      size: 'medium',
      data: {
        message: () => this.t(r.method === 'CARD' ? 'voidDialog.messageCard' : 'voidDialog.message'),
        confirmText: () => this.t('voidDialog.confirm'),
        words: () => ({
          reason: this.t('reasonDialog.reason'),
          back: this.t('reasonDialog.back'),
          failed: this.t('reasonDialog.failed'),
        }),
        submit: async (reason: string) => {
          const language = this.i18n.language();
          const voided = await firstValueFrom(this.http.post<PaymentReceipt>(`/api/v1/finance/payments/${r.id}/void`, { reason }));
          // The answer is the voided receipt: shown even if it could not be asked for again.
          this.receipt.set(voided);
          if (language !== this.i18n.language()) this.receipt.reload();
        },
      },
    });
  }

  protected voidedText(r: PaymentReceipt) {
    const values = { date: this.day(r.voidedAt ?? ''), reason: r.voidReason ?? '' };
    return r.voidedBy ? this.t('receipt.voidedOnBy', { ...values, person: r.voidedBy }) : this.t('receipt.voidedOn', values);
  }

  protected recordedText(r: PaymentReceipt) {
    const date = this.stamp(r.createdAt);
    return r.createdBy ? this.t('receipt.recordedOnBy', { date, person: r.createdBy }) : this.t('receipt.recordedOn', { date });
  }

  protected card(r: PaymentReceipt) {
    const brand = r.cardBrand ? cardBrandName(r.cardBrand, this.t('otherCardBrand')) : '';
    return `${brand} ···· ${r.cardLast4}`.trim();
  }

  protected fmt(r: PaymentReceipt, amount: number) {
    return this.formats.current().money(amount, r.school.currencyCode);
  }

  protected day(d: string) {
    return this.formats.current().date(d.slice(0, 10));
  }

  protected stamp(iso: string) {
    return this.formats.current().dateTime(iso);
  }

  protected methodLabel(r: PaymentReceipt) {
    return this.t(`method.${r.method}`);
  }

  protected print() {
    window.print();
  }
}
