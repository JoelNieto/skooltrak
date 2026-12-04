import { Component, computed, inject, input, output } from '@angular/core';
import { Haptics } from '../core/haptics';

/** One day of the strip. */
export interface StripDay {
  /** What `choose` emits: an ISO day or a weekday. */
  key: string;
  /** "Lun". */
  short: string;
  /** The day of the month; null when it isn't known. */
  date: number | null;
  /** What a screen reader says: "Martes (hoy)", "Miércoles 2 de diciembre, 1 tarea". */
  label: string;
  today: boolean;
  /** A pip per item due that day, true when it is overdue (Tareas). */
  pips?: boolean[];
}

/**
 * FR-MOB-003.20: the week as one row of columns, all on screen, shared by Tareas and Horario.
 * Read-only (Tareas: today is filled), or a group of day buttons (Horario: the chosen day is
 * filled, today's number is in the action color).
 */
@Component({
  selector: 'mob-day-strip',
  template: `
    @if (pickable()) {
      <div role="group" class="strip" [attr.aria-label]="label()" [style.--cols]="days().length">
        @for (d of days(); track d.key) {
          <button
            type="button"
            class="day"
            [class.today]="d.today"
            [class.selected]="d.key === selected()"
            [attr.aria-pressed]="d.key === selected()"
            [attr.aria-label]="d.label"
            (click)="pick(d.key)"
          >
            <small aria-hidden="true">{{ d.short }}</small>
            @if (d.date !== null) {
              <b aria-hidden="true">{{ d.date }}</b>
            }
          </button>
        }
      </div>
    } @else {
      <ul class="strip" role="list" [attr.aria-label]="label()" [style.--cols]="days().length">
        @for (d of days(); track d.key) {
          <li class="day" [class.today]="d.today" [class.selected]="d.today" [attr.aria-label]="d.label">
            <small aria-hidden="true">{{ d.short }}</small>
            @if (d.date !== null) {
              <b aria-hidden="true">{{ d.date }}</b>
            }
            @if (hasPips()) {
              <span class="pips" aria-hidden="true">
                @for (p of d.pips ?? []; track $index) {
                  <i [class.late]="p"></i>
                }
              </span>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .strip {
      list-style: none;
      margin: 0;
      padding: 0 0.75rem;
      display: grid;
      grid-template-columns: repeat(var(--cols, 7), minmax(0, 1fr));
      gap: 0.25rem;
    }
    .day {
      min-height: 4rem;
      border: 0;
      border-radius: 0.875rem;
      background: transparent;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.125rem;
      color: var(--ui-ink-muted);
      font: inherit;
      transition:
        background-color 0.15s var(--ui-ease),
        color 0.15s var(--ui-ease);
    }
    .day small {
      font-size: 0.6875rem;
      font-weight: 600;
    }
    .day b {
      font-family: var(--font-display);
      font-size: 1.125rem;
      color: var(--ui-ink-strong);
      transition: color 0.15s var(--ui-ease);
    }
    .day.today b {
      color: var(--ui-action);
    }
    .day.selected {
      background: var(--ui-ink-strong);
      color: var(--ui-surface-1);
    }
    .day.selected b {
      color: var(--ui-surface-1);
    }
    .pips {
      display: flex;
      gap: 0.1875rem;
      height: 0.375rem;
    }
    .pips i {
      width: 0.375rem;
      height: 0.375rem;
      border-radius: 9999px;
      background: var(--color-primary);
    }
    .pips i.late {
      background: var(--color-error);
    }
    .day.selected .pips i:not(.late) {
      background: var(--ui-surface-1);
    }
  `,
})
export class DayStrip {
  readonly days = input.required<StripDay[]>();
  /** "Días de la semana", "Elegir día". */
  readonly label = input.required<string>();
  /** Days are buttons that emit `choose`. */
  readonly pickable = input(false);
  readonly selected = input<string | null>(null);
  readonly choose = output<string>();
  readonly #haptics = inject(Haptics);

  /** FR-MOB-001.21: a selection tick when the chosen day changes. */
  protected pick(key: string): void {
    if (key !== this.selected()) this.#haptics.selection();
    this.choose.emit(key);
  }

  protected readonly hasPips = computed(() => this.days().some((d) => d.pips !== undefined));
}
