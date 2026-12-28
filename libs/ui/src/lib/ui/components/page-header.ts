import { ChangeDetectionStrategy, Component, computed, input, output, inject } from '@angular/core';
import { BreadcrumbItem, Breadcrumbs } from './breadcrumbs';
import { Button } from './button';
import { UiIconName } from '../icons/icons';
import { Icon } from './icon';
import { UiRowAction, UiRowActions } from './row-actions';
import { UI_TEXT } from '../i18n/ui-i18n';

/**
 * Top of a page: optional breadcrumb trail, title, subtitle, one primary action and an optional
 * "Más acciones" menu (`secondaryActions`, `(menuAction)`). A last breadcrumb that repeats the title is dropped.
 *
 *   <lib-page-header
 *     title="Cursos"
 *     subtitle="Administra los cursos del periodo actual"
 *     [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Cursos' }]"
 *     actionLabel="Nuevo curso"
 *     actionIcon="plus"
 *     (action)="create()"
 *   />
 */
@Component({
  selector: 'lib-page-header',
  imports: [Breadcrumbs, Button, Icon, UiRowActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (trail().length) {
      <ui-breadcrumbs [items]="trail()" class="mb-2" />
    }
    <div
      class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4"
      data-testid="page-header"
    >
      <div class="flex min-w-0 flex-col gap-1">
        <h1 class="type-heading-lg text-ink-strong">{{ title() }}</h1>
        @if (subtitle()) {
          <p class="type-body text-ink-muted">
            {{ subtitle() }}
          </p>
        }
      </div>
      @if (actionLabel() || hasSecondary()) {
        <div class="flex flex-wrap items-center gap-2">
          @if (hasSecondary()) {
            <ui-row-actions
              [actions]="secondaryActions()"
              [triggerText]="t('rowActions.more')"
              (action)="menuAction.emit($event)"
            />
          }
          @if (actionLabel()) {
            <button uiButton variant="primary" type="button" (click)="action.emit()">
              @if (actionIcon(); as iconName) {
                <ui-icon [name]="iconName" />
              }
              {{ actionLabel() }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class PageHeader {
  title = input.required<string>();
  subtitle = input<string | undefined>('');
  /** Trail shown above the title; the last item is the current page. */
  breadcrumbs = input<readonly BreadcrumbItem[]>();
  actionLabel = input<string | undefined>();
  actionIcon = input<UiIconName | undefined>();
  action = output<void>();
  /** Everything but the one primary action, in a "Más acciones" menu (danger items last). */
  secondaryActions = input<readonly UiRowAction[]>([]);
  /** The id of the chosen menu action (links navigate on their own). */
  menuAction = output<string>();

  protected readonly t = inject(UI_TEXT);

  protected readonly hasSecondary = computed(() => this.secondaryActions().some((a) => !a.hidden));
  /** The trail without a last item that just repeats the title. */
  protected readonly trail = computed(() => {
    const items = this.breadcrumbs() ?? [];
    const last = items[items.length - 1];
    return last && last.label.trim() === this.title().trim() ? items.slice(0, -1) : items;
  });
}
