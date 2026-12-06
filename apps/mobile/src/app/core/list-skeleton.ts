import { Skeleton } from '#/ui/skeleton';
import { Component, input } from '@angular/core';

/**
 * DSG-001-S06, FR-DSG-001.10: what a list shows while it loads: one inset group of row-shaped
 * placeholders (a circle and two bars). The host is the busy, labelled region.
 */
@Component({
  selector: 'mob-list-skeleton',
  imports: [Skeleton],
  host: {
    class: 'inset-list inset-skeleton',
    'aria-busy': 'true',
    '[attr.aria-label]': 'label()',
  },
  template: `
    @for (row of rows; track row) {
      <div class="inset-item sk-row">
        <div uiSkeleton class="sk-circle"></div>
        <div class="sk-bars">
          <div uiSkeleton class="sk-bar sk-long"></div>
          <div uiSkeleton class="sk-bar sk-short"></div>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .sk-row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 4rem;
      padding: 0.75rem 1rem;
    }
    .sk-circle {
      flex: none;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 9999px;
    }
    .sk-bars {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .sk-bar {
      height: 0.75rem;
    }
    .sk-long {
      width: 66%;
    }
    .sk-short {
      width: 40%;
    }
  `,
})
export class ListSkeleton {
  readonly label = input.required<string>();
  protected readonly rows = [0, 1, 2];
}
