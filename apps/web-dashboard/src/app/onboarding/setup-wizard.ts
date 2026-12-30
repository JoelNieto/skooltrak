import { BrandLogo, Button, Icon, Toast } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import Auth from '../auth/auth';

// Step components
import CoursesStep from './steps/courses';
import DegreesStep from './steps/degrees';
import GroupsStep from './steps/groups';
import SchoolBasicsStep from './steps/school-basics';
import StudyPlansStep from './steps/study-plans';
import { apiErrorMessage } from '../core/api-error-message';

export type CreatedEntity = {
  id: string;
  name: string;
  type: 'degree' | 'studyPlan' | 'course' | 'group';
};

@Component({
  selector: 'app-setup-wizard',
  imports: [Button, BrandLogo, SchoolBasicsStep, DegreesStep, StudyPlansStep, CoursesStep, GroupsStep, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <!-- Fixed Header -->
      <header class="p-4 md:p-6 flex items-center justify-between">
        <ui-brand-logo class="h-8 md:h-10" />
        <div class="flex items-center gap-3">
          <span class="text-sm text-ink-muted hidden sm:inline"> Paso {{ currentStep() }} de {{ totalSteps }} </span>
          <div class="flex gap-2">
            @for (step of steps; track step; let i = $index) {
              <div
                class="w-2.5 h-2.5 rounded-full transition-colors duration-300"
                [class.bg-primary]="i < currentStep()"
                [class.bg-primary]="i + 1 === currentStep()"
                [class.bg-surface-2]="i + 1 > currentStep()"
              ></div>
            }
          </div>
        </div>
      </header>

      <!-- Step Content -->
      <main class="flex-1 flex flex-col items-center justify-center p-6 overflow-y-auto">
        @switch (currentStep()) {
          @case (1) {
            <app-school-basics-step (completed)="onStepCompleted()" />
          }
          @case (2) {
            <app-degrees-step
              [createdEntities]="createdDegrees()"
              (entityCreated)="onEntityCreated($event)"
              (completed)="onStepCompleted()"
              (skipped)="onStepSkipped()"
            />
          }
          @case (3) {
            <app-study-plans-step
              [createdDegrees]="createdDegrees()"
              [createdEntities]="createdStudyPlans()"
              (entityCreated)="onEntityCreated($event)"
              (completed)="onStepCompleted()"
              (skipped)="onStepSkipped()"
            />
          }
          @case (4) {
            <app-courses-step
              [createdStudyPlans]="createdStudyPlans()"
              [createdEntities]="createdCourses()"
              (entityCreated)="onEntityCreated($event)"
              (completed)="onStepCompleted()"
              (skipped)="onStepSkipped()"
            />
          }
          @case (5) {
            <app-groups-step
              [createdStudyPlans]="createdStudyPlans()"
              [createdEntities]="createdGroups()"
              (entityCreated)="onEntityCreated($event)"
              (completed)="onStepCompleted()"
              (skipped)="onStepSkipped()"
            />
          }
        }
      </main>

      <!-- Fixed Footer -->
      <footer
        class="p-4 md:p-6 flex justify-between items-center border-t border-line bg-surface-1/80 backdrop-blur-sm"
      >
        <div>
          @if (currentStep() > 1) {
            <button uiButton variant="ghost" type="button" (click)="previousStep()">
              <ui-icon name="arrow-left" class="text-xl" />
              Anterior
            </button>
          }
        </div>

        <div class="flex items-center gap-3">
          @if (currentStep() > 1 && currentStep() < totalSteps) {
            <button uiButton variant="ghost" type="button" (click)="skipStep()">Omitir por ahora</button>
          }

          @if (currentStep() === totalSteps) {
            <button
              uiButton
              [loading]="completing()"
              variant="primary"
              type="button"
              (click)="completeOnboarding()"
              [disabled]="completing()"
            >
              @if (completing()) {
                Finalizando...
              } @else {
                Finalizar configuración
                <ui-icon name="check" class="text-xl" />
              }
            </button>
          }
        </div>
      </footer>
    </div>
  `,
})
export default class SetupWizard {
  private router = inject(Router);
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  private auth = inject(Auth);

  public currentStep = signal(1);
  public completing = signal(false);
  public readonly totalSteps = 5;
  public readonly steps = Array.from({ length: this.totalSteps }, (_, i) => i + 1);

  // Track created entities for each step
  private createdEntities = signal<CreatedEntity[]>([]);

  public createdDegrees = computed(() => this.createdEntities().filter((e) => e.type === 'degree'));

  public createdStudyPlans = computed(() => this.createdEntities().filter((e) => e.type === 'studyPlan'));

  public createdCourses = computed(() => this.createdEntities().filter((e) => e.type === 'course'));

  public createdGroups = computed(() => this.createdEntities().filter((e) => e.type === 'group'));

  public onEntityCreated(entity: CreatedEntity) {
    this.createdEntities.update((entities) => [...entities, entity]);
  }

  public onStepCompleted() {
    this.advance();
  }

  public onStepSkipped() {
    this.advance();
  }

  private advance() {
    if (this.currentStep() < this.totalSteps) {
      this.currentStep.update((step) => step + 1);
    } else {
      this.completeOnboarding();
    }
  }

  public previousStep() {
    this.currentStep.update((step) => Math.max(step - 1, 1));
  }

  public skipStep() {
    this.onStepSkipped();
  }

  public completeOnboarding() {
    // The last step and the footer both finish the setup; a second press must not send it again.
    if (this.completing()) return;
    this.completing.set(true);

    this.http.post('/api/v1/auth/complete-onboarding', {}).subscribe({
      next: async () => {
        await this.auth.reloadUser();
        this.toasts.showSuccess('Configuración completada exitosamente');
        await this.router.navigate(['/home']);
        this.completing.set(false);
      },
      error: (err) => {
        this.completing.set(false);
        this.toasts.showError(apiErrorMessage(err, 'Error al completar la configuración'));
      },
    });
  }
}
