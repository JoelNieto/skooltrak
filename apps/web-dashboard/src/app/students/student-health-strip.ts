import { Icon } from '#/ui';
import { Component, computed, input } from '@angular/core';
import { alertStripText, canOpenPlan } from './student-health-alerts';
import { StudentProfile } from './student-layout';
import { StudentPlanLink } from './student-plan-link';

/**
 * The health-alert strip under the profile header (PPL-002 FR .2): the classroom alerts in one line, with
 * *Ver plan de emergencia* for who may open it. Absent when the student has no alerts.
 */
@Component({
  selector: 'app-student-health-strip',
  imports: [Icon, StudentPlanLink],
  template: `
    @if (text(); as alerts) {
      <section
        class="flex flex-wrap items-center justify-between gap-3 rounded-box border border-error/40 bg-error/10 px-4 py-3"
        aria-label="Alertas de salud"
        data-testid="health-strip"
      >
        <p class="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink-strong">
          <ui-icon name="triangle-alert" class="shrink-0 text-lg text-error" />
          <span data-testid="health-strip-text">{{ alerts }}</span>
        </p>
        @if (planOpen()) {
          <app-student-plan-link [studentId]="student().id" />
        }
      </section>
    }
  `,
})
export class StudentHealthStrip {
  readonly student = input.required<StudentProfile>();
  protected readonly text = computed(() => alertStripText(this.student().health?.alerts));
  protected readonly planOpen = computed(() => canOpenPlan(this.student().health, this.student().viewer));
}
