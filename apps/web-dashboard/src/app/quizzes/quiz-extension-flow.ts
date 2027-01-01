import { Modal, Toast } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import type { QuizResults } from '@/api-client-dashboard';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { actionTitle, extensionAction, groupOf } from './quiz-extension';
import { QuizExtensionData, QuizExtensionDialog } from './quiz-extension-dialog';

export interface ExtensionRequest {
  quizId: string;
  studentId: string;
  results: QuizResults;
  showAnswers: boolean;
  /** The group's results were read or written. */
  updated: (results: QuizResults) => void;
  saved: (message: string) => void;
  closed: () => void;
}

/** Opens the dialog of one student's own times; provided by the tab that shows it. */
@Injectable()
export class QuizExtensionFlow {
  readonly #modal = inject(Modal);
  readonly #http = inject(HttpClient);
  readonly #toast = inject(Toast);
  readonly #injector = inject(Injector);
  readonly #t = inject(I18n).area(QUIZZES_TEXTS);
  #dismiss: (() => void) | null = null;
  #destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#destroyed = true;
      this.#dismiss?.();
    });
  }

  open({ quizId, studentId, results, showAnswers, updated, saved, closed }: ExtensionRequest): void {
    const seen = signal(results);
    const studentIn = (data: QuizResults) => data.students.find((s) => s.studentId === studentId);
    const data: QuizExtensionData = {
      quizId,
      studentId,
      seen,
      showAnswers,
      reread: async () => {
        const fresh = await firstValueFrom(
          this.#http.get<QuizResults>(`/api/v1/quizzes/${quizId}/results`, {
            params: { classGroupId: results.classGroupId as string },
          }),
        );
        updated(fresh);
        if (studentIn(fresh)) seen.set(fresh);
      },
      done: (fresh, message) => {
        updated(fresh);
        this.#toast.showSuccess(message);
        saved(message);
      },
    };
    const ref = this.#modal.open<boolean, QuizExtensionDialog>(QuizExtensionDialog, {
      title: () => {
        const student = studentIn(seen())!;
        const action = extensionAction(student, groupOf(seen())!.closesAt) ?? { kind: 'time', change: false };
        return this.#t(actionTitle(action), { name: `${student.firstName} ${student.fatherName}` });
      },
      size: 'small',
      data,
      injector: this.#injector,
    });
    this.#dismiss = () => ref.close(false);
    ref.closed.subscribe(() => {
      this.#dismiss = null;
      // The page went away with it: there is no row to go back to.
      if (!this.#destroyed) closed();
    });
  }
}
