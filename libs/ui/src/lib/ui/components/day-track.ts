import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { Formats, UI_TEXT } from '../i18n/ui-i18n';

/**
 * How a block stands: `done` has started and nothing is missing, `missed` has started with classes
 * still without attendance, `future` has not started (the school-wide fill). For a viewer who only
 * owns some blocks: `now` is one of theirs in progress (filled like `done`), `upcoming` is one of theirs that has not started (outlined, not filled) and
 * `free` is not theirs at all, so it is left as bare rail with no label.
 */
export type DayTrackStatus = 'done' | 'missed' | 'future' | 'upcoming' | 'now' | 'free';

export interface DayTrackBlock {
  /** `HH:mm`, 24 h. */
  start: string;
  end: string;
  kind: 'class' | 'break';
  status: DayTrackStatus;
  /** "Bloque 2", "Recreo". */
  label?: string;
  /** Classes of the block without attendance; shown as "N sin tomar" when above 0. */
  missedCount?: number;
  /** Replaces "N sin tomar" when `missedCount` is above 0 (a single class: "Sin tomar"). */
  missedText?: string;
  /** What shows under the block instead of `label` (e.g. the group's name); `label` stays the accessible name. */
  caption?: string;
}

interface Piece {
  /** Flex grow: the minutes the piece covers. */
  grow: number;
  block: DayTrackBlock | null;
  fill: string;
  /** Tooltip: "Bloque 1, 8:00 a 8:45". */
  title: string;
  /** What a narrow label shows: the block number, or nothing for a break. */
  short: string;
  /** What a wide label shows. */
  text: string;
}

const FILL: Record<DayTrackBlock['kind'], Record<DayTrackStatus, string>> = {
  class: {
    done: 'bg-ink',
    missed: 'bg-warning',
    future: 'border border-line-strong bg-surface-2',
    upcoming: 'bg-surface-1 ring-2 ring-inset ring-ink',
    now: 'bg-ink',
    free: '',
  },
  break: {
    done: 'bg-line-strong',
    missed: 'bg-line-strong',
    future: 'border border-line bg-surface-1',
    upcoming: 'border border-line bg-surface-1',
    now: 'bg-line-strong',
    free: '',
  },
};

const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
};
/** A free block shows no label; otherwise the caption, or the block's name (just its number when narrow). */
function labelOf(block: DayTrackBlock): Pick<Piece, 'short' | 'text'> {
  if (block.caption !== undefined) return { short: block.caption, text: block.caption };
  if (block.status === 'free') return { short: '', text: '' };
  return {
    short: block.kind === 'break' ? '' : (block.label?.match(/\d+/)?.[0] ?? block.label ?? ''),
    text: block.label ?? '',
  };
}
/** `09:40` → `9:40`. */
const compactClock = (time: string) => `${Number(time.slice(0, 2))}:${time.slice(3, 5)}`;

/**
 * The school day as one pill track: a segment per block, sized by its minutes, with gaps where no
 * block runs and a Runner Orange marker at the current time, centred on a continuous rail that runs across the whole day (gaps read as "no classes", not as a broken line). Under it each block carries its name
 * and, when classes of a started block have no attendance, an "N sin tomar" label, so the warning
 * is a word and not only a colour. A label that does not fit its block shows only the number (the full name and times stay in the tooltip and the list). Narrow containers (or `compact`) show only the first and last
 * time under the track.
 *
 *   <ui-day-track [blocks]="blocks" now="10:50" />
 *
 * The drawing is `aria-hidden`; screen readers get a list of blocks, each with its time and status
 * ("Bloque 2, 8:00 a 8:45, 2 clases sin asistencia"). The marker is hidden outside the day. Nothing
 * animates except a short slide of the marker, which `prefers-reduced-motion` turns off.
 */
