import { Alert, Button, ModalFooter, TextEditor, Toast, UiCheckbox, UiChoice, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { I18n } from '../core/i18n/i18n';
import { GRADEBOOK_TEXTS } from '../gradebook/i18n/gradebook.texts';
import { refusalText } from '../gradebook/refusal-text';

@Component({
  selector: 'app-grades-form',
  imports: [Alert, UiCheckbox, UiChoice, UiField, UiInput, UiSelect, Button, FormField, TextEditor, ModalFooter],
  template: `<form (submit)="onSubmit($event)">
    @if (loadFailed()) {
      <div uiAlert tone="danger" class="mb-4" data-testid="options-failed">
        <span class="flex-1">{{ t('form.loadFailed') }}</span>
        <button uiButton size="sm" type="button" (click)="reload()">{{ t('retry') }}</button>
      </div>
    }
    <div class="flex flex-col md:grid md:grid-cols-4 gap-4">
      <ui-field
        [label]="t('form.assignment')"
        [field]="form.assignmentId"
        class="md:col-span-4"
        optional
        [hint]="form.assignmentId().value() ? t('form.takesFromAssignment') : t('form.linkAssignment')"
      >
        <select uiSelect [formField]="form.assignmentId">
          <option value="">{{ t('form.noAssignment') }}</option>
          @for (assignment of linkable(); track assignment.id) {
            <option [value]="assignment.id">{{ assignment.title }}</option>
          }
        </select>
      </ui-field>
      <ui-field [label]="t('form.title')" [field]="form.title" class="md:col-span-2">
        <input uiInput type="text" [formField]="form.title" />
      </ui-field>
      <ui-field [label]="t('form.type')" [field]="form.bucketId">
        <select uiSelect [formField]="form.bucketId">
          @for (bucket of buckets(); track bucket.id) {
            <option [value]="bucket.id">{{ bucket.name }}</option>
          }
        </select>
      </ui-field>
      <ui-field [label]="t('form.date')" [field]="form.date">
        <input uiInput type="date" [formField]="form.date" />
      </ui-field>
      <ui-field [label]="t('comments')" class="md:col-span-4">
        <lib-text-editor [formField]="form.comments" [bordered]="true" [placeholder]="t('form.commentsPlaceholder')" />
      </ui-field>

      <ui-choice [label]="t('form.published')" [field]="form.published">
        <input uiCheckbox type="checkbox" [formField]="form.published" />
      </ui-choice>
    </div>
    <div uiModalFooter class="flex justify-end gap-2">
      <button uiButton type="button" (click)="closeModal.emit(false)">{{ t('cancel') }}</button>
      <button uiButton variant="primary" type="submit" [loading]="saving()">{{ t('save') }}</button>
    </div>
  </form>`,
})
export default class GradesForm {
  public closeModal = output<boolean>();
  public data = input.required<{ courseId: string; periodId: string }>();
  #http = inject(HttpClient);
  #toast = inject(Toast);
  protected readonly t = inject(I18n).area(GRADEBOOK_TEXTS);
  protected readonly saving = signal(false);

  public bucketsResource = httpResource<Array<{ id: string; name: string }>>(
    () => {
      const courseId = this.data().courseId;
      return courseId ? `/api/v1/grade-buckets/by-course/${courseId}` : undefined;
    },
    { defaultValue: [] },
  );

  /** FR-ASM-001.11: the course's assignments not linked to a column yet (BR-ASM-001.11). */
  public assignmentsResource = httpResource<{ assignments: { id: string; title: string; date: string; gradeId: string | null }[] }>(
    () => {
      const courseId = this.data().courseId;
      return courseId ? `/api/v1/gradebook/${courseId}/assignments` : undefined;
    },
  );
  protected readonly linkable = computed(() =>
    (this.assignmentsResource.hasValue() ? (this.assignmentsResource.value()?.assignments ?? []) : []).filter((a) => !a.gradeId),
  );
  protected readonly buckets = computed(() => (this.bucketsResource.hasValue() ? this.bucketsResource.value() : []));
  protected readonly loadFailed = computed(() => !!this.bucketsResource.error() || !!this.assignmentsResource.error());

  private formModel = signal({
    assignmentId: '',
    title: '',
    comments: '',
    bucketId: '',
    published: false,
    date: '',
  });

  /** Only the picked assignment: the effect below writes the rest of the model. */
  private readonly assignmentId = computed(() => this.formModel().assignmentId);

  constructor() {
    // Picking an assignment fills the title and date the column takes from it (the API enforces it).
    effect(() => {
      const id = this.assignmentId();
      if (!id) return;
      const assignment = untracked(() => this.linkable().find((a) => a.id === id));
      if (!assignment) return;
      untracked(() =>
        this.formModel.update((model) => ({ ...model, title: assignment.title, date: assignment.date.slice(0, 10) })),
      );
    });
  }

  public form = form(this.formModel, (schemaPath) => {
    required(schemaPath.title, { message: () => this.t('form.titleRequired') });
    required(schemaPath.bucketId, { message: () => this.t('form.typeRequired') });
    required(schemaPath.date, { message: () => this.t('form.dateRequired') });
  });

  protected reload(): void {
    this.bucketsResource.reload();
    this.assignmentsResource.reload();
  }

  onSubmit(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    if (this.form().invalid()) {
      this.#toast.showError(this.t('form.incomplete'));
      return;
    }
    this.saving.set(true);

    this.#http
      .post('/api/v1/grades', {
        ...this.formModel(),
        assignmentId: this.formModel().assignmentId || undefined,
        courseId: this.data().courseId,
        periodId: this.data().periodId,
      })
      .subscribe({
        next: () => {
          this.#toast.showSuccess(this.t('form.created'));
          this.closeModal.emit(true);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.#toast.showError(refusalText(error, this.t('form.createFailed')));
        },
      });
  }
}
