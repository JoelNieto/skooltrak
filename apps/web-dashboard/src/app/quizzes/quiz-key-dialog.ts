import { Alert, Button, EditorViewer, Formats, ModalFooter, UiCheckbox, UiField, UiInput, UiRadio } from '#/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { form, FormField, validate } from '@angular/forms/signals';
import type { QuizDetail, QuizKeyEffect, QuizKeyInput } from '@/api-client-dashboard';
import { cleanRichText, QUIZ_LIMITS } from '@/shared';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { QUIZZES_TEXTS } from './i18n/quizzes.texts';
import { optionLabel, RICH_TEXT_CLASS } from './quiz-paper';

export type QuizKeyData = {
  quizId: string;
  /** As the server has it: the options with the stored key. */
  question: QuizDetail['questions'][number];
};

/**
 * FR-ACA-004.16: which options of a closed question are right. First the choice, then in the same dialog what
 * correcting it would change. Closes with the new key once saved, or `false`.
 */
@Component({
  selector: 'app-quiz-key-dialog',
  imports: [Alert, Button, EditorViewer, FormField, ModalFooter, UiCheckbox, UiField, UiInput, UiRadio],
  template: `
    <form class="flex flex-col gap-4" novalidate (submit)="$event.preventDefault(); effect() ? correct() : preview()">
      @if (text()) {
        <lib-editor-viewer [class]="richText" [innerHTML]="text()" />
      }
      @if (effect(); as effect) {
        <div class="flex flex-col gap-2" data-testid="key-effect" tabindex="-1">
          <ul class="flex flex-col gap-1">
            @for (option of picked(); track option.id) {
              <li class="[overflow-wrap:anywhere]">
                <span class="text-sm text-ink-muted">{{ t('graded.rightAnswer') }}:</span> {{ option.label }}
              </li>
            }
          </ul>
          <p class="font-semibold">{{ summary() }}</p>
          @if (kept()) {
            <p>{{ kept() }}</p>
          }
        </div>
        @if (effect.reasonRequired) {
          <ui-field [label]="t('score.reason')" [field]="reasonForm" [hint]="t('score.reasonHint')" required>
            <input uiInput type="text" class="w-full max-sm:h-11" data-field="reason" [formField]="reasonForm" />
          </ui-field>
        }
      } @else {
        <fieldset class="flex min-w-0 flex-col gap-2">
          <legend class="mb-1 text-sm text-ink-muted">
            {{ many() ? t('question.pickMany') : t('question.pickOne') }}
          </legend>
          @for (option of options(); track option.id) {
            <label
              [for]="'key-option-' + option.id"
              class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line-control px-3 py-2 has-checked:border-action has-checked:bg-action-subtle"
            >
              @if (many()) {
                <input
                  type="checkbox"
                  uiCheckbox
                  class="shrink-0"
                  [id]="'key-option-' + option.id"
                  [checked]="chosen().includes(option.id)"
                  (change)="choose(option.id, $event)"
                />
              } @else {
                <input
                  type="radio"
                  uiRadio
                  class="shrink-0"
                  name="quiz-key"
                  [id]="'key-option-' + option.id"
                  [checked]="chosen().includes(option.id)"
                  (change)="choose(option.id, $event)"
                />
              }
              <span class="min-w-0 [overflow-wrap:anywhere]">{{ option.label }}</span>
            </label>
          }
        </fieldset>
      }
      @if (error()) {
        <div uiAlert tone="danger" role="alert">{{ error() }}</div>
      }
      <div uiModalFooter class="flex flex-wrap justify-end gap-2">
        @if (effect(); as effect) {
          <button uiButton variant="ghost" type="button" class="max-sm:min-h-11" [disabled]="busy()" (click)="back()">
            {{ t('key.back') }}
          </button>
          <button uiButton variant="primary" type="submit" class="max-sm:min-h-11" [loading]="busy()">
            {{ t(effect.changed ? 'key.regrade' : 'key.confirm') }}
          </button>
        } @else {
          <button
            uiButton
            variant="ghost"
            type="button"
            class="max-sm:min-h-11"
            [disabled]="busy()"
            (click)="closeModal.emit(false)"
          >
            {{ t('dialog.cancel') }}
          </button>
          <button uiButton variant="primary" type="submit" class="max-sm:min-h-11" [loading]="busy()">
            {{ t('key.continue') }}
          </button>
        }
      </div>
    </form>
  `,
})
export class QuizKeyDialog implements OnInit {
  readonly data = input.required<QuizKeyData>();
  readonly closeModal = output<string[] | false>();

