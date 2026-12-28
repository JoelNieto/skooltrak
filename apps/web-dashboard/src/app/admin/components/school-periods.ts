import {
  AppDatePipe,
  Alert,
  Badge,
  Button,
  Confirmation,
  Icon,
  Modal,
  Toast,
  UiField,
  UiInput,
  UiNum,
  UiPaginator,
  UiRowAction,
  UiRowActions,
  UiSelect,
  UiSortHeader,
  UiTable,
  UiTableEmpty,
  UiTableError,
  UiTableSkeleton,
  clientRows,
  listState,
  tableQuery,
  Formats,
} from '#/ui';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { filter, Observable, switchMap } from 'rxjs';
import Auth from '../../auth/auth';
import {
  closureActionIds,
  closedByText,
  deadlineText,
  isValidGraceDays,
  PERIOD_STATE,
} from '../../shared/period-state';
import PeriodHistory from '../forms/period-history';
import PeriodReopenForm from '../forms/period-reopen-form';
import SchoolPeriodForm, { SchoolPeriodRow, SchoolPeriodsYear } from '../forms/school-period-form';

const nextDay = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * A school's periods for one school year. By default the school uses the platform's global periods;
 * a school on another calendar (e.g. American, August to June) switches to its own periods and then
 * adds, edits and deletes them freely. Editing needs MANAGE_PERIODS.
 *
 * ASM-002-S02: each period shows its state (*Abierto*, *En revisión*, *Cerrado*) and its grading
 * deadline; with CLOSE_PERIODS the admin closes it, reopens it with a reason and reads its history;
 * with MANAGE_SCHOOLS they set the grace days teachers have after a period ends.
 */
