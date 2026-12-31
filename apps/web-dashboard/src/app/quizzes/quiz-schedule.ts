import { Modal } from '#/ui';
import { DestroyRef, inject, Injector } from '@angular/core';
import type { QuizDetail } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizScheduleData, QuizScheduleDialog } from './quiz-schedule-dialog';

/**
 * Opens the schedule dialog. Call it in an injection context: the dialog closes with its page, and
 * `close` is for a page that goes on to another quiz.
 */
export function quizScheduler(): {
  open: (data: QuizScheduleData, done: (quiz: QuizDetail) => void) => void;
  close: () => void;
} {
  const modal = inject(Modal);
  const injector = inject(Injector);
  const t = inject(I18n).area(QUIZZES_TEXTS);
  let dismiss: (() => void) | null = null;
  const close = () => dismiss?.();
  inject(DestroyRef).onDestroy(close);

  const open = (data: QuizScheduleData, done: (quiz: QuizDetail) => void) => {
    const ref = modal.open<QuizDetail | false, QuizScheduleDialog>(QuizScheduleDialog, {
      title: t('dialog.title'),
      size: 'small',
      data,
      injector,
    });
    dismiss = () => ref.close(false);
    ref.closed.subscribe((quiz) => {
      dismiss = null;
      if (quiz) done(quiz);
    });
  };
  return { open, close };
}
