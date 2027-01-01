import { Alert, Button, Card, CardBody, Icon } from '#/ui';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { studentQuizList } from './student-quiz-list';
import { StudentQuizOwn } from './student-quiz-own';

/** FR-ACA-004.21: on the student's home, what is open now or opens soon. Nothing when there is none. */
@Component({
  selector: 'app-home-quizzes',
  imports: [Alert, Button, Card, CardBody, Icon, RouterLink, StudentQuizOwn],
  host: { class: 'block' },
  template: `
    @if (items().length || failed()) {
      <section uiCard bleed class="mt-6" aria-labelledby="home-quizzes-title" data-testid="home-quizzes">
        <div uiCardBody>
          <div class="flex items-center justify-between gap-3">
            <h2 id="home-quizzes-title" class="min-w-0 text-base font-semibold text-ink-strong">{{ t('title') }}</h2>
            <a routerLink="/quizzes" class="link link-primary inline-flex min-h-11 shrink-0 items-center text-sm">
              {{ t('student.viewAll') }}
            </a>
          </div>
          @if (failed()) {
            <div uiAlert tone="danger" role="alert" class="mt-2">
              <span>{{ t('student.loadFailed') }}</span>
              <button
                uiButton
                variant="ghost"
                size="sm"
                type="button"
                class="min-h-11"
                (click)="source.quizzes.reload()"
              >
                {{ t('editor.retry') }}
              </button>
            </div>
          } @else {
            <ul class="flex flex-col" aria-labelledby="home-quizzes-title">
              @for (quiz of items(); track quiz.id) {
                <li class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-2.5 first:border-t-0">
                  <div class="min-w-56 flex-[1_1_240px]">
                    <a
                      class="inline-flex min-h-11 items-center font-medium text-ink-strong [overflow-wrap:anywhere]"
                      [routerLink]="['/quizzes', quiz.id, 'take']"
                      >{{ quiz.title }}</a
                    >
                    <p class="text-xs text-ink-muted [overflow-wrap:anywhere]">
                      {{ quiz.course.name }} · {{ source.when(quiz) }}
                    </p>
                    <app-student-quiz-own [quiz]="quiz" />
                    @if (source.timeLeft(quiz); as left) {
                      <p class="mt-0.5 flex items-center gap-1 text-xs font-medium">
                        <ui-icon name="timer" class="text-base" /> {{ left }}
                      </p>
                    }
                  </div>
                  @if (quiz.status === 'OPEN' || quiz.status === 'IN_PROGRESS') {
                    <a
                      uiButton
                      variant="primary"
                      size="sm"
                      class="min-h-11"
                      [routerLink]="['/quizzes', quiz.id, 'take']"
                      [attr.aria-label]="
                        t(quiz.status === 'OPEN' ? 'student.startFor' : 'student.continueFor', { title: quiz.title })
                      "
                    >
                      {{ t(quiz.status === 'OPEN' ? 'student.start' : 'student.continue') }}
                    </a>
                  }
                </li>
              }
            </ul>
          }
        </div>
      </section>
    }
  `,
})
export class HomeQuizzes {
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly source = studentQuizList('/api/v1/me/quizzes?soon=true');
  protected readonly items = computed(() => this.source.list()?.data ?? []);
  protected readonly failed = computed(() => !this.source.list() && !!this.source.quizzes.error());
}
