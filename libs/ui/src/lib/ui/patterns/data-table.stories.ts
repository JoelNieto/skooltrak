import { Component, computed, input, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Meta, StoryObj } from '@storybook/angular';
import { Badge, BadgeTone } from '../components/badge';
import { Button } from '../components/button';
import { UiCheckbox, UiChoice, UiField, UiSelect } from '../components/field';
import { UiFilterMenu } from '../components/filter-menu';
import { Icon } from '../components/icon';
import { UiRowAction, UiRowActions } from '../components/row-actions';
import { UiSortHeader, UiTable } from '../components/table';
import { UiPaginator, UiTablePanel } from '../components/table-panel';
import { UiTableEmpty, UiTableError, UiTableNoResults, UiTableSkeleton } from '../components/table-states';
import { UiFilterChip, UiTableCount, UiTableSearch, UiTableToolbar } from '../components/table-toolbar';
import { listState } from '../services/list-state';
import { normalizeSearch, tableQuery } from '../services/table-query';

type Status = 'Al día' | 'Pendiente' | 'En riesgo';
interface Student {
  name: string;
  group: string;
  average: number;
  status: Status;
}

const STUDENTS: Student[] = [
  { name: 'María González', group: '7° A', average: 4.6, status: 'Al día' },
  { name: 'Juan Pérez', group: '7° A', average: 3.4, status: 'Pendiente' },
  { name: 'Camila Ortiz', group: '7° B', average: 2.8, status: 'En riesgo' },
  { name: 'Andrés Rojas', group: '7° B', average: 4.1, status: 'Al día' },
  { name: 'Valentina Castillo', group: '7° A', average: 3.9, status: 'Al día' },
  { name: 'Santiago Herrera', group: '7° C', average: 3.1, status: 'Pendiente' },
  { name: 'Isabella Moreno', group: '7° C', average: 4.8, status: 'Al día' },
  { name: 'Mateo Ramírez', group: '7° B', average: 2.6, status: 'En riesgo' },
  { name: 'Sofía Delgado', group: '7° A', average: 4.3, status: 'Al día' },
  { name: 'Daniel Vargas', group: '7° C', average: 3.6, status: 'Pendiente' },
];
const TONE: Record<Status, BadgeTone> = { 'Al día': 'success', Pendiente: 'warning', 'En riesgo': 'danger' };
const ACTIONS: UiRowAction[] = [
  { id: 'view', label: 'Ver perfil', icon: 'eye' },
  { id: 'message', label: 'Escribir a la familia', icon: 'mail' },
  { id: 'edit', label: 'Editar', icon: 'pencil' },
  { id: 'remove', label: 'Quitar del grupo', icon: 'trash-2', tone: 'danger' },
];

type DemoState = 'ready' | 'loading' | 'error' | 'empty';

/**
 * Reference composition, the one every list page follows: tableQuery() holds search, filters, sort
 * and page; ui-table-panel frames toolbar (search, filter menu, count, chips), table (sortable
 * headers, row actions, loading / error / empty / no-results states) and paginator. Rows come from a
 * "server" with simulated latency through listState: the skeleton shows only on a first load slower
 * than 200ms, and later pages, searches, filters and sorts keep the rows on screen, dimmed.
 */
