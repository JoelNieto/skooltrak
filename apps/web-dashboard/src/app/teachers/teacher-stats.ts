import { StatCard } from '#/ui';
import { Component, computed, input } from '@angular/core';
import { TeacherSummary, teacherStatCards } from './teacher-layout';

/**
 * The four load cards under the office-hours strip (PPL-003-S05 FR .3). `summary` is `undefined` while it
 * loads, so the cards keep their place and read "—".
 */
@Component({
  selector: 'app-teacher-stats',
  imports: [StatCard],
  template: `
    <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12.5rem),1fr))]" data-testid="teacher-stats">
      @for (card of cards(); track card.key) {
        <lib-stat-card [label]="card.label" [value]="card.value" [helper]="card.note" [attr.data-testid]="'stat-' + card.key" />
      }
    </div>
  `,
})
export class TeacherStats {
  readonly summary = input<TeacherSummary | null | undefined>(null);
  protected readonly cards = computed(() => teacherStatCards(this.summary()));
}