@Component({
  selector: 'ui-day-track',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-day-track @container block' },
  template: `
    <div aria-hidden="true">
      <div [class]="compact() ? 'pt-1' : 'pt-1 @2xl:pt-6'">
        <!-- A continuous rail across the whole day: blocks sit on it, gaps stay part of the line. -->
        <div class="relative flex gap-1 rounded-full bg-surface-2" [class]="compact() ? 'h-3' : 'h-3.5'" data-rail>
          @for (piece of pieces(); track $index) {
            <span class="min-w-0 rounded-full" [class]="piece.fill" [style.flex]="piece.grow + ' 1 0'"></span>
          }
          @if (position(); as pos) {
            <span
              class="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface-1 bg-new transition-[left] duration-500 motion-reduce:transition-none"
              [style.left.%]="pos.percent"
              data-runner
            >
              @if (!compact()) {
                <span
                  class="type-caption type-num absolute bottom-full left-1/2 mb-1 hidden -translate-x-1/2 font-semibold whitespace-nowrap text-ink-strong @2xl:block"
                  >{{ t('dayTrack.now', { time: pos.label }) }}</span
                >
              }
            </span>
          }
        </div>
      </div>

      @if (!compact()) {
        <div class="mt-2.5 hidden gap-1 @2xl:flex" data-labels>
          @for (piece of pieces(); track $index) {
            <!-- Each cell is its own container: "Bloque 2" when it fits, just "2" when it does not. -->
            <div
              class="@container flex flex-col items-start gap-1"
              [class]="piece.block?.missedCount ? 'min-w-24' : 'min-w-0'"
              [style.flex]="piece.grow + ' 1 0'"
              [attr.title]="piece.title || null"
              data-label
            >
              @if (piece.block; as block) {
                <span
                  class="type-caption max-w-full overflow-hidden whitespace-nowrap text-ink-muted"
                  [class.text-ellipsis]="block.caption === undefined"
                >
                  @if (block.caption !== undefined) {
                    <!-- A caption is shown whole or not at all: hidden when it would be cut ("7°…"). -->
                    <span data-caption data-full>{{ piece.text }}</span>
                  } @else {
                    <span class="@[5rem]:hidden" data-short>{{ piece.short }}</span>
                    <span class="hidden @[5rem]:inline" data-full>{{ piece.text }}</span>
                  }
                </span>
                @if (block.missedCount) {
                  <span class="type-caption rounded-full bg-warning/20 px-2 font-semibold whitespace-nowrap text-ink-strong">
                    {{ block.missedText ?? t('dayTrack.notTaken', { count: block.missedCount }) }}
                  </span>
                }
              }
            </div>
          }
        </div>
      }
      @if (edges(); as edge) {
        <div class="type-caption type-num mt-2 flex justify-between text-ink-muted" [class.@2xl:hidden]="!compact()" data-edges>
          <span>{{ edge.first }}</span>
          <span>{{ edge.last }}</span>
        </div>
      }
    </div>

    <ol class="sr-only" [attr.aria-label]="t('dayTrack.blocks')">
      @for (line of descriptions(); track $index) {
        <li>{{ line }}</li>
      }
    </ol>
  `,
})
export class DayTrack {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(UI_TEXT);
  private readonly formats = inject(Formats);

