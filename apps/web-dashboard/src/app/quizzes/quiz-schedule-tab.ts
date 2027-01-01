import {
  Alert,
  Button,
  Card,
  CardBody,
  EmptyState,
  Icon,
  UiCheckbox,
  UiChoice,
  UiField,
  UiInput,
  UiRadio,
} from '#/ui';
import { Component, computed, inject, input, linkedSignal, output, viewChild } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import type { QuizDetail, QuizGroup } from '@/api-client-dashboard';
import type { QuizIssueCode } from '@/shared';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { QuizGradebookSettings } from './quiz-gradebook-settings';
import { differsFromReader, MissingItem } from './quiz-schedule-state';
import { QuizStateBadge } from './quiz-state-badge';
import { QuizWindow } from './quiz-window';

/** The *Programación* tab: the time limit and each group's schedule (FR-ACA-004.6, .7). */
@Component({
  selector: 'app-quiz-schedule-tab',
  imports: [
    Alert,
    Button,
    Card,
    CardBody,
    EmptyState,
    FormField,
    Icon,
    QuizGradebookSettings,
    QuizStateBadge,
    QuizWindow,
    UiCheckbox,
    UiChoice,
    UiField,
    UiInput,
    UiRadio,
  ],
  host: { class: 'flex flex-col gap-4' },
  template: `
    @if (!quiz()) {
      <section uiCard>
        <div uiCardBody class="flex flex-col items-start gap-3">
          <p>{{ t('schedule.saveFirst') }}</p>
          <button
            uiButton
            variant="primary"
            type="button"
            class="max-sm:min-h-11"
            [loading]="saving()"
            (click)="save.emit()"
          >
            {{ t('editor.save') }}
          </button>
        </div>
      </section>
    } @else {
      <section uiCard>
        <div uiCardBody class="flex flex-col gap-4">
          <ui-field
            class="max-w-xs"
            [label]="t('schedule.timeLimit')"
            [field]="timeLimit()"
            [hint]="t(quiz()!.started ? 'schedule.timeLimitLocked' : 'schedule.timeLimitHint')"
          >
            <input
              uiInput
              type="number"
              inputmode="numeric"
              step="1"
              class="w-full max-sm:h-11"
              data-field="time-limit"
              [placeholder]="t('schedule.noLimit')"
              [formField]="timeLimit()"
            />
          </ui-field>
          <fieldset class="flex flex-col gap-1" [disabled]="quiz()!.started" data-testid="quiz-layout">
            <legend class="mb-1 text-sm font-semibold text-ink-strong">{{ t('schedule.layout') }}</legend>
            @for (choice of layouts; track choice.value) {
              <label class="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  uiRadio
                  class="shrink-0 not-checked:[--input-color:var(--ui-line-control)]!"
                  name="quiz-layout"
                  [checked]="oneAtATime()().value() === choice.value"
                  (change)="oneAtATime()().value.set(choice.value)"
                />
                {{ t(choice.label) }}
              </label>
            }
            @if (quiz()!.started) {
              <p class="text-sm text-ink-muted">{{ t('schedule.layoutLocked') }}</p>
            }
          </fieldset>
          <ui-choice
            class="[&_label]:flex [&_label]:min-h-11 [&_label]:items-center [&>input]:mt-3 [&>div]:pt-0"
            data-testid="quiz-show-answers"
            [label]="t('schedule.showAnswers')"
            [hint]="t(written() ? 'schedule.showAnswersWritten' : 'schedule.showAnswersHint')"
          >
            <input type="checkbox" uiCheckbox [formField]="showAnswers()" />
          </ui-choice>
        </div>
      </section>

      @if (grades() && shown()) {
        <app-quiz-gradebook-settings [quiz]="quiz()!" [courseChanged]="courseChanged()" />
      }

      <section class="flex flex-col gap-3">
        <h2 class="text-lg font-semibold">{{ t('schedule.groups') }}</h2>
        @if (elsewhere()) {
          <p class="text-sm text-ink-muted">{{ t('schedule.timezone', { zone: quiz()!.timezone }) }}</p>
        }
        @if (courseChanged()) {
          <div class="flex flex-col items-start gap-3">
            <p>{{ t('schedule.saveCourse') }}</p>
            <button uiButton type="button" class="max-sm:min-h-11" [loading]="saving()" (click)="save.emit()">
              {{ t('editor.save') }}
            </button>
          </div>
        } @else if (!quiz()!.groups.length) {
          <lib-empty-state icon="users" [title]="t('schedule.noGroups')" [description]="t('schedule.noGroupsHint')" />
        } @else {
          @if (missing().length) {
            <div uiAlert tone="warning" class="flex flex-col items-start gap-2" data-testid="schedule-missing">
              <p class="font-semibold">{{ t('schedule.missing') }}</p>
              @if (incompleteCount(); as count) {
                <p class="text-sm">
                  {{ count === 1 ? t('editor.oneIncomplete') : t('editor.manyIncomplete', { count }) }}
                </p>
              }
              <ul class="flex w-full flex-col gap-1">
                @for (item of missing(); track $index) {
                  <li>
                    <button
                      uiButton
                      variant="ghost"
                      type="button"
                      class="h-auto min-h-11 justify-start py-1 text-left whitespace-normal"
                      (click)="fix.emit(item)"
                    >
                      <ui-icon name="circle-alert" />
                      {{ itemText(item) }}
                    </button>
                  </li>
                }
              </ul>
            </div>
          } @else {
            <button
              uiButton
              variant="primary"
              type="button"
              class="self-start max-sm:min-h-11"
              data-schedule="all"
              (click)="schedule.emit(null)"
            >
              <ui-icon name="calendar-clock" /> {{ t('schedule.action') }}
            </button>
          }
          <ul class="flex flex-col gap-3">
            @for (group of quiz()!.groups; track group.id) {
              <li uiCard data-testid="quiz-group">
                <div uiCardBody class="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <h3 class="min-w-0 font-semibold [overflow-wrap:anywhere]">{{ group.name }}</h3>
                      @if (group.schedule; as times) {
                        <app-quiz-state-badge size="sm" [state]="times.state" />
                      }
                    </div>
                    <p class="text-sm text-ink-muted">
                      @if (group.schedule; as times) {
                        <app-quiz-window
                          [opensAt]="times.opensAt"
                          [closesAt]="times.closesAt"
                          [timeZone]="quiz()!.timezone"
                        />
                      } @else {
                        {{ t('schedule.none') }}
                      }
                    </p>
                    @if (!group.inCourse) {
                      <p class="text-sm text-ink-muted">{{ t('schedule.outside') }}</p>
                    }
                    @if (published(group)) {
                      <p class="text-sm text-ink-muted" data-testid="quiz-group-published">
                        {{ t('schedule.publishedNote') }}
                      </p>
                    } @else if (group.schedule?.started) {
                      <p class="text-sm text-ink-muted">{{ t('schedule.startedNote') }}</p>
                    }
                  </div>
                  <div class="flex flex-wrap gap-2">
                    @if (group.inCourse && !missing().length && !published(group)) {
                      <button
                        uiButton
                        type="button"
                        class="min-h-11"
                        [attr.data-schedule]="group.id"
                        [attr.aria-label]="
                          t(group.schedule ? 'schedule.changeFor' : 'schedule.actionFor', { group: group.name })
                        "
                        (click)="schedule.emit(group)"
                      >
                        {{ t(group.schedule ? 'schedule.change' : 'schedule.action') }}
                      </button>
                    }
                    @if (group.schedule && !group.schedule.started && !published(group)) {
                      <button
                        uiButton
                        variant="ghost"
                        type="button"
                        class="min-h-11"
                        [attr.aria-label]="t('schedule.removeFor', { group: group.name })"
                        (click)="remove.emit(group)"
                      >
                        {{ t('schedule.remove') }}
                      </button>
                    }
                  </div>
                </div>
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
})
export class QuizScheduleTab {
  /** The quiz as the server has it; null until the first save. */
  readonly quiz = input.required<QuizDetail | null>();
  readonly timeLimit = input.required<FieldTree<number | null>>();
  /** FR-ACA-004.23. */
  readonly oneAtATime = input.required<FieldTree<boolean>>();
  /** BR .14. */
  readonly showAnswers = input.required<FieldTree<boolean>>();
  /** The draft has a written question. */
  readonly written = input(false);
  readonly missing = input.required<MissingItem[]>();
  /** The draft is of another course than the saved one, whose groups these are. */
  readonly courseChanged = input(false);
  readonly saving = input(false);
  /** The person writes grades, so the quiz can count for one (ACA-004 FR .18). */
  readonly grades = input(false);
  /** The tab is the one on screen. */
  readonly active = input(false);

  /** The grade card reads the gradebook from the first time the tab shows, and stays with its choices. */
  protected readonly shown = linkedSignal<boolean, boolean>({
    source: this.active,
    computation: (active, previous) => active || !!previous?.value,
  });
  private readonly gradeSettings = viewChild(QuizGradebookSettings);
  /** Something chosen in the grade card isn't saved. */
  readonly gradeDirty = computed(() => this.gradeSettings()?.dirty() ?? false);

  readonly save = output<void>();
  /** A group's button, or null for the main one. */
  readonly schedule = output<QuizGroup | null>();
  readonly remove = output<QuizGroup>();
  readonly fix = output<MissingItem>();

  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly layouts = [
    { value: false, label: 'schedule.allAtOnce' },
    { value: true, label: 'schedule.oneAtATime' },
  ] as const;

  protected readonly elsewhere = computed(() => {
    const zone = this.quiz()?.timezone;
    return !!zone && differsFromReader(zone);
  });
  protected readonly incompleteCount = computed(() => this.missing().filter((item) => item.key).length);

  /** Published results lock a group's times; without written answers there is nothing published by hand. */
  protected published(group: QuizGroup): boolean {
    return !!group.schedule?.published && !!this.quiz()?.questions.some((q) => q.type === 'TEXT');
  }

  protected itemText({ key, number, codes }: MissingItem): string {
    const issues = codes.map((code: QuizIssueCode) => this.t(`issue.${code}`)).join(' · ');
    return key ? this.t('schedule.missingQuestion', { number, issues }) : issues;
  }
}
