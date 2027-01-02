import { Alert, AppDatePipe, AppNumberPipe, Badge, BadgeTone, Button, Meter, UiField, UiNum, UiSelect, UiTable, Formats } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, input, linkedSignal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { COURSE_TEXTS } from './i18n/course.texts';

/** `GET /api/v1/courses/:id/grades-summary` (ACA-001-S07, FR .14). */
interface CourseGradesSummary {
  periods: { id: string; name: string }[];
  periodId: string | null;
  scale: { maximum: number; minimumApproval: number } | null;
  average: number | null;
  band: 'AL_DIA' | 'EN_RIESGO' | null;
  buckets: { id: string; name: string; weight: number; average: number | null }[];
  grades: {
    id: string;
    title: string;
    bucket: string;
    date: string;
    comment: string | null;
    score: number | null;
    excused: boolean;
  }[];
}

const BAND: Record<'AL_DIA' | 'EN_RIESGO', { label: 'grades.onTrack' | 'grades.atRisk'; tone: BadgeTone }> = {
  AL_DIA: { label: 'grades.onTrack', tone: 'success' },
  EN_RIESGO: { label: 'grades.atRisk', tone: 'danger' },
};

/**
 * A student's grades in a course (ACA-001 FR .14): the period average on the plan's scale with its
 * band and the pass mark, one bar per category, and the published grades. *Resumen* shows it
 * `compact`: current period, no switcher, no table (FR .12).
 */
@Component({
  selector: 'app-course-grades-summary',
  imports: [Alert, AppDatePipe, AppNumberPipe, Badge, Button, FormsModule, Meter, UiField, UiNum, UiSelect, UiTable],
  template: `
    @if (data(); as s) {
      @if (!compact() && s.periods.length) {
        <ui-field [label]="t('grades.period')" class="mb-4 w-48">
          <select uiSelect [ngModel]="s.periodId ?? ''" (ngModelChange)="periodId.set($event)">
            @for (period of s.periods; track period.id) {
              <option [value]="period.id">{{ period.name }}</option>
            }
          </select>
        </ui-field>
      }
      <div class="grid gap-6 md:grid-cols-[minmax(0,1fr)_2fr]">
        <section aria-labelledby="grades-average" class="rounded-box bg-surface-0 p-4">
          <h3 id="grades-average" class="text-xs text-ink-muted">{{ t('grades.average') }}</h3>
          @if (!s.scale) {
            <p class="mt-1 text-2xl font-semibold text-ink-muted">—</p>
            <p class="text-xs text-ink-muted">{{ t('grades.noScale') }}</p>
          } @else if (s.average === null) {
            <p class="mt-1 text-2xl font-semibold text-ink-muted">—</p>
            <p class="text-xs text-ink-muted">{{ t('grades.noGrades') }}</p>
          } @else {
            <p class="mt-1 flex items-center gap-2">
              <span class="text-2xl font-semibold type-num text-ink-strong">{{ s.average | appNumber: 1 : 1 }}</span>
              <span class="text-sm text-ink-muted">/ {{ s.scale.maximum }}</span>
              @if (s.band) {
                <span uiBadge size="sm" [tone]="band[s.band].tone">{{ t(band[s.band].label) }}</span>
              }
            </p>
            <p class="text-xs text-ink-muted">{{ t('grades.passing', { grade: (s.scale.minimumApproval | appNumber: 1 : 1) ?? '' }) }}</p>
          }
        </section>
        <section aria-labelledby="grades-buckets">
          <h3 id="grades-buckets" class="mb-2 text-xs text-ink-muted">{{ t('grades.byCategory') }}</h3>
          <ul class="flex flex-col gap-3">
            @for (bucket of s.buckets; track bucket.id) {
              <li>
                <p class="flex items-center justify-between text-sm">
                  <span class="text-ink-strong"
                    >{{ bucket.name }} <span class="text-ink-muted">· {{ weight(bucket.weight) }}</span></span
                  >
                  <span class="type-num" [class.text-ink-muted]="bucket.average === null">
                    {{ bucket.average === null ? t('grades.noGrades') : (bucket.average | appNumber: 1 : 1) }}
                  </span>
                </p>
                @if (s.scale && bucket.average !== null) {
                  <ui-meter
                    [value]="bucket.average"
                    [max]="s.scale.maximum"
                    [label]="t('grades.meter', { category: bucket.name, average: (bucket.average | appNumber: 1 : 1) ?? '', maximum: s.scale.maximum })"
                    [showLabel]="false"
                    [tone]="bucket.average < s.scale.minimumApproval ? 'danger' : 'success'"
                  />
                }
              </li>
            } @empty {
              <li class="text-sm text-ink-muted">{{ t('grades.noCategories') }}</li>
            }
          </ul>
        </section>
      </div>
      @if (!compact()) {
        <div class="mt-6 overflow-x-auto">
          <table uiTable density="compact" [attr.aria-label]="t('grades.published')">
            <thead>
              <tr>
                <th>{{ t('grades.grade') }}</th>
                <th>{{ t('grades.category') }}</th>
                <th>{{ t('grades.date') }}</th>
                <th>{{ t('grades.comment') }}</th>
                <th uiNum>{{ t('grades.score') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (grade of s.grades; track grade.id) {
                <tr>
                  <td class="font-medium text-ink-strong">{{ grade.title }}</td>
                  <td>{{ grade.bucket }}</td>
                  <td>{{ grade.date | appDate: 'date' : 'UTC' }}</td>
                  <td class="text-sm text-ink-muted">{{ grade.comment }}</td>
                  <td uiNum [class.text-error]="isBelow(grade.score, s)">
                    {{ grade.excused ? t('grades.excused') : grade.score === null ? '—' : (grade.score | appNumber: 1 : 1) }}
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="text-center text-sm text-ink-muted">
                    {{ t('grades.nonePublished') }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    } @else if (summary.error()) {
      <div uiAlert tone="danger" role="alert">
        <span class="flex-1">{{ t('grades.loadFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="summary.reload()">{{ t('retry') }}</button>
      </div>
    }
  `,
})
export class CourseGradesSummaryView {
  protected readonly formats = inject(Formats);
  protected readonly t = inject(I18n).area(COURSE_TEXTS);

  protected weight(value: number): string {
    return this.formats.current().percent(value / 100);
  }
  readonly courseId = input.required<string>();
  /** Parents: the child; students: themselves. */
  readonly studentId = input<string | null>(null);
  /** Resumen (FR .12): current period, without the switcher and the table. */
  readonly compact = input(false);

  protected readonly band = BAND;
  /** '' = the current period. */
  protected readonly periodId = linkedSignal<string, string>({ source: this.courseId, computation: () => '' });

  protected readonly summary = httpResource<CourseGradesSummary>(() => {
    const params: Record<string, string> = {};
    if (this.periodId()) params['periodId'] = this.periodId();
    if (this.studentId()) params['studentId'] = this.studentId() as string;
    return { url: `/api/v1/courses/${this.courseId()}/grades-summary`, params };
  });

  protected readonly data = computed(() => loaded(this.summary));

  protected isBelow(score: number | null, s: CourseGradesSummary): boolean {
    return score !== null && !!s.scale && score < s.scale.minimumApproval;
  }
}
