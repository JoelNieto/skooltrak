import { Formats } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { QuizResultsStudent } from '@/api-client-dashboard';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { extensionNotes } from './quiz-extension';
import { scoreText } from './quiz-score';

/** Under a student's status in *Resultados*: their own times, the attempt and the earlier ones. */
@Component({
  selector: 'app-quiz-student-notes',
  imports: [RouterLink],
  host: { class: 'flex flex-col items-start gap-0.5 text-sm empty:hidden' },
  template: `
    @for (note of notes(); track $index) {
      <span data-testid="results-note">{{ note }}</span>
    }
    @for (attempt of earlier(); track attempt.id) {
      <a
        class="link link-primary inline-flex min-h-11 items-center"
        [routerLink]="['/quizzes', quizId(), 'attempts', attempt.id]"
      >
        {{ attempt.label }}
      </a>
    }
  `,
})
export class QuizStudentNotes {
  readonly student = input.required<QuizResultsStudent>();
  readonly quizId = input.required<string>();
  readonly groupClosesAt = input.required<string>();
  readonly timeZone = input.required<string>();
  readonly totalPoints = input.required<number>();

  readonly #formats = inject(Formats);
  readonly #t = inject(I18n).area(QUIZZES_TEXTS);

  protected readonly notes = computed(() => {
    const student = this.student();
    const t = this.#t;
    const formats = this.#formats.current();
    const when = (instant: string) => formats.weekdayDateTime(instant, { timeZone: this.timeZone() });
    const { until, chanceUntil, unused, minutes } = extensionNotes(student, this.groupClosesAt());
    return [
      student.attemptNumber > 1 ? t('extension.attempt', { number: formats.number(student.attemptNumber) }) : '',
      chanceUntil ? t('extension.noteChance', { when: when(chanceUntil) }) : '',
      until ? t('extension.noteTime', { when: when(until) }) : '',
      minutes
        ? t(minutes === 1 ? 'extension.oneMinuteMore' : 'extension.manyMinutesMore', {
            count: formats.number(minutes),
          })
        : '',
      unused ? t('extension.unused') : '',
    ].filter(Boolean);
  });

  protected readonly earlier = computed(() => {
    const formats = this.#formats.current();
    return this.student().earlier.map(({ attemptId, number, score }) => ({
      id: attemptId,
      label: this.#t('extension.earlier', {
        number: formats.number(number),
        score: score === null ? this.#t('extension.noScore') : scoreText(formats, score, this.totalPoints()),
      }),
    }));
  });
}
