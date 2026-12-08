import { booleanAttribute, Directive, input } from '@angular/core';

export type ChipSize = 'sm' | 'md';
export type ChipTone = 'neutral' | 'warning';

/**
 * A pill-shaped toggle for filters (ACA-001 FR .7): one of a row of choices, where the chosen one
 * is filled. It is a real button whose state is announced through `aria-pressed`, so put the row in
 * a `role="group"` with an `aria-label`:
 *
 *   <div role="group" aria-label="Filtrar por área" class="flex flex-wrap gap-2">
 *     @for (chip of chips(); track chip.key) {
 *       <button uiChip [pressed]="area() === chip.key" (click)="area.set(chip.key)">
 *         {{ chip.label }} <span uiChipCount>{{ chip.count }}</span>
 *       </button>
 *     }
 *   </div>
 *
 * With `radio`, the chip is one option of a single choice (`role="radio"`, `aria-checked`) and the row is a
 * `role="radiogroup"`; use it where choosing one replaces another (the category of a message).
 *
 * `uiChipCount` styles an optional count after the label.
 *
 * `size="sm"` is a compact chip (h-8) for secondary rows; `md` (default) is h-10. `tone="warning"`
 * outlines the chip, and tints its count, with the status warning token, for choices that flag
 * something to fix; once pressed it is the same action fill (the school's primary, with its readable `action-content` text) as any other chip. The count stays at 90% on that fill, so it remains legible; the focus outline is offset by 2px, so it shows around the filled chip.
 */
@Directive({
  selector: 'button[uiChip]',
  host: {
    type: 'button',
    class:
      'ui-chip inline-flex cursor-pointer items-center gap-1.5 rounded-full border text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 [&.ui-chip--warning:not(.ui-chip--pressed)_.ui-chip__count]:text-warning [&.ui-chip--warning:not(.ui-chip--pressed)_.ui-chip__count]:opacity-100 [&.ui-chip--pressed_.ui-chip__count]:opacity-90',
    '[attr.role]': "radio() ? 'radio' : null",
    '[attr.aria-pressed]': 'radio() ? null : pressed()',
    '[attr.aria-checked]': 'radio() ? pressed() : null',
    '[class.ui-chip--pressed]': 'pressed()',
    '[class.border-action]': 'pressed()',
    '[class.bg-action]': 'pressed()',
    '[class.text-action-content]': 'pressed()',
    '[class.h-10]': "size() === 'md'",
    '[class.px-4]': "size() === 'md'",
    '[class.h-8]': "size() === 'sm'",
    '[class.px-3]': "size() === 'sm'",
    '[class.ui-chip--warning]': "tone() === 'warning'",
    '[class.border-line-control]': "!pressed() && tone() === 'neutral'",
    '[class.border-warning]': "!pressed() && tone() === 'warning'",
    '[class.bg-surface-1]': '!pressed()',
    '[class.text-ink]': '!pressed()',
    '[class.hover:bg-surface-2]': '!pressed()',
  },
})
export class Chip {
  /** Whether this choice is the selected one. */
  readonly pressed = input(false);
  /** `md` (h-10, default) or the compact `sm` (h-8). */
  readonly size = input<ChipSize>('md');
  /** Announce the chip as a radio of a group instead of a toggle button. */
  readonly radio = input(false, { transform: booleanAttribute });
  /** `neutral` (default) or `warning`: a warning-token outline for choices that flag a gap. */
  readonly tone = input<ChipTone>('neutral');
}

/** The count after a chip's label: lighter, in tabular figures. */
@Directive({
  selector: '[uiChipCount]',
  host: { class: 'ui-chip__count text-xs font-medium type-num opacity-75' },
})
export class ChipCount {}
