import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { UiIconName } from '../icons/icons';
import { Icon } from './icon';

/** How urgent the row is. Neutral waits politely; warning is pending or late; danger is overdue. */
export type AttentionTone = 'neutral' | 'warning' | 'danger';

/**
 * One line of a "what needs you" list: a status icon in a round badge, a sentence, a detail line,
 * a short tag and one action. Put it inside a `<ul>`:
 *
 *   <ul>
 *     <li uiAttentionRow tone="danger" icon="receipt" title="3 cargos vencidos"
 *         detail="USD 450 sin cobrar, de 3 familias." tag="Vencidos">
 *       <a slot="action" uiButton variant="secondary" size="sm" routerLink="/cuentas">Ver cuentas</a>
 *     </li>
 *   </ul>
 *
 * Content without a `slot` (a `ui-meter`, say) sits under the detail line. The tag always carries a
 * word, never only a colour; the tone tints the icon badge and the tag. Rows are separated by a
 * hairline and have no shadow. The row pads itself to the card edge: put the list in a card
 * without `uiCardBody`.
 */
@Component({
  // Attribute selector on purpose: the host must stay a real <li> of the caller's <ul>.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[uiAttentionRow]',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-attention-row flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line px-4 py-4 sm:px-7' },
  template: `
    <span class="flex size-9 shrink-0 items-center justify-center rounded-full text-lg" [class]="badgeClass()">
      <ui-icon [name]="icon()" />
    </span>
    <div class="flex min-w-0 flex-[1_1_calc(100%-3.25rem)] flex-col sm:flex-[1_1_14rem] gap-0.5">
      <p class="type-body font-semibold text-ink-strong">{{ title() }}</p>
      @if (detail()) {
        <p class="text-sm text-ink-muted">{{ detail() }}</p>
      }
      <ng-content />
    </div>
    <!-- On phones the tag and the action share the line under the text, aligned with it. -->
    <div class="flex items-center gap-x-4 max-sm:basis-full max-sm:ps-13 sm:contents">
      @if (tag()) {
        <span class="type-caption whitespace-nowrap" [class]="tagClass()">{{ tag() }}</span>
      }
      <ng-content select="[slot=action]" />
    </div>
  `,
})
export class AttentionRow {
  readonly title = input.required<string>();
  readonly icon = input.required<UiIconName>();
  readonly tone = input<AttentionTone>('neutral');
  readonly detail = input<string>();
  /** Short status in words: "Desde 9:40", "Hace 4 días", "Vencidos". */
  readonly tag = input<string>();

  protected readonly badgeClass = computed(() => BADGE[this.tone()]);
  protected readonly tagClass = computed(() => TAG[this.tone()]);
}

const BADGE: Record<AttentionTone, string> = {
  neutral: 'bg-surface-2 text-ink-muted',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-error/15 text-error',
};
const TAG: Record<AttentionTone, string> = {
  neutral: 'text-ink-muted',
  warning: 'text-warning',
  danger: 'text-error',
};