@Component({
  selector: 'ui-data-table-demo',
  imports: [
    Badge,
    Button,
    FormsModule,
    Icon,
    UiCheckbox,
    UiChoice,
    UiField,
    UiFilterChip,
    UiFilterMenu,
    UiPaginator,
    UiRowActions,
    UiSelect,
    UiSortHeader,
    UiTable,
    UiTableCount,
    UiTableEmpty,
    UiTableError,
    UiTableNoResults,
    UiTablePanel,
    UiTableSearch,
    UiTableSkeleton,
    UiTableToolbar,
  ],
  template: `
    <div class="flex max-w-4xl flex-col gap-4">
      <div class="flex justify-end">
        <button uiButton variant="primary" type="button">
          <ui-icon name="plus" class="text-base" />Agregar estudiante
        </button>
      </div>
      <ui-table-panel>
        <ui-table-toolbar label="Filtrar estudiantes">
          <ui-table-search [query]="query" placeholder="Buscar estudiante" />
          <ui-filter-menu [activeCount]="query.activeFilters()" (clear)="query.clearFilters()">
            <fieldset>
              <legend>Grupo</legend>
              @for (g of groups; track g) {
                <ui-choice [label]="g">
                  <input
                    type="checkbox"
                    uiCheckbox
                    [checked]="query.filters.groups().includes(g)"
                    (change)="toggleGroup(g)"
                  />
                </ui-choice>
              }
            </fieldset>
            <fieldset>
              <legend>Estado</legend>
              @for (st of statuses; track st) {
                <ui-choice [label]="st">
                  <input
                    type="checkbox"
                    uiCheckbox
                    [checked]="query.filters.statuses().includes(st)"
                    (change)="toggleStatus(st)"
                  />
                </ui-choice>
              }
            </fieldset>
            <ui-field label="Promedio">
              <select uiSelect [(ngModel)]="query.filters.band">
                @for (b of bands; track b.value) {
                  <option [value]="b.value">{{ b.label }}</option>
                }
              </select>
            </ui-field>
          </ui-filter-menu>
          <ui-table-count [total]="list.rows()?.total" one="estudiante" other="estudiantes" />
          @if (query.activeFilters()) {
            <ng-container uiToolbarChips>
              @for (g of query.filters.groups(); track g) {
                <ui-filter-chip [label]="'Grupo: ' + g" (remove)="toggleGroup(g)" />
              }
              @for (st of query.filters.statuses(); track st) {
                <ui-filter-chip [label]="'Estado: ' + st" (remove)="toggleStatus(st)" />
              }
              @if (query.filters.band()) {
                <ui-filter-chip [label]="'Promedio: ' + bandLabel()" (remove)="query.filters.band.set('')" />
              }
              <button uiButton variant="ghost" size="sm" type="button" (click)="query.clear()">Limpiar filtros</button>
            </ng-container>
          }
        </ui-table-toolbar>
        <table uiTable rowHover [(sort)]="query.sort" [attr.aria-busy]="results.isLoading()">
          <thead>
            <tr>
              <th uiSortHeader="name">Estudiante</th>
              <th uiSortHeader="group">Grupo</th>
              <th uiSortHeader="average" class="text-right">Promedio</th>
              <th>Estado</th>
              <th class="w-12"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          @switch (list.phase()) {
            @case ('skeleton') {
              <tbody uiTableSkeleton [columns]="5" [rows]="query.pageSize()"></tbody>
            }
            @case ('error') {
              <tbody>
                <tr uiTableError [columns]="5" (retry)="results.reload()"></tr>
              </tbody>
            }
            @case ('ready') {
              <tbody>
                @for (s of list.rows()?.rows; track s.name) {
                  <tr>
                    <td>{{ s.name }}</td>
                    <td>{{ s.group }}</td>
                    <td class="text-right tabular-nums">{{ s.average.toFixed(1) }}</td>
                    <td>
                      <span uiBadge size="sm" [tone]="tone[s.status]">{{ s.status }}</span>
                    </td>
                    <td class="text-right">
                      <ui-row-actions
                        [actions]="actions"
                        [label]="'Acciones para ' + s.name"
                        (action)="last.set($event + ' · ' + s.name)"
                      />
                    </td>
                  </tr>
                } @empty {
                  @if (query.filtered()) {
                    <tr uiTableNoResults [columns]="5" (clear)="query.clear()"></tr>
                  } @else {
                    <tr
                      uiTableEmpty
                      [columns]="5"
                      icon="users"
                      title="Aún no hay estudiantes en este grupo"
                      description="Importa la lista desde un CSV o agrégalos uno por uno."
                    >
                      <button uiButton size="sm" variant="primary" type="button">Agregar estudiante</button>
                    </tr>
                  }
                }
              </tbody>
            }
          }
        </table>
        <ui-paginator [query]="query" [total]="list.rows()?.total ?? 0" />
      </ui-table-panel>
      <p class="text-sm text-ink-muted" aria-live="polite">Última acción: {{ last() || '—' }}</p>
    </div>
  `,
})
class DataTableDemo {
  readonly state = input<DemoState>('ready');
  /** Simulated response time (ms). */
  readonly latency = input(0);

