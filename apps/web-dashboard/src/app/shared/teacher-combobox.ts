import { ComboboxOption, UiCombobox } from '#/ui';
import { httpResource } from '@angular/common/http';
import { booleanAttribute, Component, computed, inject, input, model, output, viewChild } from '@angular/core';
import { toFetchQueryParams } from '../core/fetch-query-params';
import { I18n } from '../core/i18n/i18n';
import { COURSES_TEXTS } from '../courses/i18n/courses.texts';
import { PaginatedResponse } from '../core/pagination-meta';

interface TeacherSummary {
  id: string;
  name: string;
}

/** Value of the "Sin docente" option, the `teacherId` the course list understands as "no teacher". */
export const NO_TEACHER = 'none';

/**
 * Teacher picker: searches the organization's teachers. The value is the teacher id ('' when none).
 * With `withNone`, the first option is "Sin docente" (value `none`).
 *
 *   <app-teacher-combobox [(value)]="teacherId" withNone />
 */
@Component({
  selector: 'app-teacher-combobox',
  imports: [UiCombobox],
  template: `
    <ui-combobox
      [(value)]="value"
      [options]="options()"
      [disabled]="disabled()"
      [placeholder]="t('pickers.teacherPlaceholder')"
      [ariaLabel]="t('filters.teacher')"
      [emptyText]="t('pickers.noTeachers')"
      [hintText]="t('pickers.teacherHint')"
      (touch)="touch.emit()"
    />
  `,
})
export class TeacherCombobox {
  /** Selected teacher id; '' when none; `none` for "Sin docente". */
  readonly value = model('');
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Adds "Sin docente" as the first option. */
  readonly withNone = input(false, { transform: booleanAttribute });
  /** Signal forms: marks the field touched. */
  readonly touch = output<void>();

  private readonly combobox = viewChild.required(UiCombobox);
  protected readonly t = inject(I18n).area(COURSES_TEXTS);

  private readonly teachers = httpResource<PaginatedResponse<TeacherSummary>>(() => ({
    url: '/api/v1/teachers',
    params: toFetchQueryParams({ pageSize: 100, orderBy: 'name', orderDirection: 'asc' }),
  }));

  protected readonly options = computed<ComboboxOption[]>(() => {
    const loaded = (this.teachers.value()?.data ?? []).map((t) => ({ value: t.id, label: t.name }));
    return this.withNone() ? [{ value: NO_TEACHER, label: this.t('filters.noTeacher') }, ...loaded] : loaded;
  });

  focus(options?: FocusOptions): void {
    this.combobox().focus(options);
  }
}
