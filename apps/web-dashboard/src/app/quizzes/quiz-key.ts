import { Modal } from '#/ui';
import { DestroyRef, inject, Injector } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizKeyData, QuizKeyDialog } from './quiz-key-dialog';

/**
 * Opens the answer key dialog. Call it in an injection context: the dialog closes with its page, and `close`
 * is for a page that goes on to another quiz.
 */
export function quizKeyCorrector(): {
  open: (data: QuizKeyData, number: number, done: (correct: string[]) => void) => void;
  close: () => void;
} {
  const modal = inject(Modal);
  const injector = inject(Injector);
  const t = inject(I18n).area(QUIZZES_TEXTS);
  let dismiss: (() => void) | null = null;
  const close = () => dismiss?.();
  inject(DestroyRef).onDestroy(close);

  const open = (data: QuizKeyData, number: number, done: (correct: string[]) => void) => {
    const ref = modal.open<string[] | false, QuizKeyDialog>(QuizKeyDialog, {
      title: t('key.title', { number }),
      size: 'small',
      data,
      injector,
    });
    dismiss = () => ref.close(false);
    ref.closed.subscribe((correct) => {
      dismiss = null;
      if (correct) done(correct);
    });
  };
  return { open, close };
}
