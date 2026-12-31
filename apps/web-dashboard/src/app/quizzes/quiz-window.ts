import { Formats } from '#/ui';
import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

/**
 * "Abre … · Cierra …" of a schedule, on the school's clock. Each half wraps as a unit, so that a narrow
 * screen doesn't break a date.
 */
@Component({
  selector: 'app-quiz-window',
  template: `<span class="inline-block">{{ opens() }} ·</span>&ngsp;<span class="inline-block">{{ closes() }}</span>`,
})
export class QuizWindow {
  readonly opensAt = input.required<string>();
  readonly closesAt = input.required<string>();
  readonly timeZone = input.required<string>();

  readonly #formats = inject(Formats);
  readonly #t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly opens = computed(() => this.#t('schedule.opens', { when: this.#when(this.opensAt()) }));
  protected readonly closes = computed(() => this.#t('schedule.closes', { when: this.#when(this.closesAt()) }));

  #when(instant: string): string {
    return this.#formats.current().weekdayDateTime(instant, { timeZone: this.timeZone() });
  }
}
