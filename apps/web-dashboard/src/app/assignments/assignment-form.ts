import { Alert, Button, Icon, ModalFooter, TextEditor, Toast, UiChoice, UiField, UiInput, UiSelect, UiToggle } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { applyEach, form, FormField, required } from '@angular/forms/signals';
import { addDays, format, setHours, setMinutes } from 'date-fns';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import Store from '../core/store';
import { refusalText } from '../gradebook/refusal-text';
import { ASSIGNMENT_TYPE_OPTIONS, AssignmentType } from './assignment-meta';
import { ASSIGNMENTS_TEXTS } from './i18n/assignments.texts';

const NO_GROUPS: { id: string; name: string }[] = [];

interface AssignmentFormData {
  title: string;
  details: string;
  type: AssignmentType;
  date: string;
  requireSubmission: boolean;
  teacherId: string;
  courseId: string;
  groupDates: { classGroupId: string; date: string }[];
}

@Component({
  selector: 'app-assignment-form',
  imports: [Alert, UiChoice, UiField, UiInput, UiSelect, UiToggle, Button, Icon, TextEditor, FormField, ModalFooter],
  template: `<form class="flex flex-col gap-6" (submit)="onSubmit($event)" novalidate>
    @if (loadFailed()) {
      <div uiAlert tone="danger" role="alert">
        <span>{{ t('form.loadFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="reload()">{{ t('retry') }}</button>
      </div>
    }

    <!-- 1. What kind of work -->
    <fieldset class="flex flex-col gap-3">
      <legend class="mb-3 text-sm font-semibold text-ink-strong">
        {{ t('form.type') }} <span class="text-error" aria-hidden="true">*</span>
      </legend>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        @for (option of types; track option.value) {
          <label
            class="flex cursor-pointer items-center gap-3 rounded-xl border border-line-control bg-surface-1 p-3 transition-colors hover:bg-surface-0 has-checked:border-action has-checked:bg-action-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action"
          >
            <input
              type="radio"
              name="assignment-type"
              class="sr-only"
              [value]="option.value"
              [checked]="form.type().value() === option.value"
              (change)="form.type().value.set(option.value)"
            />
            <span
              class="flex size-9 shrink-0 items-center justify-center rounded-lg text-lg"
              [class.bg-action]="form.type().value() === option.value"
              [class.text-action-content]="form.type().value() === option.value"
              [class.bg-surface-2]="form.type().value() !== option.value"
              [class.text-ink-muted]="form.type().value() !== option.value"
              aria-hidden="true"
            >
              <ui-icon [name]="option.icon" />
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="font-semibold text-ink-strong">{{ typeName(option.value) }}</span>
              <span class="text-xs text-ink-muted">{{ t(hintKey(option.value)) }}</span>
            </span>
          </label>
        }
      </div>
    </fieldset>

    <!-- 2. The basics -->
    <div class="grid gap-4 md:grid-cols-2">
      <ui-field [label]="t('form.title')" [field]="form.title" class="md:col-span-2">
        <input uiInput type="text" [placeholder]="t('form.titlePlaceholder')" [formField]="form.title" />
      </ui-field>
      <ui-field [label]="t('form.course')" [field]="form.courseId">
        <select uiSelect [formField]="form.courseId">
          <option disabled value="">{{ t('form.chooseCourse') }}</option>
          @for (course of courseOptions(); track course.id) {
            <option [value]="course.id">{{ course.name }}</option>
          }
        </select>
      </ui-field>
      <ui-field [label]="t('form.teacher')" [field]="form.teacherId">
        <select uiSelect [formField]="form.teacherId">
          <option disabled value="">{{ t('form.chooseTeacher') }}</option>
          @for (teacher of teacherOptions(); track teacher.id) {
            <option [value]="teacher.id">{{ teacher.name }}</option>
          }
        </select>
      </ui-field>
    </div>

    <!-- 3. Instructions -->
    <ui-field [label]="t('form.instructions')" optional [hint]="t('form.instructionsHint')">
      <lib-text-editor [formField]="form.details" [bordered]="true" [placeholder]="t('form.instructionsPlaceholder')" />
    </ui-field>

    <!-- 4. Due dates -->
    <section class="flex flex-col gap-3 rounded-xl border border-line p-4" aria-labelledby="due-title">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <ui-icon name="calendar-clock" class="text-ink-muted" />
          <h3 id="due-title" class="font-semibold text-ink-strong">{{ t('form.dueDate') }}</h3>
        </div>
        @if (groups().length > 1) {
          <button uiButton variant="ghost" size="sm" type="button" (click)="applyFirstDateToAll()">
            <ui-icon name="copy" />
            {{ t('form.sameDate') }}
          </button>
        }
      </div>

      @if (groups().length) {
        <p class="text-sm text-ink-muted">{{ t('form.perGroup') }}</p>
        <ul class="flex flex-col divide-y divide-line">
          @for (group of form.groupDates; let i = $index; track i) {
            <li class="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <label class="flex items-center gap-2 font-medium text-ink-strong" [for]="'group-date-' + i">
                <ui-icon name="users-round" class="text-ink-muted" />
                {{ groups()[i]?.name }}
              </label>
              <input
                uiInput
                [id]="'group-date-' + i"
                type="datetime-local"
                class="sm:max-w-64"
                [formField]="group.date"
              />
            </li>
          }
        </ul>
      } @else {
        <ui-field
          [label]="t('form.dateTime')"
          [field]="form.date"
          [hint]="dateHint()"
        >
          <input uiInput type="datetime-local" class="sm:max-w-64" [formField]="form.date" />
        </ui-field>
      }
    </section>

    <!-- 5. Online submission -->
    <div
      class="rounded-xl border p-4 transition-colors"
      [class.border-action]="form.requireSubmission().value()"
      [class.bg-action-subtle]="form.requireSubmission().value()"
      [class.border-line]="!form.requireSubmission().value()"
    >
      <ui-choice
        [label]="t('form.online')"
        [hint]="t('form.onlineHint')"
        [field]="form.requireSubmission"
      >
        <input uiToggle type="checkbox" [formField]="form.requireSubmission" />
      </ui-choice>
    </div>

    <div uiModalFooter class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button uiButton variant="ghost" type="button" (click)="closeModal.emit()">{{ t('form.cancel') }}</button>
      <button uiButton variant="primary" type="submit" [loading]="saving()" [disabled]="saving() || !groupsReady()">
        <ui-icon name="send" />
        {{ t('form.publish') }}
      </button>
    </div>
  </form>`,
})
export default class AssignmentForm {
  public data = input<{ courseId?: string }>();
  public closeModal = output<void>();
  private http = inject(HttpClient);
  private store = inject(Store);
  private toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.area(ASSIGNMENTS_TEXTS);

