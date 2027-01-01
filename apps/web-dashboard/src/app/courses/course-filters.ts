import {
  Button,
  Chip,
  ChipCount,
  listState,
  Skeleton,
  TableQuery,
  tableQuery,
  UiField,
  UiFilterChip,
  UiFilterMenu,
  UiSelect,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Degree, StudyPlan } from '@generated/prisma';
import { toFetchQueryParams, toFetchQueryRecord } from '../core/fetch-query-params';
import { I18n } from '../core/i18n/i18n';
import { OTHER_AREAS } from './course-areas';
import { COURSES_TEXTS } from './i18n/courses.texts';
import { loaded } from '../core/loaded';
import { PaginatedResponse } from '../core/pagination-meta';
import Store from '../core/store';
import { SubjectCombobox } from '../shared/subject-combobox';
import { NO_TEACHER, TeacherCombobox } from '../shared/teacher-combobox';

/**
 * The filters of the course lists (ACA-002): `/admin/courses` (the full set) and `/courses` for
 * staff (FR-ACA-002.10, .11). One state and three pieces, so the two pages cannot drift:
 *
 *   readonly filters = new CourseFilterState({ full: true, sortKeys: ['name'] });
 *   <ui-table-toolbar>
 *     <ui-table-search [query]="filters.query" />
 *     <app-course-filter-menu [state]="filters" />
 *     <ui-table-count … />
 *     @if (filters.query.activeFilters()) { <app-course-filter-chips uiToolbarChips [state]="filters" /> }
 *   </ui-table-toolbar>
 *   <app-course-quick-chips [state]="filters" />
 *
 * The toolbar and the list stay with each page: the toolbar's slots only take direct children, and
 * the list is a table in one page and a card grid in the other.
 */

/** The chip counts of `GET /api/v1/courses/facets` (ACA-002 FR .5–.7). */
export interface CourseFacets {
  areas: { key: string; label: string; count: number }[];
  needs: { noTeacher: number; noStudents: number; noSchedule: number };
}

export type CourseNeed = 'no-teacher' | 'no-students' | 'no-schedule';

const STAFF_FILTERS = { degreeId: '', studyPlanId: '', subjectId: '', area: '' };
const ADMIN_FILTERS = { ...STAFF_FILTERS, teacherId: '', needs: '' };

export type CourseFilterValues = typeof ADMIN_FILTERS;

export interface CourseFilterOptions {
  /**
   * The whole set: with the "Docente" filter and "Necesitan atención" (BR-ACA-002.12: callers with
   * MANAGE_COURSES). Otherwise those two do not exist: not in the menu, not in the URL, not in the requests.
   */
  full: boolean;
  /** The list's `uiSortHeader` values; the first is `name`, the default sort. */
  sortKeys: readonly string[];
  pageSizes?: readonly number[];
  /** Lets the page hold the requests back (e.g. students and parents, who get another view). Default: always. */
  enabled?: () => boolean;
}

/** The state of the course filters: the table query, the lists the menu offers and the chips' counts. */
export class CourseFilterState {
  readonly #store = inject(Store);
  readonly #t = inject(I18n).area(COURSES_TEXTS);

  readonly #enabled: () => boolean;
  readonly full: boolean;
  readonly query: TableQuery<CourseFilterValues>;

