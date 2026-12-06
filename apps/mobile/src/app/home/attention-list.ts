import { Icon } from '#/ui/icon';
import { UiIconName } from '#/ui/icons';
import { ParentAlertItem, ParentAlertKind } from '@/shared';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ChildAvatar } from '../family/child-avatar';

/**
 * One alert. On Todos it names its child (avatar by family order); the school is set only when the
 * children are in more than one school (DSG-001-S03).
 */
export interface AttentionItem {
  alert: ParentAlertItem;
  child?: { name: string; colorIndex: number; school?: string };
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
  imports: [Icon, ChildAvatar],
  template: `
    <ul class="list" role="list">
      @for (item of items(); track $index) {
        <li class="item" [class.item-danger]="item.alert.tone === 'danger'">
          <button type="button" class="row" (click)="open.emit(item.alert.action.link)">
            @if (item.child; as child) {
              <span class="lead">
                <mob-child-avatar [name]="child.name" [colorIndex]="child.colorIndex" [size]="2.25" />
                <ui-icon
                  [name]="icon(item.alert.kind)"
                  class="badge"
                  [class.ico-danger]="item.alert.tone === 'danger'"
                />
              </span>
            } @else {
              <ui-icon [name]="icon(item.alert.kind)" class="ico" [class.ico-danger]="item.alert.tone === 'danger'" />
            }
            <span class="text">
              @if (item.child) {
                <span class="sr-only" data-testid="alert-child">{{ item.child.name }}: </span>
              }
              <strong class="title">{{ item.alert.title }}</strong>
              <span class="detail type-num">{{ item.alert.detail }}</span>
              @if (item.child?.school; as school) {
                <span class="school">{{ school }}</span>
              }
            </span>
            <ui-icon name="chevron-right" class="chev" />
          </button>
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
      box-shadow: inset 3px 0 0 var(--color-warning);
    }
    .item-danger {
      box-shadow: inset 3px 0 0 var(--color-error);
      background: color-mix(in oklab, var(--color-error) 5%, transparent);
    }
    .item + .item {
      border-top: 1px solid var(--ui-line);
    }
    /* FR-DSG-001.6: the row is the action; the pressed tint comes from styles.css (MOB-001-S09). */
    .row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      width: 100%;
      min-height: 2.75rem;
      padding: 0.875rem 1rem;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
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
    .lead {
      position: relative;
      flex: none;
      display: inline-flex;
      min-width: 2.25rem;
      min-height: 2.25rem;
    }
    .badge {
      position: absolute;
      right: -0.375rem;
      bottom: -0.375rem;
      display: grid;
      place-items: center;
      width: 1rem;
      height: 1rem;
      padding: 0.125rem;
      box-sizing: border-box;
      border-radius: 50%;
      font-size: 1rem;
      background: color-mix(in oklab, var(--color-warning) var(--ui-action-subtle-amount), var(--ui-surface-1));
      color: var(--color-warning);
      box-shadow: 0 0 0 2px var(--ui-surface-1);
    }
    .badge.ico-danger {
      background: color-mix(in oklab, var(--color-error) var(--ui-action-subtle-amount), var(--ui-surface-1));
      color: var(--color-error);
    }
    .text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }
    .title {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .detail {
      font-size: 0.875rem;
      color: var(--ui-ink-muted);
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
    }
    .school {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .chev {
      flex: none;
      font-size: 1.25rem;
      color: var(--ui-ink-muted);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class AttentionList {
  readonly items = input.required<AttentionItem[]>();
  /** The route the alert points to (the whole row emits it). */
  readonly open = output<string>();

  protected icon(kind: ParentAlertKind): UiIconName {
    return ALERT_ICONS[kind];
  }
}
