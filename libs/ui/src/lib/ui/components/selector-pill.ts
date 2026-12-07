import { Component, input } from '@angular/core';
import { Icon } from './icon';

/**
 * The header pill that opens a chooser sheet: an avatar, the current choice, a chevron and an
 * optional dot for something waiting in the other choices. It is a button named by its `label`
 * (the avatar is decorative); the dot adds `dotLabel` as hidden text, so it is never colour alone.
 *
 *   <ui-selector-pill label="Sofía" (click)="open()">
 *     <ui-avatar uiPillAvatar name="Sofía Herrera" color="teal" [size]="32" />
 *   </ui-selector-pill>
 *
 * The avatar goes in the `[uiPillAvatar]` slot; the pill is at least 44 px tall. It opens a dialog.
 */
@Component({
  selector: 'ui-selector-pill',
  imports: [Icon],
  host: { class: 'ui-selector-pill inline-flex max-w-full' },
  template: `
    <button
      type="button"
      class="relative inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full border border-line-control bg-surface-1 py-1 ps-1 pe-3 text-ink-strong transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      aria-haspopup="dialog"
    >
      <ng-content select="[uiPillAvatar]" />
      <span class="min-w-0 truncate text-sm font-semibold">{{ label() }}</span>
      <ui-icon name="chevron-down" class="shrink-0 text-lg text-ink-muted" />
      @if (dot()) {
        <span class="sr-only">, {{ dotLabel() }}</span>
        <span class="absolute -end-0.5 -top-0.5 size-3 rounded-full border-2 border-surface-1 bg-new" aria-hidden="true"></span>
      }
    </button>
  `,
})
export class SelectorPill {
  /** The current choice, shown and used as the button's name. */
  readonly label = input.required<string>();
  /** Shows a dot: something waits in the other choices. */
  readonly dot = input(false);
  /** Said after the label when the dot shows: "hay alertas en otros hijos". */
  readonly dotLabel = input('con novedades');
}
