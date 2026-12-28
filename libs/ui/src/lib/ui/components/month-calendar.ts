import { NgClass, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, input, linkedSignal, model, output, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfToday,
  startOfWeek,
} from 'date-fns';
import { enUS, es } from 'date-fns/locale';
import { UiIconName } from '../icons/icons';
import { Button } from './button';
import { courseColorVar } from './course-cover';
import { Icon } from './icon';
import { Spinner } from './spinner';
import { Formats, UI_TEXT } from '../i18n/ui-i18n';

/** Something that happens on a day: an assignment due date, an event, a meeting. */
export interface CalendarEvent<Data = unknown> {
  id: string;
  date: Date;
  title: string;
  /** Short secondary line, e.g. the class group. */
  meta?: string;
  /** Leading icon in the day's agenda. */
  icon?: UiIconName;
  /** A course colour key (INDIGO, TEAL…). Without one the event takes the school's action colour. */
  color?: string | null;
  /** routerLink commands for the event's page. */
  link?: string | readonly unknown[] | null;
  /** Hides the time. */
  allDay?: boolean;
  data?: Data;
}

export interface CalendarRange {
  start: Date;
  end: Date;
}

interface EventView {
  source: CalendarEvent;
  id: string;
  title: string;
  meta?: string;
  icon?: UiIconName;
  link?: string | readonly unknown[] | null;
  allDay: boolean;
  color: string;
  time: string;
  iso: string;
  ariaLabel: string;
}

const CELL_NUMBER = 'grid size-7 place-items-center rounded-full text-sm type-num transition-colors';
const DAY_KEY = 'yyyy-MM-dd';
const CALENDAR = {
  es: { locale: es, day: "EEEE d 'de' MMMM" },
  en: { locale: enUS, day: 'EEEE, MMMM d' },
};

/**
 * Month calendar on the design tokens: a 7-column month grid with each day's events, and the
 * selected day's agenda underneath. On a phone the grid shows a dot per event and the agenda lists
 * them; once the calendar is 42rem wide each day lists its events (up to `maxPerDay`, then "+N más").
 *
 *   <ui-month-calendar
 *     label="Calendario del curso"
 *     [events]="events()"
 *     [loading]="dates.isLoading()"
 *     (rangeChange)="range.set($event)"
 *   />
 *
 * `rangeChange` fires with the visible range (whole weeks, including the neighbouring months' days)
 * on first render and on every month change, so the caller loads exactly what is on screen.
 * Bind `[(month)]` to drive or read the shown month. Events with a `link` render as links; with
 * `selectable`, the others render as buttons that emit `eventSelect`.
 */
