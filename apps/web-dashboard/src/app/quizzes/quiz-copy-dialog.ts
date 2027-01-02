import { Alert, Button, ModalFooter, UiField, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, OnInit, output, Signal, signal } from '@angular/core';
import { form, FormField, validate } from '@angular/forms/signals';
import type { QuizCourseRef, QuizDetail } from '@/api-client-dashboard';
import { QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizCourseCombobox } from './quiz-course-combobox';
import { cutTitle } from './quiz-editor-state';

export type QuizCopyData = {
  id: string;
  title: string;
  /** The course chosen at first; '' for none, as when the quiz is another teacher's. */
  courseId: string;
  course: QuizCourseRef | null;
  /** From the editor: whether it has unsaved changes, and how to save them first. */
  dirty?: Signal<boolean>;
  save?: () => Promise<void>;
};

/** FR-ACA-004.5: the title and course of a copy. Closes with the copy's id, or `false` when cancelled. */
@Component({
  selector: 'app-quiz-copy-dialog',
  imports: [Alert, Button, FormField, ModalFooter, QuizCourseCombobox, UiField, UiInput],
  template: `
    <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); copy()">
      <ui-field [label]="t('editor.name')" [field]="copyForm.title" required>
        <input uiInput type="text" class="w-full max-sm:h-11" data-field="copy-title" [formField]="copyForm.title" />
      </ui-field>
      <ui-field [label]="t('editor.course')" [field]="copyForm.courseId" required>
        <app-quiz-course-combobox
          [course]="data().course"
          [formField]="copyForm.courseId"
          (only)="chooseOnlyCourse($event)"
        />
      </ui-field>
      @if (error()) {
        <div uiAlert tone="danger">{{ error() }}</div>
      }
      <div uiModalFooter class="flex flex-wrap justify-end gap-2">
        <button uiButton variant="ghost" type="button" class="max-sm:min-h-11" [disabled]="busy()" (click)="closeModal.emit(false)">
          {{ t('copy.cancel') }}
        </button>
        <button uiButton variant="primary" type="submit" class="max-sm:min-h-11" [loading]="busy()">
          {{ data().dirty?.() ? t('copy.saveAndCopy') : t('copy.submit') }}
        </button>
      </div>
    </form>
  `,
})
export class QuizCopyDialog implements OnInit {
  readonly data = input.required<QuizCopyData>();
  readonly closeModal = output<string | false>();

  readonly #http = inject(HttpClient);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  readonly #model = signal({ title: '', courseId: '' });

  protected readonly copyForm = form(this.#model, (path) => {
    validate(path.title, ({ value }) => {
      const title = value().trim();
      if (!title) return { kind: 'required', message: this.t('editor.titleRequired') };
      return title.length > QUIZ_LIMITS.titleLength
        ? { kind: 'tooLong', message: this.t('editor.titleTooLong', { max: QUIZ_LIMITS.titleLength }) }
        : undefined;
    });
    validate(path.courseId, ({ value }) =>
      value() ? undefined : { kind: 'required', message: this.t('editor.courseRequired') },
    );
  });

  ngOnInit(): void {
    const { title, courseId } = this.data();
    this.#model.set({ title: cutTitle(this.t('copy.defaultTitle', { title })), courseId });
  }

  /** As in the editor: a teacher with one course has it chosen. */
  protected chooseOnlyCourse(courseId: string): void {
    this.#model.update((m) => (m.courseId ? m : { ...m, courseId }));
  }

  protected async copy(): Promise<void> {
    if (this.busy()) return;
    this.copyForm().markAsTouched();
    if (this.copyForm().invalid()) return;
    const { title, courseId } = this.#model();
    const data = this.data();
    this.busy.set(true);
    this.error.set('');
    let fallback = this.t('editor.saveFailed');
    try {
      if (data.dirty?.()) await data.save?.();
      fallback = this.t('copy.failed');
      const made = await firstValueFrom(
        this.#http.post<QuizDetail>(`/api/v1/quizzes/${data.id}/copy`, { title: title.trim(), courseId }),
      );
      this.closeModal.emit(made.id);
    } catch (error) {
      this.error.set(apiErrorMessage(error, fallback));
      this.busy.set(false);
    }
  }
}
