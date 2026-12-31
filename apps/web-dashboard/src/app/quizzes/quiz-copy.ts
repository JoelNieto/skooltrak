import { Modal, Toast } from '#/ui';
import { DestroyRef, inject, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizCopyData, QuizCopyDialog } from './quiz-copy-dialog';

/**
 * Opens the copy dialog and then the copy. Call it in an injection context: the dialog closes with its
 * page, and `close` is for a page that goes on to another quiz.
 */
export function quizCopier(): { open: (data: QuizCopyData) => void; close: () => void } {
  const modal = inject(Modal);
  const router = inject(Router);
  const toast = inject(Toast);
  const injector = inject(Injector);
  const t = inject(I18n).area(QUIZZES_TEXTS);
  let dismiss: (() => void) | null = null;
  const close = () => dismiss?.();
  inject(DestroyRef).onDestroy(close);

  const open = (data: QuizCopyData) => {
    const ref = modal.open<string | false, QuizCopyDialog>(QuizCopyDialog, {
      title: t('copy.submit'),
      size: 'small',
      data,
      injector,
    });
    dismiss = () => ref.close(false);
    ref.closed.subscribe((id) => {
      dismiss = null;
      if (!id) return;
      toast.showSuccess(t('copy.done'));
      void router.navigate(['/quizzes', id]);
    });
  };
  return { open, close };
}