@Component({
  selector: 'app-school-periods',
  imports: [
    AppDatePipe,
    Alert,
    Badge,
    Button,
    FormsModule,
    Icon,
    UiField,
    UiInput,
    UiNum,
    UiPaginator,
    UiRowActions,
    UiSelect,
    UiSortHeader,
    UiTable,
    UiTableEmpty,
    UiTableError,
    UiTableSkeleton,
  ],
  template: `
    <div class="bg-surface-1 border-line p-4 rounded-lg">
      <div class="flex flex-wrap items-end justify-between gap-4 px-4 sm:px-0">
        <div>
          <h3 class="text-base/7 font-semibold">Periodos {{ yearLabel() }}</h3>
          <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">
            Los periodos en que se registran calificaciones y hábitos. Si tu colegio sigue otro calendario (por
            ejemplo, americano), usa periodos propios con sus propias fechas y nombres.
          </p>
        </div>
        <div class="flex items-end gap-2">
          <ui-field label="Año escolar" class="w-32">
            <select uiSelect [ngModel]="year()" (ngModelChange)="year.set(+$event)">
              @for (y of years(); track y) {
                <option [ngValue]="y">{{ y }}</option>
              }
            </select>
          </ui-field>
          @if (canManage()) {
            <button uiButton variant="primary" size="sm" type="button" [disabled]="!data()" (click)="add()">
              <ui-icon name="circle-plus" />
              Agregar periodo
            </button>
          }
        </div>
      </div>

      @if (canSetGraceDays()) {
        <form class="mt-4 flex flex-wrap items-end gap-2 px-4 sm:px-0" (submit)="saveGraceDays($event)">
          <ui-field
            label="Días para calificar después del cierre del periodo"
            hint="Los docentes pueden calificar hasta estos días después de la fecha de fin; luego solo la administración."
            [error]="graceError()"
            class="w-full max-w-md"
          >
            <input
              uiInput
              type="number"
              name="gradeGraceDays"
              min="0"
              max="60"
              step="1"
              [ngModel]="graceDays()"
              (ngModelChange)="graceDays.set($event)"
            />
          </ui-field>
          <button uiButton variant="secondary" size="sm" type="submit" [disabled]="savingGrace() || !graceDirty()">
            Guardar
          </button>
        </form>
      }

      @if (data(); as d) {
        <div class="mt-4 px-4 sm:px-0">
          @if (d.custom) {
            <div uiAlert tone="info" class="flex flex-wrap items-center justify-between gap-2">
              <span>El colegio usa <strong>periodos propios</strong> en {{ d.year }}.</span>
              @if (canManage()) {
                <button uiButton variant="ghost" size="sm" type="button" (click)="restore()">
                  Volver a los periodos globales
                </button>
              }
            </div>
          } @else {
            <div uiAlert class="flex flex-wrap items-center justify-between gap-2">
              <span>El colegio usa los <strong>periodos globales</strong> de la plataforma en {{ d.year }}.</span>
              @if (canManage()) {
                <button uiButton variant="ghost" size="sm" type="button" (click)="customize()">
                  Usar periodos propios
                </button>
              }
            </div>
          }
        </div>
      }

      <div class="mt-4 overflow-x-auto">
        <table uiTable [(sort)]="query.sort" [attr.aria-busy]="resource.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="name">Nombre</th>
              <th uiSortHeader="shortName">Nombre corto</th>
              <th uiSortHeader="startDate">Inicio</th>
              <th uiSortHeader="endDate">Fin</th>
              <th>Estado</th>
              <th uiNum>Calificaciones y hábitos</th>
              @if (hasActions()) {
                <th><span class="sr-only">Acciones</span></th>
              }
            </tr>
          </thead>
          @switch (list.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [columns]="columns()"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="columns()" (retry)="resource.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (period of view.rows(); track period.id) {
                  <tr>
                    <td>{{ period.name }}</td>
                    <td>{{ period.shortName || '—' }}</td>
                    <td>{{ period.startDate | appDate: 'date' : 'UTC' }}</td>
                    <td>{{ period.endDate | appDate: 'date' : 'UTC' }}</td>
                    <td>
                      <div class="flex flex-col items-start gap-1">
                        <span uiBadge size="sm" [tone]="stateOf(period).tone" data-testid="period-state">{{ stateOf(period).label }}</span>
                        @if (period.state === 'CLOSED' && period.closedAt) {
                          <span class="text-xs text-ink-muted" data-testid="period-closed-by">{{ closedLine(period) }}</span>
                        } @else {
                          <span class="text-xs text-ink-muted" data-testid="period-deadline">
                            Plazo para calificar: {{ deadline(period) }}
                          </span>
                        }
                      </div>
                    </td>
                    <td uiNum>
                      @if (period.usage) {
                        {{ period.usage }}
                      } @else {
                        <span class="text-ink-subtle">—</span>
                      }
                    </td>
                    @if (hasActions()) {
                      <td>
                        <ui-row-actions
                          [actions]="actionsFor(period)"
                          [label]="'Acciones para ' + period.name"
                          (action)="onRowAction($event, period)"
                        />
                      </td>
                    }
                  </tr>
                } @empty {
                  <tr
                    uiTableEmpty
                    [columns]="columns()"
                    icon="calendar"
                    [title]="data()?.custom ? 'Aún no hay periodos propios' : 'La plataforma aún no tiene periodos para este año'"
                  ></tr>
                }
              </tbody>
            }
          }
        </table>
        <ui-paginator class="mt-3" [query]="query" [total]="view.total()" />
      </div>
    </div>
  `,
})
export class SchoolPeriods {
  protected readonly formats = inject(Formats);
  public schoolId = input.required<string>();
  public currentYear = input<number | null | undefined>();
  /** The school's grace days (ASM-002 BR .1); 5 until the school page loads it. */
  public gradeGraceDays = input<number | null | undefined>();

  private http = inject(HttpClient);
  private modal = inject(Modal);
  private toast = inject(Toast);
  private confirmation = inject(Confirmation);
  private auth = inject(Auth);

  protected readonly canManage = computed(() => this.auth.hasPermission('MANAGE_PERIODS'));
  /** FR-ASM-002.7, .8: close, reopen and read the history. */
  protected readonly canClose = computed(() => this.auth.hasPermission('CLOSE_PERIODS'));
  /** FR-ASM-002.4 */
  protected readonly canSetGraceDays = computed(() => this.auth.hasPermission('MANAGE_SCHOOLS'));

  /** The value last saved, or the school's own until then. */
  private readonly savedGraceDays = linkedSignal(() => this.gradeGraceDays() ?? 5);
  protected readonly graceDays = linkedSignal<number | null>(() => this.savedGraceDays());
  protected readonly graceDirty = computed(() => this.graceDays() !== this.savedGraceDays());
  protected readonly savingGrace = signal(false);
  protected readonly graceError = computed(() =>
    isValidGraceDays(this.graceDays()) ? null : 'Los días deben estar entre 0 y 60',
  );

