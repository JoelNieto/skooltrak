import { StatCard, Formats } from '#/ui';
import { Component, computed, input, inject } from '@angular/core';
import { statCards, StudentSummary } from './student-layout';

/**
 * The four stat cards under the header (PPL-002 FR .3). `summary` is `undefined` while it loads, so the
 * cards keep their place and read "—". A teacher's cards say they cover their own course(s).
 */
@Component({
  selector: 'app-student-stats',
  imports: [StatCard],
  template: `
    <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12.5rem),1fr))]" data-testid="student-stats">
      @for (card of cards(); track card.key) {
        <lib-stat-card [label]="card.label" [value]="card.value" [helper]="card.note" [attr.data-testid]="'stat-' + card.key" />
      }
    </div>
  `,
})
export class StudentStats {
  protected readonly formats = inject(Formats);
  readonly summary = input<StudentSummary | null | undefined>(null);
  protected readonly cards = computed(() => statCards(this.summary(), this.formats.current()));
}
