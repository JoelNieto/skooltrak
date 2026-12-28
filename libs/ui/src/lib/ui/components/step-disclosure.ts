import { Component, computed, input, output, inject } from '@angular/core';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';

/** `open` shows the content; `done` is folded with its summary and *Cambiar*; `pending` and `disabled` are folded and empty. */
export type StepState = 'open' | 'done' | 'pending' | 'disabled';

let nextStepId = 0;

/**
 * One step of a form that folds as it is completed (COM-006 §7): a number, a title and, once done and
 * folded, a one-line summary with a *Cambiar* affordance. The header is one button that toggles the
 * step (`aria-expanded`, `aria-controls`); the content is projected. The parent owns the state, and
 * reacts to `toggled`.
 *
 *   <ui-step-disclosure [number]="2" title="¿A quién?" [state]="step()" summary="Tomás Rivas" (toggled)="step.set('open')">
 *     <ui-avatar uiStepLead name="Tomás Rivas" [size]="20" />
 *     ...the choices...
 *   </ui-step-disclosure>
 *
 * - `disabled` steps cannot be focused or pressed (an earlier step is still to do); `pending` steps can.
 * - When `done` and folded, the button's accessible name is "<title>: <summary>. Cambiar".
 * - The content stays in the DOM while folded (hidden), so what was typed in it is kept.
 * - `[uiStepLead]` is an optional avatar for the summary line.
 */
@Component({
  selector: 'ui-step-disclosure',
  imports: [Icon],
  host: {
    class: 'ui-step-disclosure block rounded-lg border border-line bg-surface-1',
    '[attr.data-state]': 'state()',
  },
  template: `
    <button
      type="button"
      class="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg px-4 py-2 text-start transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
      [id]="headerId"
      [disabled]="state() === 'disabled'"
      [attr.aria-expanded]="state() === 'open'"
      [attr.aria-controls]="panelId"
      [attr.aria-label]="name()"
      (click)="toggled.emit()"
    >
      <span
        class="flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
        [class.bg-action]="state() === 'open'"
        [class.text-action-content]="state() === 'open'"
        [class.bg-success]="state() === 'done'"
        [class.text-success-content]="state() === 'done'"
        [class.bg-surface-2]="state() === 'pending' || state() === 'disabled'"
        [class.text-ink-muted]="state() === 'pending' || state() === 'disabled'"
        aria-hidden="true"
      >
        @if (state() === 'done') {
          <ui-icon name="check" />
        } @else {
          {{ number() }}
        }
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="type-body font-semibold wrap-anywhere text-ink-strong">{{ title() }}</span>
        @if (folded()) {
          <span class="flex items-center gap-2 text-sm text-ink-muted">
            <ng-content select="[uiStepLead]" />
            <span class="min-w-0 wrap-anywhere">{{ summary() }}</span>
          </span>
        }
      </span>
      @if (state() === 'done' && !open()) {
        <span class="shrink-0 text-sm font-semibold text-action" aria-hidden="true">{{ t('step.change') }}</span>
      }
    </button>
    <div [id]="panelId" role="region" [attr.aria-labelledby]="headerId" class="px-4 pb-4" [hidden]="!open()">
      <ng-content />
    </div>
  `,
})
export class StepDisclosure {
  protected readonly t = inject(UI_TEXT);
  readonly number = input.required<number>();
  readonly title = input.required<string>();
  readonly state = input<StepState>('pending');
  /** One line under the title once the step is `done`: what was chosen. */
  readonly summary = input<string | null>(null);
  /** The header was pressed: the owner decides which step opens. */
  readonly toggled = output<void>();

  protected readonly headerId = `ui-step-header-${nextStepId}`;
  protected readonly panelId = `ui-step-panel-${nextStepId++}`;

  protected readonly open = computed(() => this.state() === 'open');
  protected readonly folded = computed(() => this.state() === 'done' && !!this.summary());
  /** "¿A quién?: Tomás Rivas. Cambiar" when done and folded; otherwise the visible text is the name. */
  protected readonly name = computed(() =>
    this.folded() ? this.t('step.changeLabel', { title: this.title(), summary: this.summary() ?? '' }) : null,
  );
}
