import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardTitle,
  Confirmation,
  EditorViewer,
  Error as ErrorComponent,
  Icon,
  Loader,
  Toast,
  UiRowActions,
} from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import Auth from '../auth/auth';
import { apiErrorMessage } from '../core/api-error-message';
import { loadErrorText } from '../core/load-error-text';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';

const QUESTION_TYPES = ['TEXT', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'MATCH'] as const;

type QuizDetail = {
  id: string;
  title: string;
  details: string;
  course?: { id: string; name: string } | null;
  teacher?: { firstName?: string; fatherName?: string } | null;
  questions: Array<{
    id: string;
    type: string;
    question: string;
    timeLimit?: number | null;
    options?: Array<{ id: string; option: string; isCorrect: boolean }>;
  }>;
};

@Component({
  selector: 'app-quiz',
  imports: [
    UiRowActions,
    Breadcrumbs,
    Badge,
    Card,
    CardBody,
    CardTitle,
    Button,
    RouterLink,
    Loader,
    EditorViewer,
    ErrorComponent,
    Icon,
  ],
  template: `
    @defer {
      @if (quizResource.hasValue()) {
        @let quiz = quizResource.value()!;
        <ui-breadcrumbs
          [items]="[
            { label: t('home'), link: '/' },
            { label: t('title'), link: '/quizzes' },
          ]"
        />
        <div uiCard class="mt-4">
          <div uiCardBody>
            <div class="flex justify-between items-start">
              <div>
                <h1 class="text-xl font-semibold mb-2">{{ quiz.title }}</h1>
                @if (quiz.course) {
                  <a uiBadge tone="action" [routerLink]="['/courses', quiz.course.id]">
                    {{ quiz.course.name }}
                  </a>
                }
                @if (quiz.teacher) {
                  <p class="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                    <ui-icon name="user" class="text-lg" />
                    {{ quiz.teacher.firstName }} {{ quiz.teacher.fatherName }}
                  </p>
                }
              </div>
              @if (auth.hasPermission('MANAGE_QUIZZES')) {
                <div class="flex items-center gap-2" data-testid="quiz-header">
                  <ui-row-actions
                    [actions]="[{ id: 'delete', label: t('delete'), icon: 'trash-2', tone: 'danger' }]"
                    [triggerText]="t('moreActions')"
                    (action)="deleteQuiz(quiz)"
                  />
                  <a uiButton variant="primary" [routerLink]="['/quizzes', quiz.id, 'edit']">
                    <ui-icon name="pencil" />
                    {{ t('edit') }}
                  </a>
                </div>
              }
            </div>
          </div>
        </div>
        <div uiCard class="mt-4">
          <div uiCardBody>
            <h3 uiCardTitle>{{ t('description') }}</h3>
            <lib-editor-viewer class="type-body" [innerHTML]="quiz.details" />
          </div>
        </div>
        <div uiCard class="mt-4">
          <div uiCardBody>
            <h3 uiCardTitle class="flex items-center gap-2">
              <ui-icon name="clipboard-list" />
              {{ t('questions', { count: quiz.questions.length }) }}
            </h3>
            <div class="flex flex-col gap-4">
              @for (q of quiz.questions; track q.id; let i = $index) {
                <div uiCard class="bg-surface-0">
                  <div uiCardBody class="py-4">
                    <div class="flex justify-between items-start">
                      <h4 class="font-semibold">{{ t('question', { number: i + 1 }) }}</h4>
                      <span uiBadge size="sm">
                        {{ typeLabel(q.type) }}
                      </span>
                    </div>
                    <div class="prose prose-sm max-w-none" [innerHTML]="q.question"></div>
                    @if (q.timeLimit && q.timeLimit > 0) {
                      <p class="text-sm text-ink-muted">
                        <ui-icon name="timer" class="text-base align-middle" />
                        {{ t(q.timeLimit === 1 ? 'oneSecond' : 'manySeconds', { count: q.timeLimit }) }}
                      </p>
                    }
                    @if (q.options?.length) {
                      <ul class="list-disc list-inside mt-2 space-y-1">
                        @for (opt of q.options; track opt.id) {
                          <li class="flex items-center gap-2">
                            {{ opt.option }}
                            @if (opt.isCorrect) {
                              <span uiBadge tone="success" size="sm" class="gap-1">
                                <ui-icon name="circle-check" class="text-sm!" />
                                {{ t('correct') }}
                              </span>
                            }
                          </li>
                        }
                      </ul>
                    }
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      } @else if (quizResource.error()) {
        <lib-error (retry)="quizResource.reload()" [description]="loadError()" />
      } @else {
        <div>{{ t('notFound') }}</div>
      }
    } @placeholder (minimum 1s) {
      <lib-loader />
    } @loading (after 100ms; minimum 1s) {
      <lib-loader />
    }
  `,
})
export default class Quiz {
  public id = input.required<string>();
  private http = inject(HttpClient);
  private router = inject(Router);
  public auth = inject(Auth);
  private confirmation = inject(Confirmation);
  private toast = inject(Toast);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(QUIZZES_TEXTS);

  public quizResource = httpResource<QuizDetail>(() => {
    if (!this.id()) return undefined;
    return `/api/v1/quizzes/${this.id()}`;
  });

  protected readonly loadError = loadErrorText(
    () => this.quizResource.error(),
    this.#i18n.language,
    () => this.t('loadFailed'),
  );

  protected typeLabel(type: string): string {
    const known = QUESTION_TYPES.find((t) => t === type);
    return known ? this.t(`type.${known}`) : type;
  }

  deleteQuiz(quiz: { id: string; title: string }) {
    this.confirmation
      .confirm({
        title: this.t('deleteTitle'),
        message: this.t('deleteConfirm', { title: quiz.title }),
      })
      .pipe(
        filter((result) => result),
        switchMap(() => this.http.delete(`/api/v1/quizzes/${quiz.id}`)),
      )
      .subscribe({
        next: () => {
          this.toast.showSuccess(this.t('deleted'));
          this.router.navigate(['/quizzes']);
        },
        error: (err: unknown) => {
          this.toast.showError(apiErrorMessage(err, this.t('deleteFailed')));
        },
      });
  }
}