  public saving = signal(false);
  public types = ASSIGNMENT_TYPE_OPTIONS;

  public courses = httpResource<{ id: string; name: string }[]>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) return undefined;
    return `/api/v1/courses/by-school/${schoolId}`;
  });

  public courseGroups = httpResource<{ id: string; name: string }[]>(() => {
    const courseId = this.form.courseId().value();
    if (!courseId) return undefined;
    return `/api/v1/class-groups/by-course/${courseId}`;
  });

  public groups = computed(() =>
    this.form.courseId().value() ? (loaded(this.courseGroups) ?? NO_GROUPS) : NO_GROUPS,
  );

  public teachers = httpResource<{ id: string; name: string }[]>(() => {
    const organizationId = this.store.currentOrganizationId();
    if (!organizationId) return undefined;
    return `/api/v1/teachers/by-organization/${organizationId}`;
  });

  protected readonly courseOptions = computed(() => loaded(this.courses) ?? []);
  protected readonly teacherOptions = computed(() => loaded(this.teachers) ?? []);
  protected readonly loadFailed = computed(
    () => !!(this.courses.error() || this.teachers.error() || this.courseGroups.error()),
  );
  /** Without the course's groups an assignment would be published with no date for each. */
  protected readonly groupsReady = computed(() => !this.courseGroups.isLoading() && !this.courseGroups.error());
  /** Nothing is said about the course's groups until they are read. */
  protected readonly dateHint = computed(() => {
    if (!this.groupsReady()) return '';
    return this.t(this.form.courseId().value() ? 'form.noGroups' : 'form.pickCourse');
  });

  protected typeName(type: AssignmentType): string {
    return this.t(type === 'NEW' ? 'form.other' : `type.${type}`);
  }

  protected hintKey(type: AssignmentType) {
    return `form.hint.${type}` as const;
  }

  protected reload() {
    for (const resource of [this.courses, this.teachers, this.courseGroups]) {
      if (resource.error()) resource.reload();
    }
  }

  private defaultDate = format(addDays(setMinutes(setHours(new Date(), 8), 0), 1), "yyyy-MM-dd'T'HH:mm");

  assignmentModel = signal<AssignmentFormData>({
    title: '',
    details: '',
    type: 'HOMEWORK',
    date: this.defaultDate,
    requireSubmission: false,
    teacherId: '',
    courseId: '',
    groupDates: [],
  });

  form = form(this.assignmentModel, (model) => {
    required(model.title, { message: () => this.t('form.titleRequired') });
    required(model.type, { message: () => this.t('form.typeRequired') });
    required(model.date, { message: () => this.t('form.dateRequired') });
    required(model.teacherId, { message: () => this.t('form.teacherRequired') });
    required(model.courseId, { message: () => this.t('form.courseRequired') });
    applyEach(model.groupDates, (groupDate) => {
      required(groupDate.date, { message: () => this.t('form.dateRequired') });
    });
  });

  constructor() {
    // One date per group of the chosen course; none when the course has no groups.
    effect(() => {
      const groups = this.groups();
      this.assignmentModel.update((model) => {
        // A date already chosen for a group stays when the list of groups is read again.
        const chosen = new Map(model.groupDates.map((gd) => [gd.classGroupId, gd.date]));
        return {
          ...model,
          groupDates: groups.map((group) => ({
            classGroupId: group.id,
            date: chosen.get(group.id) || model.date || this.defaultDate,
          })),
        };
      });
    });
    afterRenderEffect(() => {
      if (this.data()?.courseId) {
        this.form.courseId().value.set(this.data()!.courseId!);
      }
      if (this.store.currentTeacher()) {
        this.form.teacherId().value.set(this.store.currentTeacher()!.id ?? '');
      }
    });
  }

  applyFirstDateToAll() {
    this.assignmentModel.update((model) => {
      const first = model.groupDates[0]?.date;
      if (!first) return model;
      return { ...model, groupDates: model.groupDates.map((gd) => ({ ...gd, date: first })) };
    });
  }

  async onSubmit(event?: Event) {
    event?.preventDefault();
    if (this.saving() || !this.groupsReady()) return;
    if (this.form().invalid()) {
      this.form().markAsTouched();
      this.toast.showError(this.t('form.invalid'));
      return;
    }

    const req = this.form().value();
    const groupDates = this.groups().length
      ? req.groupDates.map((gd) => ({ classGroupId: gd.classGroupId, date: new Date(gd.date) }))
      : undefined;
    // The assignment's own date is its earliest due date.
    const date = groupDates?.length
      ? new Date(Math.min(...groupDates.map((gd) => gd.date.getTime())))
      : new Date(req.date);

    this.saving.set(true);
    try {
      await firstValueFrom(
        this.http.post('/api/v1/assignments', {
          title: req.title,
          details: req.details,
          type: req.type,
          date: date.toISOString(),
          requireSubmission: req.requireSubmission,
          teacherId: req.teacherId ?? '',
          courseId: req.courseId ?? '',
          schoolId: this.store.currentSchoolId() ?? '',
          groupDates,
        }),
      );
      this.toast.showSuccess(this.t('form.published'));
      this.closeModal.emit();
    } catch (error) {
      this.toast.showError(refusalText(error, this.t('form.failed')));
    } finally {
      this.saving.set(false);
    }
  }
}
