import { Card, CardBody, EmptyState, Icon, Loader, PageHeader, UiField, UiSelect, UiTable, UiTableError } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { isRefusal } from '../communication/action-error';
import { lastLoaded } from '../communication/last-loaded';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { Router, RouterLink } from '@angular/router';
import Store from '../core/store';
import GradebookGrid from './gradebook-grid';
import { GRADEBOOK_TEXTS } from './i18n/gradebook.texts';

/** `GET /api/v1/gradebook/courses` (FR-ASM-001.1). Last graded first. */
interface GradebookCourses {
  courses: { id: string; name: string; lastGradedAt: string | null }[];
}

/**
 * Sidebar *Libro de calificaciones* (`/teacher/gradebook`, FR-ASM-001.1): opens the course graded
 * most recently, with a course switcher. With nothing graded yet, the teacher picks a course.
 * `?course=<id>` keeps the choice in the URL. `?period=<id>` opens that period of it, as the links of a quiz do.
 */
@Component({
  selector: 'app-gradebook-page',
  imports: [Card, CardBody, EmptyState, FormsModule, GradebookGrid, Icon, Loader, PageHeader, RouterLink, UiField, UiSelect, UiTable, UiTableError],
  template: `
    <lib-page-header
      [title]="t('page.title')"
      [subtitle]="selected()?.name ?? t('page.subtitle')"
      [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('page.title') }]"
    />

    @if (!loadedCourses() && courses.error()) {
      <div uiCard>
        <table uiTable>
          <tbody>
            <tr
              uiTableError
              [columns]="1"
              [title]="t('page.loadFailed')"
              [description]="loadError()"
              [retryLabel]="t('retry')"
              (retry)="courses.reload()"
            ></tr>
          </tbody>
        </table>
      </div>
    } @else if (!loadedCourses()) {
      <lib-loader />
    } @else if (!list().length) {
      <lib-empty-state [title]="t('page.noCourses')" [description]="t('page.noCoursesText')" icon="book-open" />
    } @else if (selected(); as course) {
      <div uiCard>
        <div uiCardBody>
          <ui-field [label]="t('page.course')" class="mb-4 w-72 max-w-full">
            <select uiSelect [ngModel]="course.id" (ngModelChange)="open($event)">
              @for (option of list(); track option.id) {
                <option [value]="option.id">{{ option.name }}</option>
              }
            </select>
          </ui-field>
          <app-gradebook-grid [courseId]="course.id" [initialPeriodId]="period()" />
        </div>
      </div>
    } @else {
      <div uiCard>
        <div uiCardBody>
          <h2 class="type-heading-sm text-ink-strong">{{ t('page.chooseCourse') }}</h2>
          <ul class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" [attr.aria-label]="t('page.yourCourses')">
            @for (option of list(); track option.id) {
              <li>
                <a
                  [routerLink]="[]"
                  [queryParams]="{ course: option.id }"
                  class="flex items-center gap-3 rounded-box border border-line px-4 py-3 hover:bg-surface-2"
                >
                  <ui-icon name="book-open" class="text-xl text-ink-muted" />
                  <span class="font-semibold text-ink-strong">{{ option.name }}</span>
                </a>
              </li>
            }
          </ul>
        </div>
      </div>
    }
  `,
})
export default class GradebookPage {
  /** `?course=`, bound by the router. */
  public readonly course = input<string>();
  /** `?period=`, applied when the course opens; changing the course here drops it. */
  public readonly period = input<string>();
  #store = inject(Store);
  #router = inject(Router);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(GRADEBOOK_TEXTS);

  public readonly courses = httpResource<GradebookCourses>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return { url: '/api/v1/gradebook/courses', params: { schoolId } };
  });

  /** Stays while a later request for the same school is made, or fails. */
  protected readonly loadedCourses = lastLoaded(() => this.#store.currentSchoolId() ?? '', this.courses);
  protected readonly loadError = loadErrorText(
    () => (isRefusal(this.courses.error()) ? this.courses.error() : undefined),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );

  protected readonly list = computed(() => this.loadedCourses()?.courses ?? []);

  /** The course in the URL, else the one graded last; none on a first visit (picker). */
  protected readonly selected = computed(() => {
    const list = this.list();
    const wanted = this.course();
    return list.find((c) => c.id === wanted) ?? list.find((c) => c.lastGradedAt !== null) ?? null;
  });

  open(courseId: string): void {
    this.#router.navigate([], { queryParams: { course: courseId } });
  }
}
