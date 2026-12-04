import { Badge } from '#/ui/badge';
import { ParentChildSummary } from '@/shared';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Haptics } from '../core/haptics';

export const ALL_CHILDREN = 'all';
export type HomeSelection = typeof ALL_CHILDREN | string;

/**
 * FR-MOB-003.2: "Todos" plus one button per linked child, with the child's group, school and alert
 * count (BR-MOB-003.6). Scrolls sideways when the children don't fit. Cursos (FR-MOB-003.9) shows it
 * without "Todos" and without the alert counts.
 */
@Component({
  selector: 'mob-child-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Badge],
  template: `
    <div role="group" aria-label="Elegir hijo" class="switcher">
      @if (showAll()) {
        <button
          type="button"
          class="chip"
          [class.chip-on]="selected() === all"
          [attr.aria-pressed]="selected() === all"
          (click)="pick(all)"
        >
          <span class="chip-name">Todos</span>
          <span class="chip-sub">{{ children().length === 1 ? '1 hijo' : children().length + ' hijos' }}</span>
        </button>
      }
      @for (child of children(); track child.studentId) {
        <button
          type="button"
          class="chip"
          [class.chip-on]="selected() === child.studentId"
          [attr.aria-pressed]="selected() === child.studentId"
          (click)="pick(child.studentId)"
        >
          <span class="chip-name">
            {{ child.name }}
            @if (showAlerts() && child.alertCount > 0) {
              <span uiBadge tone="danger" size="sm">{{
                child.alertCount === 1 ? '1 alerta' : child.alertCount + ' alertas'
              }}</span>
            }
          </span>
          <span class="chip-sub">{{ child.classGroup?.name ?? 'Sin grupo' }} · {{ child.school.name }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    .switcher {
      display: flex;
      gap: 0.5rem;
      overflow-x: auto;
      padding: 0.25rem 1rem 0.5rem;
      scrollbar-width: none;
    }
    .chip {
      flex: none;
      min-height: 3.5rem;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 0.125rem;
      padding: 0.5rem 0.875rem;
      border-radius: var(--radius-box);
      border: 2px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: inherit;
      font: inherit;
      text-align: left;
      transition: border-color 0.15s var(--ui-ease);
    }
    .chip-on {
      border-color: var(--ui-action);
    }
    .chip-name {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .chip-sub {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
      white-space: nowrap;
    }
  `,
})
export class ChildSwitcher {
  readonly children = input.required<ParentChildSummary[]>();
  readonly selected = input.required<HomeSelection>();
  readonly choose = output<HomeSelection>();
  readonly #haptics = inject(Haptics);

  /** FR-MOB-001.21: a selection tick when the choice changes. */
  protected pick(value: HomeSelection): void {
    if (value !== this.selected()) this.#haptics.selection();
    this.choose.emit(value);
  }
  /** The "Todos" button (Inicio); Cursos is always about one child. */
  readonly showAll = input(true);
  readonly showAlerts = input(true);
  protected readonly all = ALL_CHILDREN;
}
