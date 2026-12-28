import {
  Badge,
  Button,
  Card,
  Icon,
  Loader,
  Modal,
  UiNum,
  UiRowActions,
  UiStatus,
  UiTable,
  UiTableError,
  Formats,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import ReasonDialog from '../reason-dialog';
import Auth from '../../auth/auth';
import {
  daysSince,
  FinanceAccountDetail,
  FinanceCharge,
  groupCharges,
  overdueLabel,
  PAYMENT_METHOD_LABEL,
  statusLabel,
  statusTone,
} from '../finance.types';
import ChargeForm from './charge-form';
import PaymentForm from './payment-form';
import { FinanceRefresh } from './finance-shell';

/** Finanzas › Cuenta (FR-FIN-001.3, read): who is on the account and every charge, by student. */
@Component({
  selector: 'app-finance-account',
  imports: [Badge, Button, Card, Icon, Loader, RouterLink, UiNum, UiRowActions, UiStatus, UiTable, UiTableError],
  template: `
    <nav class="flex gap-1.5 text-sm text-ink-muted mb-4" aria-label="Ruta">
      <a class="link link-primary" routerLink="/financial-module/accounts">Cuentas</a>
      <span aria-hidden="true">/</span>
      <span class="text-ink-strong">{{ account.value()?.name ?? '…' }}</span>
    </nav>

    @if (account.isLoading() && !account.hasValue()) {
      <div class="flex justify-center py-12"><lib-loader /></div>
    } @else if (account.error()) {
      <div uiCard>
        <table uiTable>
          <tbody><tr uiTableError [columns]="1" (retry)="account.reload()"></tr></tbody>
        </table>
      </div>
    } @else if (account.value(); as a) {
      <section uiCard class="p-5 md:p-6 flex flex-wrap gap-6 justify-between" data-testid="account-header">
        <div class="flex flex-col gap-2 min-w-0">
          <div class="flex items-baseline gap-3 flex-wrap">
            <h2 class="type-heading-lg text-ink-strong">{{ a.name }}</h2>
            <span class="font-mono text-sm text-ink-subtle">{{ a.number }}</span>
          </div>
          <p class="text-ink-muted">
            @if (a.guardians.length) {
              Acudientes:
              @for (g of a.guardians; track g.id; let last = $last) {
                <span class="text-ink-strong font-medium">{{ g.name }}</span>
                @if (g.relationship) {
                  <span> ({{ g.relationship.toLowerCase() }})</span>
                }
                {{ last ? '' : ' · ' }}
              }
            } @else {
              Sin acudiente vinculado
            }
          </p>
          <div class="flex flex-wrap gap-1.5">
            @for (s of a.students; track s.id) {
              <span uiBadge>{{ s.name }}{{ s.classGroup ? ' · ' + s.classGroup.name : '' }}</span>
            }
          </div>
        </div>
        <dl class="flex flex-wrap gap-8 items-center">
          <div>
            <dt class="text-sm text-ink-muted">Por pagar</dt>
            <dd class="type-heading-md font-bold text-ink-strong" data-testid="due-amount">{{ fmt(a.dueAmount) }}</dd>
          </div>
          <div>
            <dt class="text-sm text-ink-muted">Vencido</dt>
            <dd class="type-heading-md font-bold" [class.text-warning]="a.overdueAmount > 0" data-testid="overdue-amount">{{ fmt(a.overdueAmount) }}</dd>
          </div>
          <div>
            <dt class="text-sm text-ink-muted">Saldo a favor</dt>
            <dd class="type-heading-md font-bold" [class.text-success]="a.creditAmount > 0" [class.text-ink-strong]="!a.creditAmount" data-testid="credit-amount">{{ fmt(a.creditAmount) }}</dd>
          </div>
        </dl>
      </section>

      <section uiCard class="mt-6 overflow-hidden">
        <div class="flex flex-wrap gap-3 justify-between items-center px-5 py-3 border-b border-line">
          <h3 class="type-heading-md text-ink-strong">Cargos</h3>
          @if (canManage()) {
            <div class="flex flex-wrap gap-2">
              <button uiButton variant="secondary" size="sm" type="button" (click)="newCharge(a)">
                <ui-icon name="plus" /> Nuevo cargo
              </button>
              <button uiButton variant="primary" size="sm" type="button" (click)="registerPayment(a)">
                <ui-icon name="banknote" /> Registrar pago
              </button>
            </div>
          }
        </div>
        <div class="overflow-x-auto">
          <table uiTable>
            <thead>
              <tr>
                <th>Concepto</th>
                <th>Vence</th>
                <th>Estado</th>
                <th uiNum>Monto</th>
                <th uiNum>Descuento</th>
                <th uiNum>Pendiente</th>
                @if (canManage()) {
                  <th><span class="sr-only">Acciones</span></th>
                }
              </tr>
            </thead>
            @for (group of groups(); track group.key) {
              <tbody>
                <tr>
                  <th [attr.colspan]="cols()" scope="colgroup" class="bg-surface-0 text-ink-strong font-semibold">{{ group.title }}</th>
                </tr>
                @for (c of group.charges; track c.id) {
                  <tr data-testid="charge-row" [class.text-ink-subtle]="c.status === 'CANCELLED'">
                    <td>
                      <span [class.line-through]="c.status === 'CANCELLED'">{{ c.description }}</span>
                      @if (c.cancelReason) {
                        <div class="text-xs">Cancelado: “{{ c.cancelReason }}”</div>
                      }
                    </td>
                    <td class="whitespace-nowrap">{{ date(c.dueDate) }}</td>
                    <td>
                      <span uiStatus [tone]="tone(c)">{{ label(c) }}</span>
                    </td>
                    <td uiNum [class.line-through]="c.status === 'CANCELLED'">{{ fmt(c.grossAmount) }}</td>
                    <td uiNum class="text-ink-muted">{{ c.discountAmount > 0 ? '−' + fmt(c.discountAmount) : '—' }}</td>
                    <td uiNum class="font-semibold text-ink-strong">
                      {{ c.status === 'CANCELLED' ? '—' : fmt(c.outstanding) }}
                    </td>
                    @if (canManage()) {
                      <td class="text-right">
                        @if (c.status !== 'CANCELLED') {
                          <ui-row-actions [actions]="chargeActions" [label]="'Acciones para ' + c.description" (action)="cancelCharge(c)" />
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            } @empty {
              <tbody>
                <tr>
                  <td [attr.colspan]="cols()" class="py-10 text-center text-ink-muted">Esta cuenta aún no tiene cargos.</td>
                </tr>
              </tbody>
            }
          </table>
        </div>
      </section>

      <section uiCard class="mt-6 overflow-hidden" aria-labelledby="account-payments-title">
        <h3 id="account-payments-title" class="type-heading-md text-ink-strong px-5 py-3 border-b border-line">Pagos</h3>
        <div class="overflow-x-auto">
          <table uiTable>
            <thead>
              <tr>
                <th>Recibo</th>
                <th>Fecha</th>
                <th>Método</th>
                <th>Referencia</th>
                <th uiNum>Saldo a favor</th>
                <th uiNum>Monto</th>
              </tr>
            </thead>
            <tbody>
              @for (p of a.payments; track p.id) {
                <tr data-testid="account-payment-row">
                  <td>
                    <a class="link link-primary font-mono" [routerLink]="['/financial-module/payments', p.id]">{{ p.receiptNumber }}</a>
                    @if (p.status === 'VOIDED') {
                      <span uiStatus tone="danger" class="ml-2">Anulado</span>
                    }
                  </td>
                  <td class="whitespace-nowrap">{{ date(p.receivedAt) }}</td>
                  <td>{{ methodLabel[p.method] }}</td>
                  <td class="font-mono text-sm">{{ p.reference ?? '—' }}</td>
                  <td uiNum>{{ p.creditAmount > 0 ? fmt(p.creditAmount) : '—' }}</td>
                  <td uiNum class="font-semibold" [class.line-through]="p.status === 'VOIDED'">{{ fmt(p.amount) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="py-8 text-center text-ink-muted">Sin pagos registrados.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export default class AccountPage {
  protected readonly formats = inject(Formats);
  /** Route param. */
  readonly id = input.required<string>();

  private auth = inject(Auth);
  private modal = inject(Modal);
  private refresh = inject(FinanceRefresh);

  protected readonly canManage = computed(() => this.auth.hasPermission('MANAGE_FINANCIALS'));
  protected readonly methodLabel = PAYMENT_METHOD_LABEL;
  protected readonly cols = computed(() => (this.canManage() ? 7 : 6));
  protected readonly chargeActions = [{ id: 'cancel', label: 'Cancelar cargo', icon: 'circle-x' as const, tone: 'danger' as const }];
  private http = inject(HttpClient);

  protected readonly account = httpResource<FinanceAccountDetail>(() => {
    this.refresh.version();
    return `/api/v1/finance/accounts/${this.id()}`;
  });

  protected readonly groups = computed(() => {
    const a = this.account.value();
    return a ? groupCharges(a) : [];
  });

  protected fmt(amount: number) {
    return this.formats.current().money(amount, this.account.value()?.school.currencyCode);
  }

  protected date(d: string) {
    return this.formats.current().date(d, { timeZone: 'UTC' });
  }

  protected label(c: FinanceCharge) {
    if (c.status !== 'OVERDUE') return statusLabel(c.status);
    const days = daysSince(c.dueDate);
    return days > 0 ? `Vencido · ${overdueLabel(days)}` : 'Vencido';
  }

  protected tone(c: FinanceCharge) {
    return statusTone(c.status);
  }

  /** FR-FIN-001.8: refused by the API while a payment is applied (BR-FIN-001.6). */
  protected cancelCharge(c: FinanceCharge) {
    this.modal
      .open(ReasonDialog, {
        title: 'Cancelar cargo',
        size: 'medium',
        data: {
          message: `“${c.description}” quedará cancelado y no se cobrará. Seguirá visible en la cuenta con el motivo.`,
          confirmText: 'Cancelar cargo',
          submit: async (reason: string) => {
            await firstValueFrom(this.http.post(`/api/v1/finance/charges/${c.id}/cancel`, { reason }));
            this.refresh.bump();
          },
        },
      });
  }

  protected registerPayment(a: FinanceAccountDetail) {
    this.modal.open(PaymentForm, { title: 'Registrar pago', size: 'large', data: { account: a } }).closed.subscribe(() => this.refresh.bump());
  }

  protected newCharge(a: FinanceAccountDetail) {
    this.modal
      .open(ChargeForm, { title: 'Nuevo cargo', size: 'medium', data: { students: a.students } })
      .closed.subscribe(() => this.refresh.bump());
  }
}
