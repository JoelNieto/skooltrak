import { ComboboxOption, UiCombobox } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, model, output, signal, untracked } from '@angular/core';
import type { QuizCourseRef } from '@/api-client-dashboard';
import { toFetchQueryRecord } from '../core/fetch-query-params';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { PaginatedResponse } from '../core/pagination-meta';
import Store from '../core/store';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

export interface CourseOption {
  id: string;
  name: string;
  studyPlan?: { name: string } | null;
}

/** "Name · study plan": two courses may share a name. */
export const courseLabel = (course: CourseOption) =>
  course.studyPlan ? `${course.name} · ${course.studyPlan.name}` : course.name;

/**
 * The course of a quiz: the school's courses the person works on (the API limits a teacher to their own),
 * searched by name. The value is the course id ('' when none).
 */
@Component({
  selector: 'app-quiz-course-combobox',
  imports: [UiCombobox],
  host: { '(input)': 'onType($event)' },
  template: `<ui-combobox
    [(value)]="value"
    [options]="options()"
    [placeholder]="t('course.placeholder')"
    [ariaLabel]="t('editor.course')"
    [emptyText]="t('course.empty')"
    [hintText]="t('course.placeholder')"
    (touch)="touch.emit()"
  />`,
})
export class QuizCourseCombobox {
  readonly value = model('');
  /** The quiz's saved course, shown while (or if) the list doesn't bring it. */
  readonly course = input<QuizCourseRef | null>(null);
  /** Signal forms: marks the field touched. */
  readonly touch = output<void>();
  /** The id of the only course there is to choose. */
  readonly only = output<string>();

  readonly #store = inject(Store);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);

  readonly #typed = signal('');
  readonly #search = signal('');

  readonly #courses = httpResource<PaginatedResponse<CourseOption>>(() => {
    const schoolId = this.#store.currentSchoolId();
    if (!schoolId) return undefined;
    return {
      url: '/api/v1/courses',
      params: toFetchQueryRecord({ schoolId, search: this.#search(), orderBy: 'name', pageSize: 100 }),
    };
  });

  /** Every course seen: what was picked stays listed when the search changes. Same label, same object. */
  readonly #known = linkedSignal<
    { school: string | undefined; rows: CourseOption[] | undefined; saved: QuizCourseRef | null },
    ReadonlyMap<string, ComboboxOption & { name: string }>
  >({
    source: () => ({
      school: this.#store.currentSchoolId(),
      rows: loaded(this.#courses)?.data,
      saved: this.course(),
    }),
    computation: ({ school, rows, saved }, previous) => {
      const known = new Map(previous && previous.source.school === school ? previous.value : []);
      const add = (id: string, name: string, label: string) => {
        if (known.get(id)?.label !== label) known.set(id, { value: id, label, name });
      };
      if (saved && !known.has(saved.id)) add(saved.id, saved.name, saved.name);
      for (const course of rows ?? []) add(course.id, course.name, courseLabel(course));
      return known;
    },
  });

  protected readonly options = computed(() =>
    [...this.#known().values()].sort((a, b) => a.label.localeCompare(b.label)),
  );

  /** The chosen course's name, without its study plan. */
  readonly selectedName = computed(() => this.#known().get(this.value())?.name ?? '');

  constructor() {
    effect((onCleanup) => {
      const text = this.#typed().trim();
      const timer = setTimeout(() => this.#search.set(text), 300);
      onCleanup(() => clearTimeout(timer));
    });
    effect(() => {
      const page = loaded(this.#courses);
      if (page && !untracked(this.#search) && page.meta.total === 1) {
        untracked(() => this.only.emit(page.data[0].id));
      }
    });
  }

  protected onType(event: Event): void {
    this.#typed.set((event.target as HTMLInputElement).value);
  }
}
