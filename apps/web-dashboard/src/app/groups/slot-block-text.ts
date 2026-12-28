import { Component, computed, input } from '@angular/core';

/** Blocks lower than this (43 minutes or less) put the course name first, so it is always visible. */
export const COMPACT_BLOCK_PX = 66;
/** From this height the time range may take two lines without pushing the other lines out. */
const TALL_BLOCK_PX = 80;
/** A compact block at least this high still has room for its third line. */
const META_BLOCK_PX = 50;

/**
 * The lines of a class block in a week grid: time, course and place. In a block too low for two lines of
 * time, the range shows when it fits in one line and only the start otherwise (the block's accessible
 * name and title keep both ends). Projected content (badge, grip) sits beside the time.
 */
@Component({
  selector: 'app-slot-block-text',
  host: { class: 'contents' },
  template: `
    <span class="flex w-full shrink-0 items-center justify-between gap-1" [class.order-2]="compact()">
      <span
        class="@container min-w-0 flex-1 text-[11px] font-medium text-ink tabular-nums"
        [class.leading-[14px]]="compact()"
      >
        @if (tall()) {
          <span class="block" data-range>{{ range() }}</span>
        } @else if (crossesHalf()) {
          <span class="block truncate @min-[122px]:hidden" data-start>{{ start() }}</span>
          <span class="hidden truncate @min-[122px]:block" data-range>{{ range() }}</span>
        } @else {
          <span class="block truncate @min-[96px]:hidden" data-start>{{ start() }}</span>
          <span class="hidden truncate @min-[96px]:block" data-range>{{ range() }}</span>
        }
      </span>
      <ng-content />
    </span>
    <span
      class="w-full shrink-0 truncate text-[13px] font-semibold"
      [class]="compact() ? 'order-1 leading-4' : 'leading-[17px]'"
      data-name
      >{{ name() }}</span
    >
    @if (showMeta()) {
      <span
        class="w-full shrink-0 truncate text-xs leading-[15px] font-medium text-ink-muted"
        [class.order-3]="compact()"
        >{{ meta() }}</span
      >
    }
  `,
})
export class SlotBlockText {
  readonly name = input.required<string>();
  readonly meta = input.required<string>();
  /** "12:00 a. m.": the start alone. */
  readonly start = input.required<string>();
  /** `clockRange` of the slot. */
  readonly range = input.required<string>();
  /** The block's height in px. */
  readonly height = input.required<number>();

  protected readonly compact = computed(() => this.height() < COMPACT_BLOCK_PX);
  protected readonly tall = computed(() => this.height() >= TALL_BLOCK_PX);
  protected readonly showMeta = computed(() => !this.compact() || this.height() >= META_BLOCK_PX);
  /** A range that names both halves of the day keeps the start as written, and is wider. */
  protected readonly crossesHalf = computed(() => this.range().startsWith(this.start()));
}
