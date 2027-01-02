import { Alert, Button, Icon, Loader, Toast, UiField, UiInput, UiRadio, UiSelect, UiTable } from '#/ui';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Prisma } from '@generated/prisma';
import { Subscription } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { loaded } from '../core/loaded';
import Store from '../core/store';
import { refusalText } from '../gradebook/refusal-text';
import { GROUPS_TEXTS } from './i18n/groups.texts';

/** A student as the group detail (`GET /class-groups/:id`) returns it. */
type Student = Prisma.StudentGetPayload<{
  include: { user: true };
}>;

type HabitMetric = Prisma.HabitMetricGetPayload<{ include: undefined }>;
type Period = Prisma.PeriodGetPayload<{ include: undefined }>;

type StudentEvaluation = {
  studentId: string;
  value: 'X' | 'R' | 'S' | null;
  comments: string;
};

@Component({
  selector: 'app-group-habits',
  imports: [Alert, UiTable, UiInput, UiRadio, UiSelect, Button, FormsModule, Loader, UiField, Icon],
  template: `
    <div class="space-y-4">
      <!-- Empty state: No metrics configured -->
      @if (habitMetrics.isLoading() || periods.isLoading()) {
        <lib-loader />
      } @else if (habitMetrics.error() || periods.error()) {
        <div uiAlert tone="danger" role="alert">
          <span>{{ t('habits.setupFailed') }}</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="reloadSetup()">{{ t('retry') }}</button>
        </div>
      } @else if (!metrics().length) {
        <div uiAlert>
          <ui-icon name="info" />
          <span>{{ t('habits.noMetrics') }}</span>
        </div>
      } @else {
        <!-- Selectors -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ui-field [label]="t('habits.period')">
            <select uiSelect id="habits-period" [(ngModel)]="selectedPeriodId" (ngModelChange)="onSelectionChange()">
              <option [value]="null" disabled selected>{{ t('habits.choosePeriod') }}</option>
              @for (period of periodOptions(); track period.id) {
                <option [value]="period.id">{{ period.name }} - {{ period.year }}</option>
              }
            </select>
          </ui-field>

          <ui-field [label]="t('habits.metric')">
            <select uiSelect id="habits-metric" [(ngModel)]="selectedMetricId" (ngModelChange)="onSelectionChange()">
              <option [value]="null" disabled selected>{{ t('habits.chooseMetric') }}</option>
              @for (metric of activeMetrics(); track metric.id) {
                <option [value]="metric.id">{{ metric.name }}</option>
              }
            </select>
          </ui-field>
        </div>

        <!-- Prompt to select period and metric -->
        @if (!selectedPeriodId() || !selectedMetricId()) {
          <div uiAlert tone="warning">
            <ui-icon name="triangle-alert" />
            <span>{{ t('habits.chooseBoth') }}</span>
          </div>
        } @else if (evaluationsLoading()) {
          <lib-loader />
        } @else if (loadError()) {
          <div uiAlert tone="danger" role="alert">
            <span>{{ loadErrorLine() }}</span>
            <button uiButton variant="ghost" size="sm" type="button" (click)="onSelectionChange()">
              {{ t('retry') }}
            </button>
          </div>
        } @else {
          <!-- Legend -->
          <div class="flex flex-wrap gap-4 items-center p-4 bg-surface-0 rounded-lg">
            <span class="font-semibold">{{ t('habits.legend') }}</span>
            <div class="flex gap-2 items-center">
              <input uiRadio tone="danger" size="sm" type="radio" disabled />
              <span><strong>X</strong> = {{ t('habits.values.X') }}</span>
            </div>
            <div class="flex gap-2 items-center">
              <input uiRadio tone="warning" size="sm" type="radio" disabled />
              <span><strong>R</strong> = {{ t('habits.values.R') }}</span>
            </div>
            <div class="flex gap-2 items-center">
              <input uiRadio tone="success" size="sm" type="radio" disabled />
              <span><strong>S</strong> = {{ t('habits.values.S') }}</span>
            </div>
          </div>

          <!-- Students Evaluation Table -->
          <div class="overflow-x-auto">
            <table uiTable zebra>
              <thead>
                <tr>
                  <th>{{ t('habits.student') }}</th>
                  <th>{{ t('habits.evaluation') }}</th>
                  <th>{{ t('habits.comments') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (student of rows(); track student.id) {
                  <tr>
                    <td>
                      <div class="flex items-center gap-3">
                        <div class="avatar avatar-placeholder">
                          <div
                            class="bg-neutral text-neutral-content w-8 rounded-full"
                            [style.background]="student.color"
                          >
                            <span class="text-xs">{{ student.initials }}</span>
                          </div>
                        </div>
                        <div>{{ student.name }}</div>
                      </div>
                    </td>
                    <td>
                      <div class="flex gap-4">
                        <label class="flex items-center gap-1 cursor-pointer">
                          <input
                            uiRadio
                            tone="danger"
                            size="sm"
                            type="radio"
                            [name]="'eval-' + student.id"
                            value="X"
                            [checked]="getValue(student.id) === 'X'"
                            (change)="updateValue(student.id, 'X')"
                          />
                          <span class="text-sm text-error font-semibold">X</span>
                        </label>
                        <label class="flex items-center gap-1 cursor-pointer">
                          <input
                            uiRadio
                            tone="warning"
                            size="sm"
                            type="radio"
                            [name]="'eval-' + student.id"
                            value="R"
                            [checked]="getValue(student.id) === 'R'"
                            (change)="updateValue(student.id, 'R')"
                          />
                          <span class="text-sm text-warning font-semibold">R</span>
                        </label>
                        <label class="flex items-center gap-1 cursor-pointer">
                          <input
                            uiRadio
                            tone="success"
                            size="sm"
                            type="radio"
                            [name]="'eval-' + student.id"
                            value="S"
                            [checked]="getValue(student.id) === 'S'"
                            (change)="updateValue(student.id, 'S')"
                          />
                          <span class="text-sm text-success font-semibold">S</span>
                        </label>
                      </div>
                    </td>
                    <td>
                      <input
                        uiInput
                        size="sm"
                        type="text"
                        [value]="getComments(student.id)"
                        (input)="updateComments(student.id, $any($event.target).value)"
                        [placeholder]="t('habits.commentsPlaceholder')"
                      />
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Save Button -->
          <div class="flex justify-end gap-2">
            <button uiButton [loading]="saving()" [disabled]="saving()" variant="primary" (click)="saveAll()">
              @if (saving()) {
                {{ t('habits.saving') }}
              } @else {
                <ui-icon name="save" />
                {{ t('habits.save') }}
              }
            </button>
          </div>
        }
      }
    </div>
  `,
})
export default class GroupHabits {
  public groupId = input.required<string>();
  public students = input.required<Student[]>();