  /** The school's current year by default. */
  protected readonly year = linkedSignal(() => this.currentYear() ?? new Date().getFullYear());
  /** The previous, current and next school years (plus the selected one). */
  protected readonly years = computed(() => {
    const base = this.currentYear() ?? new Date().getFullYear();
    return [...new Set([base - 1, base, base + 1, this.year()])].sort((a, b) => a - b);
  });

  protected readonly resource = httpResource<SchoolPeriodsYear>(() => ({
    url: `/api/v1/periods/schools/${this.schoolId()}`,
    params: { year: String(this.year()) },
  }));
  protected readonly list = listState(this.resource);
  protected readonly data = computed(() => this.list.rows() ?? null);
  protected readonly periods = computed(() => this.data()?.periods ?? []);
  /** In calendar order unless a header says otherwise. */
  protected readonly query = tableQuery({ sort: { active: 'startDate', direction: 'asc' } });
  protected readonly view = clientRows(this.periods, this.query, {
    sort: {
      name: (p) => p.name,
      shortName: (p) => p.shortName,
      startDate: (p) => p.startDate,
      endDate: (p) => p.endDate,
    },
  });

  /** Own periods are edited row by row; global ones are read-only here. */
  protected readonly editable = computed(() => this.canManage() && !!this.data()?.custom);
  protected readonly hasActions = computed(() => this.editable() || this.canClose());
  protected readonly columns = computed(() => (this.hasActions() ? 7 : 6));

  /** "2026" or, when the periods cross into the next calendar year, "2026–2027". */
  protected readonly yearLabel = computed(() => {
    const periods = this.periods();
    if (!periods.length) return String(this.year());
    const first = Math.min(...periods.map((p) => +p.startDate.slice(0, 4)));
    const last = Math.max(...periods.map((p) => +p.endDate.slice(0, 4)));
    return first === last ? String(first) : `${first}–${last}`;
  });

