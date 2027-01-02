import {
  Badge,
  Breadcrumbs,
  Card,
  CardBody,
  CardTitle,
  CourseCover,
  EmptyState,
  Icon,
  Loader,
  UiPaginator,
  UiTableCount,
  UiTablePanel,
  UiTableSearch,
  UiTableToolbar,
  Alert,
  Button,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { loaded } from '../core/loaded';
import { PaginatedResponse } from '../core/pagination-meta';
import Auth from '../auth/auth';
import Store from '../core/store';
import { I18n } from '../core/i18n/i18n';
import { COURSES_TEXTS } from './i18n/courses.texts';
import { CourseFilterChips, CourseFilterMenu, CourseFilterState, CourseQuickChips } from './course-filters';
import MyCoursesPage from './my-courses';

type CourseRow = {
  id: string;
  name?: string;
  /** Resolved by the API: never null (ACA-001 BR .11). */
  color: string;
  /** FR-ACA-001.3: the teacher's icon; null shows the subject's. */
  icon?: string | null;
  /** FR-ACA-001.3: presigned cover photo; null keeps the color cover. */
  coverUrl?: string | null;
  /** FR-ACA-001.9: `area` is the card's area chip (BR .14). */
  subject?: { name?: string; icon?: string | null; area?: string | null };
  studyPlan?: { name?: string };
  teacher?: {
    firstName?: string;
    fatherName?: string;
    name?: string;
    initials?: string;
    color?: string;
    avatarUrl?: string;
  };
};

type HomeroomSection = {
  group: { id: string; name: string };
  courses: {
    id: string;
    name: string;
    color: string;
    coverUrl: string | null;
    icon: string | null;
    subject: { name: string; area: string | null };
    teacher: { name: string } | null;
    students: number;
  }[];
};

@Component({
  selector: 'app-courses',
  imports: [
    Alert,
    Breadcrumbs,
    Badge,
    Button,
    Card,
    CardBody,
    CardTitle,
    CourseCover,
    RouterLink,
    Loader,
    CourseFilterChips,
    CourseFilterMenu,
    CourseQuickChips,
    EmptyState,
    Icon,
    MyCoursesPage,
    UiPaginator,
    UiTableCount,
    UiTablePanel,
    UiTableSearch,
    UiTableToolbar,
  ],
  template: `
    @if (auth.isStudent() || auth.isParent()) {
      <!-- ACA-001-S02, S05: students and parents get Mis cursos; staff get this list (FR .9, S14). -->
      <app-my-courses />
    } @else {
      <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('courses') }]" />
      <h1 class="text-2xl font-semibold mb-2">{{ t('courses') }}</h1>
      <!-- ACA-002 FR .10, .11: the same filters as /admin/courses; teachers get the subset (BR .12). -->
      <ui-table-panel>
        <ui-table-toolbar [label]="t('staff.filter')">
          <ui-table-search [query]="query" [placeholder]="t('staff.search')" />
          <app-course-filter-menu [state]="filters" />
          <ui-table-count [total]="total()" [one]="t('staff.one')" [other]="t('staff.many')" />
          @if (query.activeFilters()) {
            <app-course-filter-chips uiToolbarChips [state]="filters" />
          }
        </ui-table-toolbar>
        <app-course-quick-chips [state]="filters" />
      </ui-table-panel>
      @if (coursesListResource.isLoading()) {
        <lib-loader />
      }
      @if (coursesListResource.error()) {
        <div uiAlert tone="danger" role="alert" class="mt-4">
          <span class="flex-1">{{ t('staff.loadFailed') }}</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="coursesListResource.reload()">
            {{ t('retry') }}
          </button>
        </div>
      }
      @if (coursesListResource.hasValue()) {
        <div class="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-4 gap-5 mt-4">
          @for (course of courses(); track course.id) {
            <a uiCard [routerLink]="['/courses', course.id]" class="group overflow-hidden">
              <ui-course-cover
                [color]="course.color"
                [icon]="course.icon ?? course.subject?.icon"
                [image]="course.coverUrl"
              >
                @if (course.subject?.area) {
                  <span uiBadge size="sm" class="absolute top-2 left-2 bg-surface-1 text-ink-strong">
                    {{ course.subject?.area }}
                  </span>
                }
                <span uiBadge size="sm" class="absolute top-2 right-2 bg-surface-1 text-ink-strong">
                  {{ course.studyPlan?.name }}
                </span>
              </ui-course-cover>
              <div uiCardBody class="p-3">
                <h2 uiCardTitle class="text-sm line-clamp-2">{{ course.name || course.subject?.name }}</h2>
                @if (course.teacher?.name) {
                  <div class="text-xs text-ink-muted flex items-center gap-1">
                    @if (course.teacher?.avatarUrl) {
                      <img
                        [src]="course.teacher.avatarUrl"
                        [alt]="course.teacher.name"
                        class="w-7 h-7 rounded-full object-cover"
                      />
                    } @else {
                      <div class="avatar avatar-placeholder">
                        <div class="text-white w-7 rounded-full" [style.background]="course.teacher.color">
                          <span class="text-xs">{{ course.teacher.initials }}</span>
                        </div>
                      </div>
                    }
                    {{ course.teacher?.name }}
                  </div>
                } @else {
                  <div class="text-xs text-ink-muted flex items-center gap-1">
                    <div class="avatar avatar-placeholder">
                      <div
                        class="text-white w-7 rounded-full"
                        [style.background]="course.teacher?.color ?? 'var(--ui-ink-subtle)'"
                      >
                        <span class="text-xs">?</span>
                      </div>
                    </div>
                    {{ t('noTeacher') }}
                  </div>
                }
              </div>
            </a>
          } @empty {
            <div class="col-span-full">
              @if (query.filtered()) {
                <lib-empty-state
                  [title]="t('staff.noResults')"
                  [description]="t('staff.noResultsText')"
                  icon="search-x"
                  [actionLabel]="t('staff.clearFilters')"
                  (action)="query.clear()"
                />
              } @else {
                <lib-empty-state
                  [title]="t('staff.none')"
                  [description]="t('staff.noneText')"
                  icon="search"
                />
              }
            </div>
          }
        </div>
      }
      <ui-paginator class="mt-4" [query]="query" [total]="total()" />
      @if (homeroomCourses.error()) {
        <div uiAlert tone="danger" role="alert" class="mt-8">
          <span class="flex-1">{{ t('staff.homeroomFailed') }}</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="homeroomCourses.reload()">
            {{ t('retry') }}
          </button>
        </div>
      }
      @for (section of homeroomSections(); track section.group.id) {
        <!-- FR-ACA-001.18: a homeroom teacher's colleagues' courses, read-only (BR .16). -->
        <section class="mt-8" [attr.aria-labelledby]="'homeroom-' + section.group.id">
          <h2 [id]="'homeroom-' + section.group.id" class="text-lg font-semibold text-ink-strong">
            {{ t('staff.homeroomOf', { group: section.group.name }) }}
          </h2>
          <p class="mb-3 text-sm text-ink-muted">
            {{ t('staff.homeroomText') }}
          </p>
          <div class="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-4 gap-5">
            @for (course of section.courses; track course.id) {
              <a uiCard [routerLink]="['/courses', course.id]" class="group overflow-hidden">
                <ui-course-cover [color]="course.color" [icon]="course.icon" [image]="course.coverUrl">
                  @if (course.subject.area) {
                    <span uiBadge size="sm" class="absolute top-2 left-2 bg-surface-1 text-ink-strong">
                      {{ course.subject.area }}
                    </span>
                  }
                  <span uiBadge size="sm" class="absolute top-2 right-2 bg-surface-1 text-ink-strong">
                    <ui-icon name="eye" /> {{ t('staff.readOnly') }}
                  </span>
                </ui-course-cover>
                <div uiCardBody class="p-3">
                  <h3 uiCardTitle class="text-sm line-clamp-2">{{ course.name || course.subject.name }}</h3>
                  <div class="text-xs text-ink-muted">
                    {{ studentsLine(course) }}
                  </div>
                </div>
              </a>
            }
          </div>
        </section>
      }
    }
  `,
})
export default class Courses {
  #store = inject(Store);
  protected readonly auth = inject(Auth);
  protected readonly t = inject(I18n).area(COURSES_TEXTS);
  total = computed(() => loaded(this.coursesListResource)?.meta.total ?? 0);

  /**
   * Admins get the full set of filters, teachers the subset (BR-ACA-002.12): `full` also drops the
   * admin-only keys from the URL, so a hand-edited `?teacherId=` or `?needs=` is ignored for them.
   */
  protected readonly filters = new CourseFilterState({
    full: this.auth.hasPermission('MANAGE_COURSES') === true,
    sortKeys: ['name'],
    pageSizes: [12, 24, 48],
    enabled: () => !this.auth.isStudent() && !this.auth.isParent(),
  });
  protected readonly query = this.filters.query;

  /** FR-ACA-001.18: "Cursos de {grupo}" for a homeroom teacher (empty for everyone else). */
  protected homeroomCourses = httpResource<HomeroomSection[]>(() =>
    this.auth.isTeacher() ? '/api/v1/courses/homeroom' : undefined,
  );
  protected readonly homeroomSections = computed(() => loaded(this.homeroomCourses) ?? []);

  /** "Olga Docente · 2 estudiantes", under a homeroom course. */
  protected studentsLine(course: HomeroomSection['courses'][number]): string {
    const teacher = course.teacher?.name ?? this.t('noTeacher');
    return course.students === 1
      ? this.t('staff.oneStudent', { teacher })
      : this.t('staff.manyStudents', { teacher, count: course.students });
  }

  protected coursesListResource = httpResource<PaginatedResponse<CourseRow>>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId || this.auth.isStudent() || this.auth.isParent()) {
      return undefined;
    }
    return {
      url: '/api/v1/courses',
      params: toFetchQueryRecord({
        ...this.query.params(),
        schoolId,
        ...this.query.filterValues(),
      }),
    };
  });

  protected courses = computed(() =>
    (loaded(this.coursesListResource)?.data ?? []).map((c) => {
      const teacher = c.teacher;
      if (!teacher) return c;

      const firstName = teacher.firstName ?? '';
      const fatherName = teacher.fatherName ?? '';
      const name = teacher.name ?? `${firstName} ${fatherName}`.trim();
      const initials = `${(firstName || '?').charAt(0)}${(fatherName || '?').charAt(0)}`.toUpperCase();
      // Use the teacher's color if available, otherwise a default
      const color = teacher.color ?? 'var(--ui-ink-subtle)';

      return {
        ...c,
        teacher: {
          ...teacher,
          name,
          initials,
          color,
          // avatarUrl is preserved from the original teacher object via spread
        },
      };
    }),
  );
}
