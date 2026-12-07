import { Avatar, CHILD_COLORS, childColor, childInitials } from '@/ui';
import { Component, computed, input } from '@angular/core';

// The colour rule lives in libs/ui now; re-exported so the app keeps one import.
export { CHILD_COLORS, childColor, childInitials };

/**
 * A child's initials on a colour tied to their order in the family. Decorative: the row or button
 * around it carries the child's name. A thin wrapper over `ui-avatar` that sizes it in rem.
 */
@Component({
  selector: 'mob-child-avatar',
  imports: [Avatar],
  host: {
    'aria-hidden': 'true',
    'data-testid': 'child-avatar',
    '[style.--avatar-size]': 'size()',
    '[style.--ui-avatar-size]': '"calc(" + size() + " * 1rem)"',
  },
  template: `<ui-avatar [name]="name()" [color]="color()" />`,
  styles: `
    :host {
      flex: none;
      display: inline-flex;
      width: calc(var(--avatar-size) * 1rem);
      height: calc(var(--avatar-size) * 1rem);
    }
  `,
})
export class ChildAvatar {
  readonly name = input.required<string>();
  readonly colorIndex = input.required<number>();
  /** In rem; 1.75 is 28 pt. */
  readonly size = input(1.75);

  protected readonly color = computed(() => childColor(this.colorIndex()));
}
