import { Icon } from '#/ui/icon';
import { UiIconName } from '#/ui/icons';
import { ParentAlertItem, ParentAlertKind } from '@/shared';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** One alert, labelled with its child and school when the list mixes children (FR-MOB-003.1). */
export interface AttentionItem {
  alert: ParentAlertItem;
  child?: { name: string; school: string };
}

const ALERT_ICONS: Record<ParentAlertKind, UiIconName> = {
  ABSENCE: 'calendar-x',
  OVERDUE_WORK: 'clipboard-x',
  BELOW_PASS: 'trending-down',
  CHARGE_OVERDUE: 'banknote',
  CHARGE_DUE_SOON: 'banknote',
  LATE: 'clock',
};

/**
 * An alert as the app opens it: overdue work opens Tareas on the child (FR-MOB-003.16) instead of
 * the web's progress page. Others keep their link.
 */
export function inAppAlert(alert: ParentAlertItem, studentId: string): ParentAlertItem {
  return alert.kind === 'OVERDUE_WORK'
    ? { ...alert, action: { label: 'Ver tareas', link: `/tareas?child=${encodeURIComponent(studentId)}` } }
    : alert;
}

/** "Requiere tu atención" (FR-HOM-001.19): danger first, then warning. */
@Component({
  selector: 'mob-attention-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <ul class="list" role="list">
      @for (item of items(); track $index) {
        <li class="item" [class.item-danger]="item.alert.tone === 'danger'">
          <ui-icon [name]="icon(item.alert.kind)" class="ico" [class.ico-danger]="item.alert.tone === 'danger'" />
          <div class="text">
            @if (item.child) {
              <span class="who" data-testid="alert-child">{{ item.child.name }} · {{ item.child.school }}</span>
            }
            <strong class="title">{{ item.alert.title }}</strong>
            <span class="detail type-num">{{ item.alert.detail }}</span>
            <button type="button" class="action tap" (click)="open.emit(item.alert.action.link)">
              {{ item.alert.action.label }}
            </button>
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    .list {
      list-style: none;
      margin: 0 -1rem;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    /* FR-MOB-003.22: each alert marked by its tone, danger with a tinted row too. */
    .item {
      display: flex;
      gap: 0.75rem;
      padding: 0.875rem 1rem;
      box-shadow: inset 3px 0 0 var(--color-warning);
    }
    .item-danger {
      box-shadow: inset 3px 0 0 var(--color-error);
      background: color-mix(in oklab, var(--color-error) 5%, transparent);
    }
    .item + .item {
      border-top: 1px solid var(--ui-line);
    }
    .ico {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: var(--radius-field);
      background: color-mix(in oklab, var(--color-warning) var(--ui-action-subtle-amount), var(--ui-surface-1));
      color: var(--color-warning);
    }
    .ico-danger {
      background: color-mix(in oklab, var(--color-error) var(--ui-action-subtle-amount), var(--ui-surface-1));
      color: var(--color-error);
    }
    .text {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .who {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .detail {
      font-size: 0.875rem;
      color: var(--ui-ink-muted);
    }
    .action {
      align-self: flex-start;
      margin-top: 0.25rem;
      padding: 0.25rem 0;
      border: 0;
      background: none;
      color: var(--ui-action);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 500;
    }
  `,
})
export class AttentionList {
  readonly items = input.required<AttentionItem[]>();
  /** The web route the alert points to; the screens arrive in the app with later slices. */
  readonly open = output<string>();

  protected icon(kind: ParentAlertKind): UiIconName {
    return ALERT_ICONS[kind];
  }
}
