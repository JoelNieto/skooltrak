import { Button, ModalFooter, Toast, UiField, UiInput } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { Prisma } from '@generated/prisma';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { GRADEBOOK_TEXTS } from '../gradebook/i18n/gradebook.texts';
import { refusalText } from '../gradebook/refusal-text';

@Component({
  selector: 'app-student-grade-form',
  imports: [UiField, UiInput, Button, FormField, ModalFooter],
  // The scale and the messages are checked here, in the reader's language: the browser would refuse a decimal score.
  template: `<form novalidate (submit)="onSubmit($event)">
    <div class="flex flex-col gap-3">
      <ui-field [label]="t('score.score')" [field]="form.score">
        <input uiInput type="number" [formField]="form.score" id="score" />
      </ui-field>
      <ui-field [label]="t('comments')" [field]="form.comments">
        <textarea uiInput [formField]="form.comments" id="comments"></textarea>
      </ui-field>
      @if (published()) {
        <ui-field [label]="t('score.reason')" [field]="form.reason" [hint]="t('score.reasonHint')">
          <textarea uiInput [formField]="form.reason" id="reason"></textarea>
        </ui-field>
      }
    </div>
    <div uiModalFooter class="flex justify-end gap-2">
      <button uiButton variant="ghost" type="button" (click)="closeModal.emit(false)">{{ t('cancel') }}</button>
      <button uiButton variant="primary" type="submit" [loading]="saving()">{{ t('save') }}</button>
    </div>
  </form>`,
})
export default class StudentGradeForm {
  public data = input.required<{
    studentGrade: Prisma.StudentGradeGetPayload<{ include: { student: true } }>;
    metric: Prisma.GradeMetricGetPayload<{ include: undefined }>;
    /** The grade is published: a score change needs a reason (BR-ASM-001.8). */
    published?: boolean;
  }>();
  #toast = inject(Toast);
  protected readonly t = inject(I18n).area(GRADEBOOK_TEXTS);
  protected readonly saving = signal(false);
  public closeModal = output<boolean>();
  #http = inject(HttpClient);
  /** As the grade page had it, until a refused save shows it was published since. */
  protected readonly published = linkedSignal(() => !!this.data().published);

  formModel = signal<{ score: number | null; comments: string; reason: string }>({ score: 0, comments: '', reason: '' });

  /** The scale's ends, read when validating: `data` isn't there yet while the form is built. */
  private readonly minimum = computed(() => Number(this.data().metric.minimum));
  private readonly maximum = computed(() => Number(this.data().metric.maximum));

  public form = form(this.formModel, (schemaPath) => {
    min(schemaPath.score, () => this.minimum(), { message: () => this.t('score.minimum', { minimum: this.minimum() }) });
    max(schemaPath.score, () => this.maximum(), { message: () => this.t('score.maximum', { maximum: this.maximum() }) });
  });

  constructor() {
    afterRenderEffect(() => {
      const { score, comments } = this.data().studentGrade;
      this.form.score().value.set(score as unknown as number);
      this.form.comments().value.set(comments ?? '');
    });
  }

  public onSubmit(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    if (this.form().invalid()) {
      this.#toast.showError(this.t('score.invalid'));
      return;
    }

    const { score, comments, reason } = this.formModel();
    const previous = this.data().studentGrade.score;
    const scoreChanged = Number(score) !== (previous === null || previous === undefined ? null : Number(previous));
    if (this.published() && scoreChanged && (reason.trim().length < 3 || reason.trim().length > 300)) {
      this.#toast.showError(this.t('score.reasonRequired'));
      return;
    }

    this.saving.set(true);
    this.#http
      .patch('/api/v1/student-grades', {
        score: Number(score),
        comments,
        id: this.data().studentGrade.id,
        ...(this.published() && scoreChanged ? { reason: reason.trim() } : {}),
      })
      .subscribe({
        next: () => {
          this.closeModal.emit(true);
          this.#toast.showSuccess(this.t('score.updated'));
        },
        error: async (error: unknown) => {
          const refused = error instanceof HttpErrorResponse && error.status === 400;
          // The refusal carries no code and its text may be translated: the column itself tells.
          if (refused && scoreChanged && !this.published() && (await this.publishedNow())) {
            this.published.set(true);
            this.saving.set(false);
            this.#toast.showError(this.t('publishedWhileTyping'));
            return;
          }
          this.saving.set(false);
          this.#toast.showError(refusalText(error, this.t('score.updateFailed')));
        },
      });
  }

  private publishedNow(): Promise<boolean> {
    return firstValueFrom(this.#http.get<{ published: boolean }>(`/api/v1/grades/${this.data().studentGrade.gradeId}`)).then(
      (grade) => grade.published,
      () => false,
    );
  }
}
