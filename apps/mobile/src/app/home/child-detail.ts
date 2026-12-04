import { Alert } from '#/ui/alert';
import { Badge, BadgeTone } from '#/ui/badge';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import {
  ACCOUNT_STATUS_LABELS,
  assignmentTypeOf,
  attendanceKpi,
  averageKpi,
  formatMoney,
  GRADE_BAND_TONES,
  gradeText,
  HomeRecentGrade,
  HomeWorkItem,
  ParentAccountResponse,
  ParentChildHomeResponse,
  pendingKpi,
  workDueLabel,
  workStatusOf,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { AttentionItem, AttentionList, inAppAlert } from './attention-list';
import { refreshable } from '../core/screen-refresh';

const shortDate = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

export interface SummaryTile {
  label: string;
  value: string;
  helper: string;
  /** Out of what, in smaller type after the value: "/ 5.0". */
  suffix: string;
  /** A number reads large; words ("Sin registros") read smaller. */
  numeric: boolean;
}

/**
 * FR-MOB-003.17: average, attendance and pending work, each leading with its value. There is no
 * balance tile: *Estado de cuenta* shows the charge (each fact once). Attendance with no records in
 * the period reads "Sin registros" instead of a dash.
 */
export function summaryTiles(home: ParentChildHomeResponse): SummaryTile[] {
  const average = averageKpi(home.kpis);
  const attendance = attendanceKpi(home.kpis);
  const pending = pendingKpi(home.kpis);
  const attendanceValue = home.kpis.attendance && home.kpis.attendance.rate === null ? 'Sin registros' : attendance.value;
  const tile = (label: string, value: string, helper: string, suffix = ''): SummaryTile => ({
    label,
    value,
    helper,
    suffix,
    numeric: /^\d/.test(value),
  });
  const avg = home.kpis.average;
  // "Este periodo" only repeats the label; a comparison with the last period stays.
  const averageHelper = average.helper === 'Este periodo' ? '' : average.helper;
  return [
    avg.value !== null && avg.max !== null
      ? tile('Promedio del periodo', gradeText(avg.value), averageHelper, `/ ${gradeText(avg.max)}`)
      : tile('Promedio del periodo', average.value, averageHelper),
    tile('Asistencia', attendanceValue, attendance.helper),
    tile('Entregas pendientes', pending.value, pending.helper),
  ];
}

/**
 * FR-MOB-003.17: the upcoming list leaves out overdue work when *Requiere tu atención* already has
 * an overdue-work alert; without that alert it lists everything.
 */
export function upcomingWork(home: ParentChildHomeResponse): HomeWorkItem[] {
  const overdueAlert = home.alerts.some((a) => a.kind === 'OVERDUE_WORK');
  return overdueAlert ? home.work.filter((w) => w.status !== 'VENCIDA') : home.work;
}

/**
 * FR-MOB-003.2: one child's Inicio, the same data as the web parent home (FR-HOM-001.19–.23):
 * alerts, KPIs, upcoming work, recent published grades, the account summary and teacher messages.
 */
@Component({
  selector: 'mob-child-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, AttentionList, Badge, Button, EmptyState],
  template: `
    @let child = home();
    <section class="section" [attr.aria-label]="'Requiere tu atención · ' + child.student.firstName">
      <h2 class="h">Requiere tu atención</h2>
      @if (attention().length) {
        <mob-attention-list [items]="attention()" (open)="open.emit($event)" />
      } @else {
        <lib-empty-state
          title="Todo al día"
          description="No hay ausencias, tareas vencidas, notas bajas ni pagos pendientes."
          icon="circle-check-big"
          color="success"
        />
      }
    </section>

    <section class="kpis" aria-label="Resumen">
      @for (t of tiles(); track t.label) {
        <div class="tile" data-testid="kpi">
          <span class="tile-value" [class.tile-words]="!t.numeric"
            >{{ t.value }}@if (t.suffix) {<span class="tile-suffix"> {{ t.suffix }}</span>}</span
          >
          <span class="tile-label">{{ t.label }}</span>
          @if (t.helper) {
            <span class="tile-helper">{{ t.helper }}</span>
          }
        </div>
      }
    </section>

    <section class="section" aria-label="Próximas tareas y evaluaciones">
      <h2 class="h">Próximas tareas y evaluaciones</h2>
      @if (upcoming().length) {
        <ul class="rows" role="list">
          @for (item of upcoming(); track item.assignmentId) {
            <li class="row">
              <div class="row-main">
                <span class="row-title">
                  <span uiBadge [tone]="tone(typeOf(item).tone)" size="sm">{{ typeOf(item).label }}</span>
                  {{ item.title }}
                </span>
                <span class="row-sub">{{ item.course.name }} · {{ due(item) }}</span>
              </div>
              <span uiBadge [tone]="tone(statusOf(item).tone)">{{ statusOf(item).label }}</span>
            </li>
          }
        </ul>
      } @else {
        <lib-empty-state
          title="Sin entregas próximas"
          description="Las tareas y evaluaciones de las próximas dos semanas aparecerán aquí."
          icon="clipboard-list"
        />
      }
    </section>

    <section class="section" aria-label="Calificaciones recientes">
      <h2 class="h">Calificaciones recientes</h2>
      @if (child.recentGrades.length) {
        <ul class="rows" role="list">
          @for (g of child.recentGrades; track g.id) {
            <li class="row">
              <div class="row-main">
                <span class="row-title">{{ g.course.name }}</span>
                <span class="row-sub">{{ g.title }} · {{ gradeDate(g) }}</span>
              </div>
              <span uiBadge [tone]="g.band ? tone(bands[g.band]) : 'neutral'">{{ score(g.score) }}</span>
            </li>
          }
        </ul>
      } @else {
        <lib-empty-state
          title="Sin calificaciones publicadas"
          description="Las notas que publiquen sus docentes aparecerán aquí."
          icon="star"
        />
      }
    </section>

    @if (child.kpis.balance !== null) {
      <section class="section" aria-label="Estado de cuenta">
        <h2 class="h">
          Estado de cuenta
          @if (account.value(); as acc) {
            <span uiBadge [tone]="tone(accountStatus(acc).tone)">{{ accountStatus(acc).label }}</span>
          }
        </h2>
        @if (account.error()) {
          <div uiAlert tone="danger">
            <span>No se pudo cargar el estado de cuenta.</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="account.reload()">Reintentar</button>
          </div>
        } @else if (account.value(); as acc) {
          <dl class="facts">
            <div>
              <dt>Próximo cargo</dt>
              <dd>
                @if (acc.nextCharge) {
                  <strong>{{ money(acc.nextCharge.outstanding, acc.currencyCode) }}</strong>
                  <span class="row-sub">{{ acc.nextCharge.description || 'Cargo' }} · vence {{ chargeDate(acc.nextCharge.dueDate) }}</span>
                } @else {
                  <span class="row-sub">Sin cargos pendientes</span>
                }
              </dd>
            </div>
            <div>
              <dt>Último pago</dt>
              <dd>
                @if (acc.lastPayment) {
                  <strong>{{ money(acc.lastPayment.amount, acc.currencyCode) }}</strong>
                  <span class="row-sub">{{ chargeDate(acc.lastPayment.paidAt) }}</span>
                } @else {
                  <span class="row-sub">Sin pagos registrados</span>
                }
              </dd>
            </div>
          </dl>
        } @else {
          <div class="placeholder" aria-busy="true">Cargando…</div>
        }
      </section>
    }

    <section class="section" aria-label="Mensajes de docentes">
      <h2 class="h">Mensajes de docentes</h2>
      @if (child.messages.length) {
        <ul class="rows" role="list">
          @for (m of child.messages; track m.id) {
            <li>
              <button type="button" class="row row-button" (click)="open.emit('/communication/direct/' + m.id)">
                <span class="dot" [class.dot-on]="m.unread" [attr.aria-label]="m.unread ? 'Sin leer' : null"></span>
                <span class="row-main">
                  <span class="row-title">{{ m.title }}</span>
                  <span class="preview">{{ threadPreview(m) }}</span>
                </span>
              </button>
            </li>
          }
        </ul>
      } @else {
        <lib-empty-state
          title="Sin mensajes"
          [description]="'Cuando un docente te escriba sobre ' + child.student.firstName + ', el mensaje aparecerá aquí.'"
          icon="mail"
        />
      }
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .h {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .tile {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      min-width: 0;
      padding: 0.75rem;
      border: 1px solid var(--ui-line);
      border-radius: 1rem;
      background: var(--ui-surface-1);
    }
    .tile-value {
      font-family: var(--font-display);
      font-size: 1.375rem;
      font-weight: 700;
      line-height: 1.15;
      color: var(--ui-ink-strong);
    }
    .tile-suffix {
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .tile-value.tile-words {
      font-size: 1rem;
    }
    .tile-label {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ui-ink-strong);
    }
    .tile-helper {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      margin-inline: -1rem;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .rows > li + li {
      border-top: 1px solid var(--ui-line);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3rem;
      padding: 0.625rem 1rem;
    }
    .row-button {
      width: 100%;
      align-items: flex-start;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
    }
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .row-title {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
      font-weight: 500;
    }
    .row-sub {
      display: block;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .preview {
      font-size: 0.875rem;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .dot {
      flex: none;
      width: 0.5rem;
      height: 0.5rem;
      margin-top: 0.4rem;
      border-radius: 9999px;
    }
    .dot-on {
      background: var(--ui-action);
    }
    .facts {
      margin: 0;
      margin-inline: -1rem;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .facts div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.75rem 1rem;
    }
    .facts div + div {
      border-top: 1px solid var(--ui-line);
    }
    dt {
      color: var(--ui-ink-muted);
    }
    dd {
      margin: 0;
      text-align: right;
    }
    .placeholder {
      color: var(--ui-ink-muted);
      font-size: 0.875rem;
    }
  `,
})
export class ChildDetail {
  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.account);
  }

  readonly #http = inject(HttpClient);

  readonly home = input.required<ParentChildHomeResponse>();
  /** A web route; the matching screens come to the app in later slices. */
  readonly open = output<string>();

  protected readonly bands = GRADE_BAND_TONES;
  protected readonly attention = computed<AttentionItem[]>(() =>
    this.home().alerts.map((alert) => ({ alert: inAppAlert(alert, this.home().student.id) })),
  );
  /** FR-MOB-003.17: the summary, value first; the balance lives in *Estado de cuenta*. */
  protected readonly tiles = computed(() => summaryTiles(this.home()));
  /** FR-MOB-003.17: overdue work already in an alert isn't listed again. */
  protected readonly upcoming = computed(() => upcomingWork(this.home()));

  /** FR-HOM-001.22: only for guardians who may see finances (the child home then has a balance). */
  protected readonly account = rxResource({
    params: () => (this.home().kpis.balance !== null ? this.home().student.id : undefined),
    stream: ({ params: studentId }) =>
      studentId
        ? this.#http.get<ParentAccountResponse>(`/api/v1/home/parent/child/${studentId}/account`)
        : of(undefined),
  });

  protected tone(t: string): BadgeTone {
    return t as BadgeTone;
  }
  protected typeOf(item: HomeWorkItem) {
    return assignmentTypeOf(item);
  }
  protected statusOf(item: HomeWorkItem) {
    return workStatusOf(item);
  }
  protected due(item: HomeWorkItem): string {
    return workDueLabel(item);
  }
  protected score(n: number): string {
    return gradeText(n);
  }
  protected gradeDate(g: HomeRecentGrade): string {
    return dayMonth.format(new Date(g.date));
  }
  protected accountStatus(acc: ParentAccountResponse) {
    return ACCOUNT_STATUS_LABELS[acc.status];
  }
  /**
   * The conversation is named after the teacher or *Personal de la escuela* (\`title\`). A conversation
   * has two sides, so a last message by anyone else is the guardian's own: "Tú: …".
   */
  protected threadPreview(m: { title: string; senderName: string; preview: string }): string {
    return m.senderName === m.title ? m.preview : `Tú: ${m.preview}`;
  }

  protected money(amount: number, currency: string): string {
    return formatMoney(amount, currency);
  }
  protected chargeDate(date: string): string {
    return shortDate.format(new Date(`${date}T00:00:00Z`));
  }
}
