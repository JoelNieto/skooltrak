import { Button, Icon } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export const PLAN_OPEN_FAILED = 'No se pudo abrir el plan de emergencia.';

/**
 * *Ver plan de emergencia* (PPL-002 FR .2, .11): asks the server for a short-lived link to the plan and opens
 * it in a new tab. The tab opens first, on the click, so the browser doesn't block it while the link is fetched.
 * Render it only for a viewer the profile says may open the plan (`canOpenPlan`); the server decides again.
 */
@Component({
  selector: 'app-student-plan-link',
  imports: [Button, Icon],
  template: `
    <button type="button" uiButton variant="secondary" class="min-h-11" [disabled]="opening()" (click)="open()" data-testid="open-plan">
      <ui-icon name="file-text" />
      Ver plan de emergencia
    </button>
    @if (error(); as message) {
      <p class="text-sm text-error" role="alert" data-testid="plan-error">{{ message }}</p>
    }
  `,
})
export class StudentPlanLink {
  readonly studentId = input.required<string>();

  private readonly http = inject(HttpClient);
  protected readonly opening = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async open(): Promise<void> {
    this.error.set(null);
    this.opening.set(true);
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const { url } = await firstValueFrom(this.http.get<{ url: string }>(`/api/v1/students/${this.studentId()}/health/plan-url`));
      if (!url) throw new Error('empty');
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    } catch {
      tab?.close();
      this.error.set(PLAN_OPEN_FAILED);
    } finally {
      this.opening.set(false);
    }
  }
}