  readonly #http = inject(HttpClient);
  readonly #formats = inject(Formats);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(I18n).area(QUIZZES_TEXTS);
  protected readonly richText = RICH_TEXT_CLASS;
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly chosen = signal<string[]>([]);
  /** What the choice would change; null while choosing. */
  protected readonly effect = signal<QuizKeyEffect | null>(null);
  readonly #reason = signal('');
  protected readonly reasonForm = form(this.#reason, (path) => {
    validate(path, ({ value }) => {
      const length = value().trim().length;
      const { minReasonLength: min, maxReasonLength: max } = QUIZ_LIMITS;
      return !this.effect()?.reasonRequired || (length >= min && length <= max)
        ? undefined
        : { kind: 'reason', message: this.t('score.reasonInvalid', { min, max }) };
    });
  });

  protected readonly text = computed(() => cleanRichText(this.data().question.question));
  protected readonly many = computed(() => this.data().question.type === 'MULTIPLE_CHOICE');
  protected readonly options = computed(() => {
    const { type, options } = this.data().question;
    return options.map(({ id, option }) => ({ id, label: optionLabel(type, option, this.t) }));
  });
  protected readonly picked = computed(() => this.options().filter((o) => this.chosen().includes(o.id)));

  protected readonly summary = computed(() => {
    const effect = this.effect();
    if (!effect) return '';
    const { changed, up, down } = effect;
    if (!changed) return this.t('key.noChange');
    const rises = up ? this.#counted(up, 'key.upOne', 'key.upMany') : '';
    const falls = down ? this.#counted(down, 'key.downOne', 'key.downMany') : '';
    const detail = rises && falls ? this.t('key.both', { up: rises, down: falls }) : rises || falls;
    return this.t(changed === 1 ? 'key.changedOne' : 'key.changedMany', { count: this.#number(changed), detail });
  });
  protected readonly kept = computed(() => {
    const count = this.effect()?.keptByHand ?? 0;
    return count ? this.#counted(count, 'key.keptOne', 'key.keptMany') : '';
  });

  ngOnInit(): void {
    this.chosen.set(this.#stored());
  }

  #stored(): string[] {
    return this.data().question.options.flatMap((o) => (o.isCorrect ? [o.id] : []));
  }

  #number(value: number): string {
    return this.#formats.current().number(value);
  }

  #counted<K extends Parameters<typeof this.t>[0]>(count: number, one: K, many: K): string {
    return this.t(count === 1 ? one : many, { count: this.#number(count) });
  }

  protected choose(id: string, event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    this.error.set('');
    if (!this.many()) this.chosen.set([id]);
    else this.chosen.update((all) => (checked ? [...all, id] : all.filter((each) => each !== id)));
  }

  #url(): string {
    const { quizId, question } = this.data();
    return `/api/v1/quizzes/${quizId}/questions/${question.id}/key`;
  }

  protected async preview(): Promise<void> {
    if (this.busy()) return;
    const chosen = this.chosen();
    const stored = this.#stored();
    if (!chosen.length) return this.error.set(this.t('key.none'));
    if (chosen.length === stored.length && stored.every((id) => chosen.includes(id))) {
      return this.error.set(this.t('key.same'));
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const body: QuizKeyInput = { correctOptionIds: chosen };
      this.effect.set(await firstValueFrom(this.#http.post<QuizKeyEffect>(`${this.#url()}/preview`, body)));
      this.reasonForm().reset();
      this.#focus('[data-testid="key-effect"]');
    } catch (error) {
      this.error.set(apiErrorMessage(error, this.t('key.previewFailed')));
    } finally {
      this.busy.set(false);
    }
  }

  protected back(): void {
    this.effect.set(null);
    this.error.set('');
    this.#focus('input:checked');
  }

  protected async correct(): Promise<void> {
    const effect = this.effect();
    if (this.busy() || !effect) return;
    this.reasonForm().markAsTouched();
    if (this.reasonForm().invalid()) return this.#focus('[data-field="reason"]');
    const body: QuizKeyInput = {
      correctOptionIds: this.chosen(),
      ...(effect.reasonRequired && { reason: this.#reason().trim() }),
    };
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.#http.put<QuizKeyEffect>(this.#url(), body));
      this.closeModal.emit(body.correctOptionIds);
    } catch (error) {
      // Results published since the preview: now a reason is needed.
      if ((error as HttpErrorResponse).error?.code === 'QUIZ_REASON_REQUIRED') {
        this.effect.set({ ...effect, reasonRequired: true });
      }
      this.error.set(apiErrorMessage(error, this.t('key.failed')));
      this.busy.set(false);
    }
  }

  #focus(selector: string): void {
    afterNextRender(() => this.#host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.#injector,
    });
  }
}