@Component({
  selector: 'ui-month-calendar',
  imports: [Button, Icon, NgClass, NgTemplateOutlet, RouterLink, Spinner],
  template: `
    <section class="@container flex flex-col gap-4" [attr.aria-label]="label() ?? t('calendar.label')">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <h2 class="text-xl font-semibold text-ink-strong first-letter:uppercase" aria-live="polite">{{ title() }}</h2>
          @if (loading()) {
            <span uiSpinner size="sm" [label]="t('calendar.loading')" class="text-ink-muted"></span>
          }
        </div>
        <div class="flex items-center gap-1">
          <button uiButton size="sm" type="button" [disabled]="isCurrentMonth()" (click)="goToToday()">
            {{ t('calendar.today') }}
          </button>
          <button
            uiButton
            variant="ghost"
            size="sm"
            iconOnly
            type="button"
            [attr.aria-label]="t('calendar.previousMonth')"
            (click)="shift(-1)"
          >
            <ui-icon name="chevron-left" />
          </button>
          <button
            uiButton
            variant="ghost"
            size="sm"
            iconOnly
            type="button"
            [attr.aria-label]="t('calendar.nextMonth')"
            (click)="shift(1)"
          >
            <ui-icon name="chevron-right" />
          </button>
        </div>
      </header>

      <div class="overflow-hidden rounded-2xl border border-line bg-surface-1">
        <div class="grid grid-cols-7 border-b border-line" aria-hidden="true">
          @for (name of weekdays(); track $index) {
            <div class="py-2 text-center text-xs font-semibold text-ink-muted">
              {{ name }}
            </div>
          }
        </div>

        <div>
          @for (week of weeks(); track week[0].key) {
            <div class="grid grid-cols-7 border-t border-line first:border-t-0">
              @for (day of week; track day.key) {
                <div
                  class="flex min-h-16 min-w-0 flex-col gap-1 border-l border-line p-1 first:border-l-0 @2xl:min-h-28 @2xl:p-1.5"
                  [class.bg-surface-0]="!day.inMonth"
                  [attr.data-day]="day.key"
                >
                  <button
                    type="button"
                    class="flex w-full flex-col items-center gap-1 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-primary @2xl:w-auto @2xl:items-start @2xl:self-start @2xl:py-0"
                    [attr.aria-label]="day.ariaLabel"
                    [attr.aria-pressed]="day.selected"
                    [attr.aria-current]="day.isToday ? 'date' : null"
                    (click)="select(day.date)"
                  >
                    <span [class]="day.numberClass">{{ day.number }}</span>
                    @if (day.events.length) {
                      <span class="flex h-1.5 items-center gap-0.5 @2xl:hidden" aria-hidden="true">
                        @for (event of day.events.slice(0, 3); track event.id) {
                          <span class="size-1.5 rounded-full" [style.background-color]="event.color"></span>
                        }
                      </span>
                    }
                  </button>

                  @if (day.events.length) {
                    <ul class="hidden min-w-0 flex-col gap-1 @2xl:flex">
                      @for (event of day.visible; track event.id) {
                        <li class="min-w-0">
                          <ng-container
                            *ngTemplateOutlet="eventTpl; context: { $implicit: event, cls: chipClass, body: chipBody }"
                          />
                        </li>
                      }
                      @if (day.hidden) {
                        <li>
                          <button
                            type="button"
                            class="rounded-md px-1.5 text-xs font-semibold text-action hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                            (click)="select(day.date)"
                          >
                            {{ t('calendar.more', { count: day.hidden }) }}
                          </button>
                        </li>
                      }
                    </ul>
                  }
                </div>
              }
            </div>
          }
        </div>
      </div>

      @if (!loading() && !monthHasEvents()) {
        <p class="text-sm text-ink-muted">{{ emptyLabel() ?? t('calendar.emptyMonth') }}</p>
      }

      <section class="flex flex-col gap-2" [ngClass]="{ '@2xl:hidden': !picked() }" [attr.aria-label]="selectedLabel()">
        <h3 class="text-sm font-semibold text-ink-strong first-letter:uppercase">{{ selectedLabel() }}</h3>
        @if (selectedEvents().length) {
          <ul class="flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-1">
            @for (event of selectedEvents(); track event.id) {
              <li>
                <ng-container
                  *ngTemplateOutlet="eventTpl; context: { $implicit: event, cls: rowClass, body: rowBody }"
                />
              </li>
            }
          </ul>
        } @else {
          <p class="text-sm text-ink-muted">{{ t('calendar.emptyDay') }}</p>
        }
      </section>
    </section>

    <ng-template #eventTpl let-event let-cls="cls" let-body="body">
      @if (event.link) {
        <a [routerLink]="event.link" [class]="cls" [attr.title]="event.title" [attr.aria-label]="event.ariaLabel">
          <ng-container *ngTemplateOutlet="body; context: { $implicit: event }" />
        </a>
      } @else if (selectable()) {
        <button
          type="button"
          [class]="cls"
          [attr.title]="event.title"
          [attr.aria-label]="event.ariaLabel"
          (click)="eventSelect.emit(event.source)"
        >
          <ng-container *ngTemplateOutlet="body; context: { $implicit: event }" />
        </button>
      } @else {
        <div [class]="cls" [attr.title]="event.title">
          <ng-container *ngTemplateOutlet="body; context: { $implicit: event }" />
        </div>
      }
    </ng-template>

    <ng-template #chipBody let-event>
      <span class="h-3.5 w-1 shrink-0 rounded-full" [style.background-color]="event.color"></span>
      <span class="min-w-0 flex-1 truncate font-medium text-ink-strong">{{ event.title }}</span>
      @if (!event.allDay) {
        <time class="hidden shrink-0 type-num text-ink-muted @4xl:inline" [attr.datetime]="event.iso">
          {{ event.time }}
        </time>
      }
    </ng-template>

    <ng-template #rowBody let-event>
      <span class="h-9 w-1 shrink-0 rounded-full" [style.background-color]="event.color"></span>
      @if (event.icon) {
        <ui-icon [name]="event.icon" class="shrink-0 text-ink-muted" />
      }
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-medium text-ink-strong">{{ event.title }}</span>
        @if (event.meta) {
          <span class="truncate text-xs text-ink-muted">{{ event.meta }}</span>
        }
      </span>
      @if (!event.allDay) {
        <time class="shrink-0 text-xs type-num text-ink-muted" [attr.datetime]="event.iso">{{ event.time }}</time>
      }
    </ng-template>
  `,
})
export class MonthCalendar {
  /** Accessible name of the calendar region. */
  readonly label = input<string>();
  protected readonly t = inject(UI_TEXT);
  private readonly formats = inject(Formats);
  /** date-fns names and order for the language; both start the week on `weekStartsOn`. */
  private readonly locale = computed(() => CALENDAR[this.formats.language()]);
  readonly events = input<CalendarEvent[], CalendarEvent[] | null | undefined>([], {
    transform: (events) => events ?? [],
  });
  /** Any day of the shown month. */
  readonly month = model<Date>(startOfToday());
  /** 1 = Monday (default), 0 = Sunday. */
  readonly weekStartsOn = input<0 | 1>(1);
  /** Events listed in a day cell before "+N más" (42rem and wider). */
  readonly maxPerDay = input(3);
  readonly loading = input(false);
  readonly emptyLabel = input<string>();
  /** Render events without a `link` as buttons that emit `eventSelect`. */
  readonly selectable = input(false);

  readonly rangeChange = output<CalendarRange>();
  readonly eventSelect = output<CalendarEvent>();

