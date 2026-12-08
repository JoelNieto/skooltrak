import { Component } from '@angular/core';

/**
 * An avatar with a smaller one on its bottom-right corner, ringed in the surface colour so it reads
 * as a separate picture (COM-006 FR .2, §7: a 20 px student avatar on a 40 px person avatar).
 *
 *   <ui-avatar-stack>
 *     <ui-avatar name="Marta Herrera" [size]="40" />
 *     <ui-avatar corner name="Sofía Herrera" [size]="20" />
 *   </ui-avatar-stack>
 *
 * Project the main avatar, then the corner one marked with a `corner` attribute (omit it for none).
 * Decorative like `ui-avatar`; the row carries the names.
 */
@Component({
  selector: 'ui-avatar-stack',
  template: `
    <ng-content />
    <span class="ui-avatar-stack__corner"><ng-content select="[corner]" /></span>
  `,
  styles: `
    :host {
      position: relative;
      flex: none;
      display: inline-flex;
    }
    .ui-avatar-stack__corner {
      position: absolute;
      right: -4px;
      bottom: -4px;
      display: inline-flex;
      border-radius: 50%;
      box-shadow: 0 0 0 2px var(--ui-surface-1);
    }
    .ui-avatar-stack__corner:empty {
      display: none;
    }
  `,
})
export class AvatarStack {}