  protected readonly actions: UiRowAction[] = [
    { id: 'edit', label: 'Editar', icon: 'pencil' },
    { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
  ];
  /** A period with grades can't be deleted. */
  protected readonly usedActions: UiRowAction[] = [{ id: 'edit', label: 'Editar', icon: 'pencil' }];
  private readonly closureActions: Record<string, UiRowAction> = {
    close: { id: 'close', label: 'Cerrar periodo', icon: 'lock' },
    reopen: { id: 'reopen', label: 'Reabrir periodo', icon: 'undo-2' },
    history: { id: 'history', label: 'Historial', icon: 'history' },
  };

  /** Each row's menu: edit and delete (own periods), then close or reopen and the history (CLOSE_PERIODS). */
  protected readonly rowActions = computed(() => {
    const rows = new Map<string, UiRowAction[]>();
    for (const period of this.periods()) {
      const own = this.editable() ? (period.usage ? this.usedActions : this.actions) : [];
      const closing = this.canClose() ? closureActionIds(period.state).map((id) => this.closureActions[id]) : [];
      // Delete is destructive and goes last; the closing actions come before it.
      rows.set(period.id, [...own.filter((a) => a.tone !== 'danger'), ...closing, ...own.filter((a) => a.tone === 'danger')]);
    }
    return rows;
  });

  protected actionsFor(period: SchoolPeriodRow): UiRowAction[] {
    return this.rowActions().get(period.id) ?? [];
  }

  protected stateOf(period: SchoolPeriodRow) {
    return PERIOD_STATE[period.state];
  }

  protected deadline(period: SchoolPeriodRow): string {
    return deadlineText(period.gradeDeadline, this.formats.current());
  }

  protected closedLine(period: SchoolPeriodRow): string {
    return closedByText(period.closedBy, period.closedAt as string, this.formats.current());
  }

  protected onRowAction(action: string, period: SchoolPeriodRow): void {
    if (action === 'edit') this.openForm(period);
    if (action === 'delete') this.remove(period);
    if (action === 'close') this.close(period);
    if (action === 'reopen') this.reopen(period);
    if (action === 'history') this.history(period);
  }

  /** FR-ASM-002.7: asks first; the API refuses a period that has not ended. */
  private close(period: SchoolPeriodRow): void {
    this.confirmAnd(
      'Cerrar periodo',
      `Al cerrar ${period.name}, nadie podrá modificar sus calificaciones, ni la administración, hasta que lo reabras.`,
      () => this.http.post(`/api/v1/periods/schools/${this.schoolId()}/${period.id}/close`, {}),
      `${period.name} cerrado`,
      { confirmText: 'Cerrar periodo', severity: 'warning' },
    );
  }

  /** FR-ASM-002.8: a reason of 3–300 characters, kept in the history. */
  private reopen(period: SchoolPeriodRow): void {
    this.modal
      .open<string | false, PeriodReopenForm>(PeriodReopenForm, { title: `Reabrir ${period.name}`, data: { name: period.name } })
      .closed.pipe(
        filter((reason): reason is string => typeof reason === 'string'),
        switchMap((reason) =>
          this.http.post(`/api/v1/periods/schools/${this.schoolId()}/${period.id}/reopen`, { reason }),
        ),
      )
      .subscribe({
        next: () => {
          this.resource.reload();
          this.toast.showSuccess(`${period.name} reabierto`);
        },
        error: (error) => this.showFailure(error),
      });
  }

  private history(period: SchoolPeriodRow): void {
    this.modal.open(PeriodHistory, {
      title: `Historial de ${period.name}`,
      data: { schoolId: this.schoolId(), periodId: period.id },
    });
  }

  /** FR-ASM-002.4: the new value applies right away to every period that is not closed. */
  protected saveGraceDays(event: Event): void {
    event.preventDefault();
    const days = this.graceDays();
    if (!isValidGraceDays(days)) {
      this.toast.showError('Los días deben estar entre 0 y 60');
      return;
    }
    this.savingGrace.set(true);
    this.http.patch('/api/v1/schools', { id: this.schoolId(), gradeGraceDays: days }).subscribe({
      next: () => {
        this.savedGraceDays.set(days);
        this.savingGrace.set(false);
        this.resource.reload();
        this.toast.showSuccess('Días para calificar guardados');
      },
      error: (error) => {
        this.savingGrace.set(false);
        this.showFailure(error);
      },
    });
  }

  protected add(): void {
    const periods = this.periods();
    const last = periods[periods.length - 1];
    this.openForm(undefined, last ? nextDay(last.endDate) : undefined);
  }

  private openForm(period?: SchoolPeriodRow, suggestedStart?: string): void {
    const d = this.data();
    if (!d) return;
    this.modal
      .open(SchoolPeriodForm, {
        title: period ? `Editar ${period.name}` : `Nuevo periodo ${d.year}`,
        data: { schoolId: this.schoolId(), year: d.year, custom: d.custom, period, suggestedStart },
      })
      .closed.subscribe((saved) => {
        if (saved) this.resource.reload();
      });
  }

  protected customize(): void {
    this.confirmAnd(
      'Usar periodos propios',
      `Se copiarán los periodos globales de ${this.year()} al colegio, con sus calificaciones y hábitos, ` +
        'para que puedas cambiarlos, agregar o eliminar periodos.',
      () => this.http.post(`/api/v1/periods/schools/${this.schoolId()}/customize`, { year: this.year() }),
      'El colegio ahora usa periodos propios',
    );
  }

  protected restore(): void {
    this.confirmAnd(
      'Volver a los periodos globales',
      `Se eliminarán los periodos propios de ${this.year()}. Si tienen calificaciones, pasarán al periodo global ` +
        'en la misma posición (solo posible si hay tantos periodos propios como globales).',
      () => this.http.post(`/api/v1/periods/schools/${this.schoolId()}/restore`, { year: this.year() }),
      'El colegio usa de nuevo los periodos globales',
    );
  }

  private remove(period: SchoolPeriodRow): void {
    this.confirmAnd(
      'Eliminar periodo',
      `¿Eliminar ${period.name}?`,
      () => this.http.delete(`/api/v1/periods/schools/${this.schoolId()}/${period.id}`),
      'Periodo eliminado',
    );
  }

  private confirmAnd(
    title: string,
    message: string,
    request: () => Observable<unknown>,
    done: string,
    options: Pick<Parameters<Confirmation['confirm']>[0], 'confirmText' | 'severity'> = {},
  ): void {
    this.confirmation
      .confirm({ title, message, ...options })
      .pipe(
        filter((confirmed: boolean) => confirmed === true),
        switchMap(request),
      )
      .subscribe({
        next: () => {
          this.resource.reload();
          this.toast.showSuccess(done);
        },
        error: (error) => this.showFailure(error),
      });
  }

  private showFailure(error: unknown): void {
    const msg = error instanceof HttpErrorResponse ? error.error?.message : null;
    this.toast.showError(typeof msg === 'string' ? msg : Array.isArray(msg) ? msg.join('. ') : 'No se pudo completar la acción');
  }
}