  protected readonly groups = ['7° A', '7° B', '7° C'];
  protected readonly statuses: Status[] = ['Al día', 'Pendiente', 'En riesgo'];
  protected readonly tone = TONE;
  protected readonly actions = ACTIONS;

  protected readonly bands = [
    { value: '', label: 'Cualquiera', min: 0, max: 5.1 },
    { value: 'low', label: 'Menos de 3.0', min: 0, max: 3 },
    { value: 'mid', label: '3.0 a 3.9', min: 3, max: 4 },
    { value: 'high', label: '4.0 o más', min: 4, max: 5.1 },
  ];
  protected readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    pageSize: 5,
    pageSizes: [5, 10, 25],
    filters: { groups: [] as string[], statuses: [] as Status[], band: '' },
  });
  protected readonly last = signal('');

  private readonly rows = computed(() => (this.state() === 'empty' ? [] : STUDENTS));
  protected readonly bandLabel = computed(
    () => this.bands.find((b) => b.value === this.query.filters.band())?.label ?? '',
  );

  /** The "server": filters and sorts after `latency`; the loading state never answers, error fails. */
  protected readonly results = resource({
    params: () => ({
      state: this.state(),
      rows: this.rows(),
      ...this.query.params(),
      ...this.query.filterValues(),
    }),
    loader: async ({ params: p, abortSignal }) => {
      await new Promise<void>((resolve, reject) => {
        const t = p.state === 'loading' ? undefined : setTimeout(resolve, this.latency());
        abortSignal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(abortSignal.reason);
        });
      });
      if (p.state === 'error') throw new Error('No se pudo cargar la lista');
      const band = this.bands.find((b) => b.value === p.band) ?? this.bands[0];
      const term = normalizeSearch(p.search ?? '');
      const filtered = p.rows.filter(
        (s) =>
          (!term || normalizeSearch(s.name).includes(term)) &&
          (!p.groups.length || p.groups.includes(s.group)) &&
          (!p.statuses.length || p.statuses.includes(s.status)) &&
          s.average >= band.min &&
          s.average < band.max,
      );
      const key = p.orderBy as keyof Student;
      const dir = p.orderDirection === 'asc' ? 1 : -1;
      const sorted = [...filtered].sort((a, b) => (a[key] > b[key] ? dir : a[key] < b[key] ? -dir : 0));
      const start = (p.page - 1) * p.pageSize;
      return { rows: sorted.slice(start, start + p.pageSize), total: filtered.length };
    },
  });
  protected readonly list = listState(this.results);

  protected toggleGroup(group: string): void {
    this.query.filters.groups.update((v) => (v.includes(group) ? v.filter((g) => g !== group) : [...v, group]));
  }

  protected toggleStatus(status: Status): void {
    this.query.filters.statuses.update((v) => (v.includes(status) ? v.filter((s) => s !== status) : [...v, status]));
  }
}

const meta: Meta<DataTableDemo> = {
  title: 'Patterns/Data table',
  component: DataTableDemo,
  argTypes: {
    state: { control: 'inline-radio', options: ['ready', 'loading', 'error', 'empty'] },
    latency: { control: { type: 'range', min: 0, max: 2000, step: 50 } },
  },
  args: { state: 'ready', latency: 120 },
};

export default meta;
type Story = StoryObj<DataTableDemo>;

/** Search, filter (chips show what's active), sort and act on rows. Filter to nothing to see "no results". */
export const Interactive: Story = {};
/** A slow connection: the skeleton on the first load, then the rows stay (dimmed) while results load. */
export const SlowNetwork: Story = { args: { latency: 900 } };
export const Loading: Story = { args: { state: 'loading' } };
export const LoadFailed: Story = { args: { state: 'error' } };
export const NoStudentsYet: Story = { args: { state: 'empty' } };
