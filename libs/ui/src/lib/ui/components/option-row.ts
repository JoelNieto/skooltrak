import { Component, Directive, ElementRef, inject, input } from '@angular/core';
import { Icon } from './icon';

export type OptionMode = 'check' | 'radio';

/**
 * The container of a set of `ui-option-row`s: a single-choice `radiogroup` (name it with
 * `aria-label` or `aria-labelledby`). Arrow keys move to the previous or next enabled row and
 * choose it, as in a native radio group; Home and End jump to the ends.
 *
 *   <div uiOptionGroup aria-label="Hijo">
 *     <ui-option-row title="Sofía" [selected]="id() === 1" (click)="id.set(1)" />
 *   </div>
 */
@Directive({
  selector: '[uiOptionGroup]',
  host: { role: 'radiogroup', '(keydown)': 'onKeydown($event)' },
})
export class OptionGroup {
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /**
   * Arrow keys also choose the row they land on, as a native radio group does. Turn it off when
   * choosing closes the list (a sheet): the arrows then only move focus and Enter or Space chooses.
   */
  readonly selectOnArrow = input(true);

  protected onKeydown(event: KeyboardEvent): void {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const radios = [...this.#host.querySelectorAll<HTMLButtonElement>('button[role="radio"]:not(:disabled)')];
    const current = radios.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    event.preventDefault();
    const last = radios.length - 1;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowDown' || event.key === 'ArrowRight'
            ? (current + 1) % radios.length
            : (current - 1 + radios.length) % radios.length;
    radios[next].focus();
    if (this.selectOnArrow()) radios[next].click();
  }
}

/**
 * A selectable row: the whole row is one button, at least 60 px tall. Put it inside a
 * `uiOptionGroup`: both modes are a single choice, announced as a radio with its state. `check`
 * shows a check and a tinted background when chosen (a list where the current item is ticked);
 * `radio` shows a radio that fills in (a choice to confirm). The consumer owns the state: bind
 * `selected` and handle `(click)` on the row.
 *
 *   <ui-option-row mode="radio" title="Ana Torres" subtitle="Matemáticas" [selected]="pick() === 1" (click)="pick.set(1)">
 *     <ui-avatar uiOptionLead name="Ana Torres" color="teal" [size]="44" />
 *     <span uiBadge tone="new" size="sm" uiOptionTrail>3</span>
 *   </ui-option-row>
 *
 * `subtitle` and `detail` are two optional lines under the title. Long text wraps, never truncates.
 */
@Component({
  selector: 'ui-option-row',
  imports: [Icon],
  host: { class: 'ui-option-row block' },
  template: `
    <button
      type="button"
      role="radio"
      class="ui-option-row__button flex min-h-15 w-full cursor-pointer items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
      [class.bg-action-subtle]="selected() && mode() === 'check'"
      [class.hover:bg-action-subtle]="selected() && mode() === 'check'"
      [attr.aria-checked]="selected()"
      [attr.aria-label]="label() ?? null"
      [disabled]="disabled()"
    >
      <ng-content select="[uiOptionLead]" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="type-body font-semibold wrap-anywhere text-ink-strong">{{ title() }}</span>
        @if (subtitle()) {
          <span class="text-sm wrap-anywhere text-ink-muted">{{ subtitle() }}</span>
        }
        @if (detail()) {
          <span class="text-sm wrap-anywhere text-ink-muted">{{ detail() }}</span>
        }
      </span>
      <ng-content select="[uiOptionTrail]" />
      @if (mode() === 'check') {
        <span class="flex size-6 shrink-0 items-center justify-center text-xl text-action">
          @if (selected()) {
            <ui-icon name="check" />
          }
        </span>
      } @else {
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full border-2"
          [class.border-action]="selected()"
          [class.border-line-control]="!selected()"
          aria-hidden="true"
        >
          @if (selected()) {
            <span class="size-3 rounded-full bg-action"></span>
          }
        </span>
      }
    </button>
  `,
})
export class OptionRow {
  readonly title = input.required<string>();
  /** First line under the title: the group, the course. */
  readonly subtitle = input<string>();
  /** Second line under the title. */
  readonly detail = input<string>();
  readonly mode = input<OptionMode>('check');
  readonly selected = input(false);
  readonly disabled = input(false);
  /** The accessible name when the visible text alone is not enough ("Sofía Herrera, 4.° B, Colegio San Agustín, 3 alertas"). */
  readonly label = input<string>();
}