  constructor() {
    afterRenderEffect({
      read: () => {
        this.pieces();
        this.compact();
        this.hideCutCaptions();
      },
    });
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => this.hideCutCaptions());
      observer.observe(this.host.nativeElement);
      // Web fonts change text widths without resizing anything.
      document.fonts?.ready.then(() => this.hideCutCaptions());
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
  }

  /** The name stays in the tooltip and the list; the drawing shows it only when it fits. */
  private hideCutCaptions() {
    for (const caption of this.host.nativeElement.querySelectorAll<HTMLElement>('[data-caption]')) {
      const cell = caption.parentElement as HTMLElement;
      caption.style.visibility = '';
      caption.style.visibility = cell.scrollWidth > cell.clientWidth ? 'hidden' : '';
    }
  }

  readonly blocks = input.required<DayTrackBlock[]>();
  /** The current time: `HH:mm`, or minutes since midnight. */
  readonly now = input<string | number | null>(null);
  /** Only the first and last time under the track, whatever the width. */
  readonly compact = input(false);

  /** Spanish keeps the compact 24-hour "13:00" of the track; English writes "1:00 PM". */
  private clock(time: string): string {
    return this.formats.language() === 'es' ? compactClock(time) : this.formats.current().clock(time);
  }

  private timeRange(block: DayTrackBlock): string {
    return this.t('dayTrack.range', { start: this.clock(block.start), end: this.clock(block.end) });
  }

  private readonly sorted = computed(() =>
    [...this.blocks()]
      .filter((b) => minutesOf(b.end) > minutesOf(b.start))
      .sort((a, b) => minutesOf(a.start) - minutesOf(b.start)),
  );

  private readonly range = computed(() => {
    const blocks = this.sorted();
    if (!blocks.length) return null;
    return { start: minutesOf(blocks[0].start), end: Math.max(...blocks.map((b) => minutesOf(b.end))) };
  });

  /** Blocks and the gaps between them, in order; overlaps are trimmed so pieces never stack. */
  protected readonly pieces = computed<Piece[]>(() => {
    const range = this.range();
    if (!range) return [];
    const pieces: Piece[] = [];
    let cursor = range.start;
    for (const block of this.sorted()) {
      const start = Math.max(minutesOf(block.start), cursor);
      const end = minutesOf(block.end);
      if (end <= start) continue;
      if (start > cursor) pieces.push({ grow: start - cursor, block: null, fill: '', title: '', short: '', text: '' });
      pieces.push({
        grow: end - start,
        block,
        fill: FILL[block.kind][block.status],
        title: `${block.label ?? ''}${block.label ? ', ' : ''}${this.timeRange(block)}${block.status === 'free' && block.kind === 'class' ? `, ${this.t('dayTrack.free')}` : ''}`,
        ...labelOf(block),
      });
      cursor = end;
    }
    return pieces;
  });

  protected readonly position = computed(() => {
    const range = this.range();
    const now = this.now();
    if (!range || now === null || now === undefined) return null;
    const minutes = typeof now === 'number' ? now : minutesOf(now);
    if (minutes < range.start || minutes > range.end) return null;
    const label = this.clock(
      typeof now === 'number' ? `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}` : now,
    );
    return { percent: ((minutes - range.start) / (range.end - range.start)) * 100, label };
  });

  protected readonly edges = computed(() => {
    const blocks = this.sorted();
    if (!blocks.length) return null;
    const last = blocks.reduce((a, b) => (minutesOf(b.end) > minutesOf(a.end) ? b : a));
    return { first: this.clock(blocks[0].start), last: this.clock(last.end) };
  });

  protected readonly descriptions = computed(() => {
    const now = this.now();
    const minutes = now === null || now === undefined ? null : typeof now === 'number' ? now : minutesOf(now);
    return this.sorted().map((b) => {
      const name = b.label ?? this.t(b.kind === 'break' ? 'dayTrack.break' : 'dayTrack.block');
      const head = `${name}, ${b.caption && b.status !== 'free' ? `${b.caption}, ` : ''}${this.timeRange(b)}`;
      if (b.kind === 'break') return head;
      if (b.status === 'free') return `${head}, ${this.t('dayTrack.free')}`;
      const live = minutes !== null && minutes >= minutesOf(b.start) && minutes < minutesOf(b.end);
      if (b.status === 'now') return `${head}, ${this.t('dayTrack.inProgress')}`;
      const state =
        b.status === 'future' || b.status === 'upcoming'
          ? this.t('dayTrack.upcoming')
          : b.missedCount
            ? this.t(b.missedCount === 1 ? 'dayTrack.missedOne' : 'dayTrack.missedMany', { count: b.missedCount })
            : this.t('dayTrack.taken');
      return `${head}, ${live ? `${this.t('dayTrack.inProgress')}, ` : ''}${state}`;
    });
  });
}
