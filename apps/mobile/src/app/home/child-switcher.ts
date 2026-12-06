import { Icon } from '#/ui/icon';
import { ParentChildSummary } from '@/shared';
import { Component, computed, inject, input, output } from '@angular/core';
import { Haptics } from '../core/haptics';
import { ChildAvatar } from '../family/child-avatar';

export const ALL_CHILDREN = 'all';
export type HomeSelection = typeof ALL_CHILDREN | string;

/**
 * FR-DSG-001.7: "Todos" plus one avatar per linked child, the chosen one ringed, a dot on whoever has
 * alerts (BR-MOB-003.6), and the chosen child's group (and school, when the family spans several)
 * on one muted line under the row. Scrolls sideways in whole items when they don't fit. Cursos
 * (FR-MOB-003.9) shows it without "Todos" and without the dots. The avatar colour is the child's place in
 * `children()`, the same order Inicio's alerts use.
 */
@Component({
  selector: 'mob-child-switcher',
  imports: [ChildAvatar, Icon],
  template: `
    <div role="group" aria-label="Elegir hijo" class="switcher">
      @if (showAll()) {
        <button
          type="button"
          class="item"
          [class.item-on]="selected() === all"
          [attr.aria-pressed]="selected() === all"
          [attr.aria-label]="allLabel()"
          (click)="pick(all)"
        >
          <span class="av" [class.av-on]="selected() === all">
            <span class="all"><ui-icon name="users" class="text-xl" /></span>
          </span>
          <span class="name">Todos</span>
        </button>
      }
      @for (child of children(); track child.studentId; let i = $index) {
        <button
          type="button"
          class="item"
          [class.item-on]="selected() === child.studentId"
          [attr.aria-pressed]="selected() === child.studentId"
          [attr.aria-label]="label(child)"
          (click)="pick(child.studentId)"
        >
          <span class="av" [class.av-on]="selected() === child.studentId">
            <mob-child-avatar [name]="child.name" [colorIndex]="i" [size]="3" />
            @if (showAlerts() && child.alertCount > 0) {
              <span class="dot" data-testid="child-alert-dot"></span>
            }
          </span>
          <span class="name">{{ firstName(child.name) }}</span>
        </button>
      }
    </div>
    @if (detail(); as text) {
      <p class="detail" data-testid="child-detail">{{ text }}</p>
    }
  `,
  styles: `
    .switcher {
      display: flex;
      gap: 1rem;
      overflow-x: auto;
      scroll-snap-type: x proximity;
      scroll-padding-inline: 1rem;
      padding: 0.5rem 1rem;
      scrollbar-width: none;
    }
    .switcher::-webkit-scrollbar {
      display: none;
    }
    .item {
      flex: none;
      scroll-snap-align: start;
      min-width: 3rem;
      min-height: 2.75rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.375rem;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
    }
    .av {
      position: relative;
      display: inline-flex;
      border-radius: 50%;
      box-shadow:
        0 0 0 2px transparent,
        0 0 0 4px transparent;
      transition: box-shadow 0.15s var(--ui-ease);
    }
    .av-on {
      box-shadow:
        0 0 0 2px var(--ui-surface-0),
        0 0 0 4px var(--ui-action);
    }
    @media (prefers-reduced-motion: reduce) {
      .av {
        transition: none;
      }
    }
    .all {
      display: grid;
      place-items: center;
      width: 3rem;
      height: 3rem;
      border-radius: 50%;
      background: var(--ui-surface-2);
      color: var(--ui-ink-muted);
    }
    .dot {
      position: absolute;
      top: -0.0625rem;
      right: -0.0625rem;
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 50%;
      background: var(--color-error);
      box-shadow: 0 0 0 2px var(--ui-surface-0);
    }
    .name {
      max-width: 4.5rem;
      font-size: 0.8125rem;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .item-on .name {
      font-weight: 700;
    }
    .detail {
      margin: 0;
      padding: 0 1rem 0.5rem;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
  `,
})
export class ChildSwitcher {
  readonly children = input.required<ParentChildSummary[]>();
  readonly selected = input.required<HomeSelection>();
  readonly choose = output<HomeSelection>();
  readonly #haptics = inject(Haptics);
  /** The "Todos" button (Inicio); Cursos is always about one child. */
  readonly showAll = input(true);
  /** The alert dot (Inicio); Cursos, Tareas and Horario hide it. */
  readonly showAlerts = input(true);
  protected readonly all = ALL_CHILDREN;

  protected readonly allLabel = computed(() =>
    this.children().length === 1 ? 'Todos, 1 hijo' : `Todos, ${this.children().length} hijos`,
  );

  /** The chosen child's group, plus the school only when the children are in more than one. */
  protected readonly detail = computed(() => {
    const child = this.children().find((c) => c.studentId === this.selected());
    if (!child) return '';
    const group = child.classGroup?.name ?? 'Sin grupo';
    const several = new Set(this.children().map((c) => c.school.id)).size > 1;
    return several ? `${group} · ${child.school.name}` : group;
  });

  protected firstName(name: string): string {
    return name.trim().split(/\s+/)[0] ?? name;
  }

  protected label(child: ParentChildSummary): string {
    if (!this.showAlerts() || child.alertCount <= 0) return child.name;
    return `${child.name}, ${child.alertCount === 1 ? '1 alerta' : child.alertCount + ' alertas'}`;
  }

  /** FR-MOB-001.21: a selection tick when the choice changes. */
  protected pick(value: HomeSelection): void {
    if (value !== this.selected()) this.#haptics.selection();
    this.choose.emit(value);
  }
}