  /** The endpoint sends the parts of a name, not the name or the initials. */
  protected readonly rows = computed(() =>
    this.students().map((s) => {
      const name = s.user?.name || [s.firstName, s.middleName, s.fatherName, s.motherName].filter(Boolean).join(' ');
      return {
        id: s.id,
        name,
        initials: `${s.firstName?.[0] ?? ''}${s.fatherName?.[0] ?? ''}`.toUpperCase(),
        color: s.user?.color || 'var(--ui-ink-subtle)',
      };
    }),
  );

  private http = inject(HttpClient);
  private toast = inject(Toast);
  private store = inject(Store);
  private i18n = inject(I18n);
  protected readonly t = this.i18n.area(GROUPS_TEXTS);

  // State
  public selectedPeriodId = signal<string | null>(null);
  public selectedMetricId = signal<string | null>(null);
  public evaluations = signal<Map<string, StudentEvaluation>>(new Map());
  public evaluationsLoading = signal(false);
  public saving = signal(false);
  protected readonly loadError = signal<unknown>(null);
  /** The load in flight; a newer selection replaces it. */
  private loading?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.loading?.unsubscribe());
  }

  /** The API's reason for a refusal, else our own words. */
  protected readonly loadErrorLine = loadErrorText(
    () => {
      const error = this.loadError();
      return error instanceof HttpErrorResponse && error.status < 500 ? error : null;
    },
    this.i18n.language,
    () => this.t('habits.loadFailed'),
  );

  /** Periods as the current school sees them (its overrides applied). */
  public periods = httpResource<Period[]>(
    () => {
      const schoolId = this.store.currentSchoolId();
      const params: Record<string, string> = schoolId ? { schoolId } : {};
      return { url: '/api/v1/periods', params };
    },
    { defaultValue: [] },
  );

  /** The habits the current school uses (its own or the global ones). */
  public habitMetrics = httpResource<HabitMetric[]>(
    () => {
      const schoolId = this.store.currentSchoolId();
      const params: Record<string, string> = schoolId ? { schoolId } : {};
      return { url: '/api/v1/habit-metrics', params };
    },
    { defaultValue: [] },
  );

  protected readonly periodOptions = computed(() => loaded(this.periods) ?? []);
  protected readonly metrics = computed(() => loaded(this.habitMetrics) ?? []);

  // Filter active metrics only
  public activeMetrics = computed(() => this.metrics().filter((m) => m.active));

  protected reloadSetup() {
    this.periods.reload();
    this.habitMetrics.reload();
  }

  onSelectionChange() {
    const periodId = this.selectedPeriodId();
    const metricId = this.selectedMetricId();

    if (!periodId || !metricId) {
      return;
    }

    this.loadEvaluations(this.groupId(), periodId, metricId);
  }

  loadEvaluations(groupId: string, periodId: string, metricId: string) {
    this.evaluationsLoading.set(true);
    this.loadError.set(null);
    this.loading?.unsubscribe();

    this.loading = this.http
      .get<
        Array<{
          habitMetricId: string;
          studentEvaluations?: Array<{
            studentId?: string;
            value?: 'X' | 'R' | 'S' | null;
            comments?: string | null;
          }>;
        }>
      >('/api/v1/habit-evaluations/by-group', {
        params: { classGroupId: groupId, periodId },
      })
      .subscribe({
        next: (habitEvaluationsByGroup) => {
          this.evaluationsLoading.set(false);

          const evaluation = habitEvaluationsByGroup?.find((e) => e.habitMetricId === metricId);

          // Initialize evaluations map
          const evalMap = new Map<string, StudentEvaluation>();

          if (evaluation?.studentEvaluations) {
            // Load existing evaluations
            evaluation.studentEvaluations.forEach((se) => {
              if (se.studentId) {
                evalMap.set(se.studentId, {
                  studentId: se.studentId,
                  value: se.value ?? null,
                  comments: se.comments || '',
                });
              }
            });
          } else {
            // Initialize empty evaluations for all students
            this.students().forEach((student) => {
              evalMap.set(student.id, {
                studentId: student.id,
                value: null,
                comments: '',
              });
            });
          }

          this.evaluations.set(evalMap);
        },
        error: (error: unknown) => {
          this.evaluationsLoading.set(false);
          this.loadError.set(error);
        },
      });
  }

  getValue(studentId: string): 'X' | 'R' | 'S' | null {
    return this.evaluations().get(studentId)?.value ?? null;
  }

  getComments(studentId: string): string {
    return this.evaluations().get(studentId)?.comments ?? '';
  }

  updateValue(studentId: string, value: 'X' | 'R' | 'S') {
    const current = this.evaluations().get(studentId) || {
      studentId,
      value: null,
      comments: '',
    };
    this.evaluations().set(studentId, { ...current, value });
  }

  updateComments(studentId: string, comments: string) {
    const current = this.evaluations().get(studentId) || {
      studentId,
      value: null,
      comments: '',
    };
    this.evaluations().set(studentId, { ...current, comments });
  }

  saveAll() {
    if (this.saving()) return;
    const periodId = this.selectedPeriodId();
    const metricId = this.selectedMetricId();

    if (!periodId || !metricId) {
      this.toast.showError(this.t('habits.missingSelection'));
      return;
    }

    // Filter out students without evaluations
    const studentEvaluations = Array.from(this.evaluations().values())
      .filter((e) => e.value !== null)
      .map((e) => ({
        studentId: e.studentId,
        value: e.value!,
        comments: e.comments || null,
      }));

    if (studentEvaluations.length === 0) {
      this.toast.showError(this.t('habits.nothingEvaluated'));
      return;
    }

    this.saving.set(true);

    this.http
      .post('/api/v1/habit-evaluations', {
        classGroupId: this.groupId(),
        periodId,
        habitMetricId: metricId,
        studentEvaluations,
        published: false,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.showSuccess(this.t('habits.saved'));
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.toast.showError(refusalText(error, this.t('habits.saveFailed')));
        },
      });
  }
}