  protected readonly chipClass =
    'flex w-full min-w-0 items-center gap-1.5 rounded-md bg-surface-2 px-1.5 py-1 text-left text-xs leading-tight transition-colors hover:bg-action-subtle focus-visible:outline-2 focus-visible:outline-primary';
  protected readonly rowClass =
    'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

  private readonly today = startOfToday();

  protected readonly title = computed(() => format(this.month(), 'MMMM yyyy', { locale: this.locale().locale }));
  protected readonly isCurrentMonth = computed(() => isSameMonth(this.month(), this.today));

  /** Whole weeks covering the month. */
  protected readonly range = computed<CalendarRange>(() => {
    const options = { weekStartsOn: this.weekStartsOn() };
    return {
      start: startOfWeek(startOfMonth(this.month()), options),
      end: endOfDay(endOfWeek(endOfMonth(this.month()), options)),
    };
  });

  /** The selected day: today in the current month, else the 1st. Resets when the month changes. */
  protected readonly selected = linkedSignal(() =>
    isSameMonth(this.month(), this.today) ? this.today : startOfMonth(this.month()),
  );
  /** On a wide calendar the agenda only shows once a day is picked; on a phone it is always there. */
  protected readonly picked = linkedSignal({ source: this.month, computation: () => false });

  protected readonly weekdays = computed(() => {
    const first = startOfWeek(this.today, { weekStartsOn: this.weekStartsOn() });
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(first, i);
      // Short sentence-case names ("lun", "mar"), at every width.
      const name = format(day, 'EEE', { locale: this.locale().locale }).replace('.', '');
      return this.formats.language() === 'es' ? name.toLowerCase() : name;
    });
  });

  private readonly eventsByDay = computed(() => {
    const map = new Map<string, EventView[]>();
    const sorted = [...this.events()].sort((a, b) => a.date.getTime() - b.date.getTime());
    for (const event of sorted) {
      const key = format(event.date, DAY_KEY);
      const list = map.get(key) ?? [];
      list.push(this.toView(event));
      map.set(key, list);
    }
    return map;
  });

  protected readonly weeks = computed(() => {
    const { start, end } = this.range();
    const max = this.maxPerDay();
    const selected = this.selected();
    const picked = this.picked();
    const days = eachDayOfInterval({ start, end }).map((date) => {
      const key = format(date, DAY_KEY);
      const events = this.eventsByDay().get(key) ?? [];
      const isToday = isSameDay(date, this.today);
      const isSelected = isSameDay(date, selected);
      const inMonth = isSameMonth(date, this.month());
      const visible = events.length > max ? events.slice(0, Math.max(max - 1, 0)) : events;
      return {
        key,
        date,
        number: format(date, 'd'),
        inMonth,
        isToday,
        selected: isSelected,
        events,
        visible,
        hidden: events.length - visible.length,
        ariaLabel: this.dayLabel(date, events.length),
        numberClass: this.numberClass(isToday, isSelected, inMonth, picked),
      };
    });
    return Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  });

  protected readonly monthHasEvents = computed(() =>
    this.events().some((event) => isSameMonth(event.date, this.month())),
  );
  protected readonly selectedEvents = computed(() => this.eventsByDay().get(format(this.selected(), DAY_KEY)) ?? []);
  protected readonly selectedLabel = computed(() =>
    format(this.selected(), this.locale().day, { locale: this.locale().locale }),
  );

  constructor() {
    effect(() => this.rangeChange.emit(this.range()));
  }

  protected shift(months: number) {
    this.month.update((month) => addMonths(startOfMonth(month), months));
  }

  protected goToToday() {
    this.month.set(this.today);
  }

  protected select(date: Date) {
    if (!isSameMonth(date, this.month())) {
      this.month.set(date);
    }
    this.selected.set(date);
    this.picked.set(true);
  }

  private toView(event: CalendarEvent): EventView {
    const time = this.formats.current().time(event.date);
    return {
      source: event,
      id: event.id,
      title: event.title,
      meta: event.meta,
      icon: event.icon,
      link: event.link,
      allDay: !!event.allDay,
      color: event.color ? courseColorVar(event.color) : 'var(--color-action)',
      time,
      iso: event.date.toISOString(),
      ariaLabel: [event.title, event.allDay ? null : time, event.meta].filter(Boolean).join(', '),
    };
  }

  private dayLabel(date: Date, count: number): string {
    const day = format(date, this.locale().day, { locale: this.locale().locale });
    if (!count) return day;
    return this.t(count === 1 ? 'calendar.dayOne' : 'calendar.dayMany', { day, count });
  }

  private numberClass(isToday: boolean, isSelected: boolean, inMonth: boolean, picked: boolean): string {
    const tone = isToday
      ? 'bg-action font-semibold text-action-content'
      : inMonth
        ? 'text-ink-strong'
        : 'text-ink-subtle';
    const ring = isSelected && !isToday ? (picked ? 'ring-2 ring-action' : '@max-2xl:ring-2 @max-2xl:ring-action') : '';
    return [CELL_NUMBER, tone, ring].filter(Boolean).join(' ');
  }
}
