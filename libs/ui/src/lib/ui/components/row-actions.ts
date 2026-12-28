import { Menu, MenuContent, MenuItem, MenuTrigger } from '@angular/aria/menu';
import { CdkConnectedOverlay, ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import { afterNextRender, Component, computed, inject, Injector, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiIconName } from '../icons/icons';
import { Button } from './button';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';

/**
 * One entry in a row's actions menu. `danger` for destructive actions (shown last, in red);
 * `link` makes it navigate (a real link, so it opens in a new tab too) instead of emitting;
 * `hidden` leaves it out (permissions, row state).
 */
export interface UiRowAction {
  id: string;
  label: string;
  icon?: UiIconName;
  tone?: 'danger';
  disabled?: boolean;
  hidden?: boolean;
  link?: string | readonly unknown[];
}

/**
 * The actions for one table row, behind an ellipsis button:
 *
 *   <td class="text-right">
 *     <ui-row-actions [actions]="actions" [label]="'Acciones para ' + subject.name"
 *                     (action)="onAction($event, subject)" />
 *   </td>
 *
 * Keyboard and screen readers come from @angular/aria (menu button pattern: Enter / Space / arrows
 * open it, arrows move, Escape closes). Each row gets its own menu. `label` names the button, so
 * say which row it acts on. Emits the chosen action's id. Renders nothing when no action is visible.
 */
@Component({
  selector: 'ui-row-actions',
  imports: [Button, Icon, Menu, MenuContent, MenuItem, MenuTrigger, OverlayModule, RouterLink],
  host: { class: 'ui-row-actions' },
  template: `
    @if (ordered().length) {
      <button
        uiButton
        [variant]="triggerText() ? 'secondary' : 'ghost'"
        [size]="triggerText() ? 'md' : 'sm'"
        [iconOnly]="!triggerText()"
        type="button"
        ngMenuTrigger
        cdkOverlayOrigin
        #origin="cdkOverlayOrigin"
        #trigger="ngMenuTrigger"
        [menu]="menu()"
        [attr.aria-label]="triggerText() ? null : (label() ?? t('rowActions.label'))"
      >
        <ui-icon name="ellipsis" [class]="triggerText() ? 'text-base' : 'text-xl'" />
        @if (triggerText()) {
          {{ triggerText() }}
        }
      </button>
      <ng-template
        [cdkConnectedOverlayOpen]="trigger.expanded()"
        [cdkConnectedOverlay]="{ origin, usePopover: 'inline' }"
        [cdkConnectedOverlayPositions]="positions"
        #overlay="cdkConnectedOverlay"
        (attach)="reposition(overlay)"
        cdkAttachPopoverAsChild
      >
        <div ngMenu class="ui-menu" #menuRef="ngMenu" (itemSelected)="onSelected($event)">
          <ng-template ngMenuContent>
            @for (a of ordered(); track a.id) {
              @if (a.link) {
                <a
                  ngMenuItem
                  class="ui-menu-item"
                  [class.ui-menu-item-danger]="a.tone === 'danger'"
                  [value]="a.id"
                  [disabled]="!!a.disabled"
                  [routerLink]="a.link"
                >
                  @if (a.icon) {
                    <ui-icon [name]="a.icon" class="text-base" />
                  }
                  <span>{{ a.label }}</span>
                </a>
              } @else {
                <button
                  ngMenuItem
                  type="button"
                  class="ui-menu-item"
                  [class.ui-menu-item-danger]="a.tone === 'danger'"
                  [value]="a.id"
                  [disabled]="!!a.disabled"
                >
                  @if (a.icon) {
                    <ui-icon [name]="a.icon" class="text-base" />
                  }
                  <span>{{ a.label }}</span>
                </button>
              }
            }
          </ng-template>
        </div>
      </ng-template>
    }
  `,
})
export class UiRowActions {
  readonly actions = input.required<readonly UiRowAction[]>();
  /** Accessible name of the button: say which row it acts on ("Acciones para Matemáticas"). */
  readonly label = input<string>();
  protected readonly t = inject(UI_TEXT);
  /** Visible text for the button (page headers: "Más acciones"). Without it the button is an icon-only ghost. */
  readonly triggerText = input<string>();
  readonly action = output<string>();

  /** Visible actions, destructive ones last. */
  protected readonly ordered = computed(() => {
    const shown = this.actions().filter((a) => !a.hidden);
    return [...shown.filter((a) => a.tone !== 'danger'), ...shown.filter((a) => a.tone === 'danger')];
  });
  protected readonly menu = viewChild<Menu<string>>('menuRef');
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
  ];

  readonly #injector = inject(Injector);

  /**
   * The menu's items render lazily, after the overlay was first positioned with an empty panel: measure
   * again once they are there, so a row near the bottom of the viewport opens upward instead of off-screen.
   */
  protected reposition(overlay: CdkConnectedOverlay): void {
    afterNextRender(
      () => afterNextRender(() => overlay.overlayRef?.updatePosition(), { injector: this.#injector }),
      { injector: this.#injector },
    );
  }

  /** Links navigate on their own; the rest are emitted for the page to handle. */
  protected onSelected(id: string | undefined): void {
    const chosen = this.actions().find((a) => a.id === id);
    if (chosen && !chosen.link) this.action.emit(chosen.id);
  }
}
