import { Button, ModalFooter, Toast, UiField, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, inject, input, output, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { I18n } from '../core/i18n/i18n';
import { refusalText } from '../gradebook/refusal-text';
import { COURSE_TEXTS } from './i18n/course.texts';

@Component({
  selector: 'app-grade-bucket-form',
  imports: [UiField, UiInput, Button, FormField, ModalFooter],
  template: `
    <form (submit)="onSubmit($event)">
      <ui-field [label]="t('weighting.name')" [field]="form.name">
        <input uiInput id="name" [formField]="form.name" />
      </ui-field>
      <ui-field [label]="t('weighting.weight')" [field]="form.weight">
        <input uiInput id="weight" [formField]="form.weight" type="number" />
      </ui-field>
      <div uiModalFooter class="flex justify-end gap-2">
        <button uiButton variant="ghost" type="button" (click)="closeModal.emit(false)">{{ t('cancel') }}</button>
        <button uiButton variant="primary" type="submit" [loading]="saving()">{{ t('save') }}</button>
      </div>
    </form>
  `,
})
export default class GradeBucketForm {
  public closeModal = output<boolean>();
  public data = input.required<{
    courseId: string;
    bucket?: { name: string; weight: number; id: string };
  }>();
  #toast = inject(Toast);
  #http = inject(HttpClient);
  protected readonly t = inject(I18n).area(COURSE_TEXTS);
  protected readonly saving = signal(false);
  formModel = signal<{ name: string; weight: number }>({
    name: '',
    weight: 0,
  });
  public form = form(this.formModel, (schemaPath) => {
    required(schemaPath.name, { message: () => this.t('weighting.nameRequired') });
    required(schemaPath.weight, { message: () => this.t('weighting.weightRequired') });
  });

  constructor() {
    afterRenderEffect(() => {
      if (this.data().bucket) {
        this.formModel.set({
          name: this.data().bucket!.name,
          weight: this.data().bucket?.weight ?? 0,
        });
      }
    });
  }

  public onSubmit(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    if (this.form().invalid()) {
      this.#toast.showError(this.t('weighting.invalid'));
      return;
    }
    const bucket = this.data().bucket;
    const raw = this.form().value();
    const body = { name: raw.name, weight: Number(raw.weight) };
    const request = bucket
      ? this.#http.patch('/api/v1/grade-buckets', { ...body, id: bucket.id })
      : this.#http.post('/api/v1/grade-buckets', { ...body, courseId: this.data().courseId });
    this.saving.set(true);
    request.subscribe({
      next: () => {
        this.closeModal.emit(true);
        this.#toast.showSuccess(this.t(bucket ? 'weighting.updated' : 'weighting.created'));
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.#toast.showError(refusalText(error, this.t(bucket ? 'weighting.updateFailed' : 'weighting.createFailed')));
      },
    });
  }
}