  readonly #studyPlans = httpResource<StudyPlan[]>(
    () => {
      const schoolId = this.#store.currentSchoolId();
      return schoolId && this.#enabled() ? { url: '/api/v1/study-plans/by-school', params: { schoolId } } : undefined;
    },
    { defaultValue: [] },
  );

  readonly #degrees = httpResource<Degree[]>(
    () => {
      const schoolId = this.#store.currentSchoolId();
      return schoolId && this.#enabled() ? { url: '/api/v1/degrees/by-school', params: { schoolId } } : undefined;
    },
    { defaultValue: [] },
  );

  /** Subjects and teachers by name, for the chips (the filter menu's comboboxes load their own options). */
  readonly #subjects = httpResource<PaginatedResponse<{ id: string; name: string }>>(() =>
    this.#enabled()
      ? { url: '/api/v1/subjects', params: toFetchQueryParams({ pageSize: 100, orderBy: 'name' }) }
      : undefined,
  );
  readonly #teachers = httpResource<PaginatedResponse<{ id: string; name: string }>>(() =>
    this.full && this.#enabled()
      ? {
          url: '/api/v1/teachers',
          params: toFetchQueryParams({ pageSize: 100, orderBy: 'name', orderDirection: 'asc' }),
        }
      : undefined,
  );

  /** Counts for the chips: same search and filters as the list, so they follow it (FR-ACA-002.7). */
  readonly facets = httpResource<CourseFacets>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId || !this.#enabled()) {
      return undefined;
    }
    const { search } = this.query.params();
    return {
      url: '/api/v1/courses/facets',
      params: toFetchQueryRecord({ search, schoolId, ...this.query.filterValues() }),
    };
  });
  /** The previous counts stay while the next ones load, so the chips don't blink. */
  readonly #facetsList = listState(this.facets);

  readonly degreeOptions = computed(() => loaded(this.#degrees) ?? []);

  /** The plans the "Plan de estudios" filter offers: those of the chosen grade (BR-ACA-002.4). */
  readonly planOptions = computed(() => {
    const degreeId = this.query.filters.degreeId();
    const plans = loaded(this.#studyPlans) ?? [];
    return degreeId ? plans.filter((plan) => plan.degreeId === degreeId) : plans;
  });

  /** Names of the selected filters, for their chips. */
  readonly selectedDegreeName = computed(
    () => this.degreeOptions().find((x) => x.id === this.query.filters.degreeId())?.name ?? '',
  );
  readonly selectedStudyPlanName = computed(
    () => (loaded(this.#studyPlans) ?? []).find((x) => x.id === this.query.filters.studyPlanId())?.name ?? '',
  );
  readonly selectedSubjectName = computed(
    () => (loaded(this.#subjects)?.data ?? []).find((x) => x.id === this.query.filters.subjectId())?.name ?? '',
  );
  /** The chosen teacher, unless it is "none" (that one shows as the "Sin docente" quick chip). */
  readonly namedTeacherId = computed(() => {
    const id = this.query.filters.teacherId?.() ?? '';
    return id === NO_TEACHER ? '' : id;
  });
  readonly teacherChipLabel = computed(() =>
    this.#t('filters.teacherChip', {
      name: (loaded(this.#teachers)?.data ?? []).find((x) => x.id === this.namedTeacherId())?.name ?? '',
    }),
  );

  /** First load of the counts: the quick-chip row holds its place meanwhile, so the list doesn't jump when they arrive. */
  readonly facetsPending = computed(() => this.#facetsList.rows() === undefined && !this.facets.error());

  /** The subjects' areas are the school's words; the chip for courses without one is ours. */
  readonly areas = computed(() =>
    (this.#facetsList.rows()?.areas ?? []).map((area) =>
      area.key === OTHER_AREAS ? { ...area, label: this.#t('otherAreas') } : area,
    ),
  );
  readonly totalAreaCount = computed(() => this.areas().reduce((sum, area) => sum + area.count, 0));
  /**
   * The "Necesitan atención" chips with something to show (FR-ACA-002.6); none unless `full`.
   * "Sin docente" is the teacher filter's "none" (BR .5), the other two the `needs` filter.
   */
  readonly attention = computed(() => {
    const needs = this.#facetsList.rows()?.needs;
    if (!needs || !this.full) return [];
    const { teacherId, needs: chosen } = this.query.filters;
    const chips: { key: CourseNeed; label: string; count: number; pressed: boolean }[] = [
      { key: 'no-teacher', label: this.#t('filters.noTeacher'), count: needs.noTeacher, pressed: teacherId() === NO_TEACHER },
      { key: 'no-students', label: this.#t('filters.noStudents'), count: needs.noStudents, pressed: chosen() === 'no-students' },
      { key: 'no-schedule', label: this.#t('filters.noSchedule'), count: needs.noSchedule, pressed: chosen() === 'no-schedule' },
    ];
    return chips.filter((chip) => chip.count > 0 || chip.pressed);
  });

  constructor(options: CourseFilterOptions) {
    this.full = options.full;
    this.#enabled = options.enabled ?? (() => true);
    // Without the admin keys, a hand-edited `?teacherId=` or `?needs=` is not read from the URL (BR .12).
    // The type keeps them: the pieces below only touch them when `full`.
    this.query = tableQuery({
      sort: { active: 'name', direction: 'asc' },
      pageSizes: options.pageSizes,
      filters: (options.full ? ADMIN_FILTERS : STAFF_FILTERS) as CourseFilterValues,
      // FR-ACA-002.9: the view lives in the URL.
      url: { sortKeys: options.sortKeys },
    });

    // BR-ACA-002.4: changing the grade clears a plan that is not one of its plans.
    effect(() => {
      const plans = loaded(this.#studyPlans) ?? [];
      const planId = this.query.filters.studyPlanId();
      if (this.query.filters.degreeId() && planId && plans.length && !this.planOptions().some((p) => p.id === planId)) {
        this.query.filters.studyPlanId.set('');
      }
    });
  }

  /** Sets or clears a "Necesitan atención" chip; "Sin docente" is the teacher filter's "none" (BR .5). */
  toggleNeed(need: CourseNeed): void {
    const { teacherId, needs } = this.query.filters;
    if (need === 'no-teacher') {
      teacherId.set(teacherId() === NO_TEACHER ? '' : NO_TEACHER);
    } else {
      needs.set(needs() === need ? '' : need);
    }
  }

  /** "Exactas, 3 cursos": the chip's name for assistive tech, whose count is aria-hidden. */
  countLabel(label: string, count: number): string {
    return count === 1 ? this.#t('filters.countOne', { label }) : this.#t('filters.countMany', { label, count });
  }
}

/** The contents of the "Filtros" menu: Grado, Plan de estudios, Asignatura and (`full`) Docente. */
@Component({
  selector: 'app-course-filter-menu',
  imports: [FormsModule, SubjectCombobox, TeacherCombobox, UiField, UiFilterMenu, UiSelect],
  host: { style: 'display: contents' },
  template: `
    <ui-filter-menu [activeCount]="state().query.activeFilters()" (clear)="state().query.clearFilters()">
      <ui-field [label]="t('filters.degree')">
        <select uiSelect [(ngModel)]="state().query.filters.degreeId">
          <option value="">{{ t('filters.allDegrees') }}</option>
          @for (degree of state().degreeOptions(); track degree.id) {
            <option [value]="degree.id">{{ degree.name }}</option>
          }
        </select>
      </ui-field>
      <ui-field [label]="t('filters.studyPlan')">
        <select uiSelect [(ngModel)]="state().query.filters.studyPlanId">
          <option value="">{{ t('filters.allPlans') }}</option>
          @for (studyPlan of state().planOptions(); track studyPlan.id) {
            <option [value]="studyPlan.id">{{ studyPlan.name }}</option>
          }
        </select>
      </ui-field>
      <ui-field [label]="t('filters.subject')">
        <app-subject-combobox [(value)]="state().query.filters.subjectId" [creatable]="false" />
      </ui-field>
      @if (state().full) {
        <ui-field [label]="t('filters.teacher')">
          <app-teacher-combobox [(value)]="state().query.filters.teacherId" withNone />
        </ui-field>
      }
    </ui-filter-menu>
  `,
})
export class CourseFilterMenu {
  protected readonly t = inject(I18n).area(COURSES_TEXTS);
  readonly state = input.required<CourseFilterState>();
}

/**
 * One removable chip per menu filter, and "Limpiar filtros". Goes in the toolbar's chips slot:
 * `<app-course-filter-chips uiToolbarChips [state]="filters" />`.
 */
@Component({
  selector: 'app-course-filter-chips',
  imports: [Button, UiFilterChip],
  host: { style: 'display: contents' },
  template: `
    @if (state().query.filters.degreeId()) {
      <ui-filter-chip
        [label]="t('filters.degreeChip', { name: state().selectedDegreeName() })"
        (remove)="state().query.filters.degreeId.set('')"
      />
    }
    @if (state().query.filters.studyPlanId()) {
      <ui-filter-chip
        [label]="t('filters.planChip', { name: state().selectedStudyPlanName() })"
        (remove)="state().query.filters.studyPlanId.set('')"
      />
    }
    @if (state().query.filters.subjectId()) {
      <ui-filter-chip
        [label]="t('filters.subjectChip', { name: state().selectedSubjectName() })"
        (remove)="state().query.filters.subjectId.set('')"
      />
    }
    <!-- "Sin docente", the area and the needs show as the pressed quick chips. -->
    @if (state().namedTeacherId()) {
      <ui-filter-chip [label]="state().teacherChipLabel()" (remove)="state().query.filters.teacherId.set('')" />
    }
    <button uiButton variant="ghost" size="sm" type="button" (click)="state().query.clear()">{{ t('filters.clear') }}</button>
  `,
})
export class CourseFilterChips {
  protected readonly t = inject(I18n).area(COURSES_TEXTS);
  readonly state = input.required<CourseFilterState>();
}

/** The quick chips under the toolbar: areas with counts, and (`full`) "Necesitan atención", in one row. */
@Component({
  selector: 'app-course-quick-chips',
  imports: [Chip, ChipCount, Skeleton],
  template: `
    @if (state().facetsPending()) {
      <!--
        Same boxes as the loaded row (areas, and for admins the attention group, each wrapping like the real
        chips), so the list below does not move when the counts arrive.
      -->
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3" aria-busy="true">
        <div class="flex flex-wrap gap-2">
          <span uiSkeleton class="block h-8 w-20 rounded-full"></span>
          <span uiSkeleton class="block h-8 w-24 rounded-full"></span>
          <span uiSkeleton class="block h-8 w-28 rounded-full"></span>
          <span uiSkeleton class="block h-8 w-20 rounded-full"></span>
        </div>
        @if (state().full) {
          <div class="flex flex-wrap items-center gap-2">
            <span uiSkeleton class="block h-5 w-32 rounded-full"></span>
            <span uiSkeleton class="block h-8 w-32 rounded-full"></span>
            <span uiSkeleton class="block h-8 w-40 rounded-full"></span>
            <span uiSkeleton class="block h-8 w-32 rounded-full"></span>
          </div>
        }
      </div>
    } @else if (state().areas().length || state().attention().length) {
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        @if (state().areas().length) {
          <div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="t('filterByArea')">
            <button
              uiChip
              size="sm"
              [pressed]="!state().query.filters.area()"
              [attr.aria-label]="state().countLabel(t('allAreas'), state().totalAreaCount())"
              (click)="state().query.filters.area.set('')"
            >
              {{ t('allAreas') }}
              <span uiChipCount aria-hidden="true">{{ state().totalAreaCount() }}</span>
            </button>
            @for (area of state().areas(); track area.key) {
              <button
                uiChip
                size="sm"
                [pressed]="state().query.filters.area() === area.key"
                [attr.aria-label]="state().countLabel(area.label, area.count)"
                (click)="state().query.filters.area.set(area.key)"
              >
                {{ area.label }}
                <span uiChipCount aria-hidden="true">{{ area.count }}</span>
              </button>
            }
          </div>
        }
        @if (state().attention().length) {
          <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="t('filters.attention')">
            <span class="text-sm font-semibold text-ink-muted">{{ t('filters.attention') }}</span>
            @for (need of state().attention(); track need.key) {
              <button
                uiChip
                size="sm"
                tone="warning"
                [pressed]="need.pressed"
                [attr.aria-label]="state().countLabel(need.label, need.count)"
                (click)="state().toggleNeed(need.key)"
              >
                {{ need.label }}
                <span uiChipCount aria-hidden="true">{{ need.count }}</span>
              </button>
            }
          </div>
        }
      </div>
    }
  `,
})
export class CourseQuickChips {
  protected readonly t = inject(I18n).area(COURSES_TEXTS);
  readonly state = input.required<CourseFilterState>();
}
