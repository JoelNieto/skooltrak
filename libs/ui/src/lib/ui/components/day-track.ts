import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * How a block stands: `done` has started and nothing is missing, `missed` has started with classes
 * still without attendance, `future` has not started.
 */
export type DayTrackStatus = 'done' | 'missed' | 'future';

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
}

const FILL: Record<DayTrackBlock['kind'], Record<DayTrackStatus, string>> = {
  class: { done: 'bg-ink', missed: 'bg-warning', future: 'border border-line-strong bg-surface-2' },
  break: { done: 'bg-line-strong', missed: 'bg-line-strong', future: 'border border-line bg-surface-1' },
};

const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
};
/** `09:40` → `9:40`. */
const clock = (time: string) => `${Number(time.slice(0, 2))}:${time.slice(3, 5)}`;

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
                  >Ahora {{ pos.label }}</span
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
                <span class="type-caption max-w-full truncate text-ink-muted">
                  <span class="@[5rem]:hidden" data-short>{{ piece.short }}</span>
                  <span class="hidden @[5rem]:inline" data-full>{{ block.label }}</span>
                </span>
                @if (block.missedCount) {
                  <span class="type-caption rounded-full bg-warning/20 px-2 font-semibold whitespace-nowrap text-ink-strong">
                    {{ block.missedCount }} sin tomar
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

    <ol class="sr-only" aria-label="Bloques de la jornada">
      @for (line of descriptions(); track $index) {
        <li>{{ line }}</li>
      }
    </ol>
  `,
})
export class DayTrack {
  readonly blocks = input.required<DayTrackBlock[]>();
  /** The current time: `HH:mm`, or minutes since midnight. */
  readonly now = input<string | number | null>(null);
  /** Only the first and last time under the track, whatever the width. */
  readonly compact = input(false);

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
      if (start > cursor) pieces.push({ grow: start - cursor, block: null, fill: '', title: '', short: '' });
      pieces.push({
        grow: end - start,
        block,
        fill: FILL[block.kind][block.status],
        title: `${block.label ?? ''}${block.label ? ', ' : ''}${clock(block.start)} a ${clock(block.end)}`,
        short: block.kind === 'break' ? '' : (block.label?.match(/\d+/)?.[0] ?? block.label ?? ''),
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
    const label = typeof now === 'number' ? `${Math.floor(now / 60)}:${String(now % 60).padStart(2, '0')}` : clock(now);
    return { percent: ((minutes - range.start) / (range.end - range.start)) * 100, label };
  });

  protected readonly edges = computed(() => {
    const blocks = this.sorted();
    if (!blocks.length) return null;
    const last = blocks.reduce((a, b) => (minutesOf(b.end) > minutesOf(a.end) ? b : a));
    return { first: clock(blocks[0].start), last: clock(last.end) };
  });

  protected readonly descriptions = computed(() => {
    const now = this.now();
    const minutes = now === null || now === undefined ? null : typeof now === 'number' ? now : minutesOf(now);
    return this.sorted().map((b) => {
      const head = `${b.label ?? (b.kind === 'break' ? 'Descanso' : 'Bloque')}, ${clock(b.start)} a ${clock(b.end)}`;
      if (b.kind === 'break') return head;
      const live = minutes !== null && minutes >= minutesOf(b.start) && minutes < minutesOf(b.end);
      const state =
        b.status === 'future'
          ? 'por empezar'
          : b.missedCount
            ? `${b.missedCount} ${b.missedCount === 1 ? 'clase sin asistencia' : 'clases sin asistencia'}`
            : 'con asistencia';
      return `${head}, ${live ? 'en curso, ' : ''}${state}`;
    });
  });
}
