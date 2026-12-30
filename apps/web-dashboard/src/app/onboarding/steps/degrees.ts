import { Button, Icon, Toast, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import Store from '../../core/store';
import { CreatedEntity } from '../setup-wizard';
import { apiErrorMessage } from '../../core/api-error-message';

@Component({
  selector: 'app-degrees-step',
  imports: [UiField, UiInput, UiSelect, Button, FormField, Icon],
  template: `
    <div class="w-full max-w-md text-center space-y-8 animate-fade-in">
      <!-- Icon -->
      <div class="flex justify-center">
        <div class="w-20 h-20 rounded-full bg-accent/10 flex items-center justify-center">
          <ui-icon name="school" class="text-5xl text-accent" />
        </div>
      </div>

      <!-- Title & Subtitle -->
      <div class="space-y-2">
        <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Crea tu Primer Nivel Académico</h1>
        <p class="text-ink-muted">
          Los niveles representan programas académicos como "Primaria", "Secundaria" o "Bachillerato".
        </p>
      </div>

      <!-- Created Degrees List -->
      @if (createdEntities().length > 0) {
        <div class="bg-success/10 rounded-xl p-4 text-left">
          <h3 class="font-medium text-success mb-2">Niveles creados:</h3>
          <ul class="space-y-1">
            @for (entity of createdEntities(); track entity.id) {
              <li class="flex items-center gap-2 text-sm">
                <ui-icon name="circle-check" class="text-success text-lg" />
                {{ entity.name }}
              </li>
            }
          </ul>
        </div>
      }

      <!-- Form Fields -->
      <form (submit)="onSubmit($event)" class="space-y-4 text-left">
        <ui-field label="Nombre del Nivel" [field]="form.name">
          <input uiInput type="text" id="name" [formField]="form.name" placeholder="Ej: Educación Primaria" />
        </ui-field>

        <ui-field label="Nombre Corto / Siglas" [field]="form.shortName">
          <input uiInput type="text" id="shortName" [formField]="form.shortName" placeholder="Ej: PRIM" />
        </ui-field>

        <ui-field
          label="Métrica de Calificaciones"
          [field]="form.gradeMetricId"
          hint="La usan todos los planes de estudio del nivel."
          optional
        >
          <select uiSelect id="gradeMetricId" [formField]="form.gradeMetricId">
            <option value="">Sin métrica por ahora</option>
            @for (metric of gradeMetrics.value(); track metric.id) {
              <option [value]="metric.id">{{ metric.name }}</option>
            }
          </select>
        </ui-field>

        <div class="flex gap-3 pt-4">
          <button
            uiButton
            [loading]="saving() && addAnother()"
            type="submit"
            class="flex-1"
            [disabled]="saving()"
            (click)="addAnother.set(true)"
          >
            @if (!(saving() && addAnother())) {
              <ui-icon name="plus" class="text-xl" />
            }
            Agregar otro
          </button>
          <button
            uiButton
            [loading]="saving() && !addAnother()"
            variant="primary"
            type="submit"
            class="flex-1"
            [disabled]="saving()"
            (click)="addAnother.set(false)"
          >
            @if (saving() && !addAnother()) {
              Guardando...
            } @else {
              Guardar y Continuar
              <ui-icon name="arrow-right" class="text-xl" />
            }
          </button>
        </div>
      </form>

      <!-- Skip Option -->
      @if (createdEntities().length === 0) {
        <div class="text-center">
          <button uiButton variant="ghost" size="sm" type="button" (click)="onSkip()">Omitir por ahora</button>
          <p class="text-xs text-ink-subtle mt-1">
            Podrás crear niveles más adelante desde el panel de administración.
          </p>
        </div>
      }
    </div>
  `,
  styles: `
    .animate-fade-in {
      animation: fadeIn 0.3s ease-out;
    }

    @keyframes fadeIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `,
})
export default class DegreesStep {
  #http = inject(HttpClient);
  private toasts = inject(Toast);
  private store = inject(Store);

  public createdEntities = input<CreatedEntity[]>([]);
  public entityCreated = output<CreatedEntity>();
  public completed = output<void>();
  public skipped = output<void>();

  public saving = signal(false);
  public addAnother = signal(false);

  // Fetch schools to get the first one if not in store
  public schools = httpResource<Array<{ id: string; name: string }>>(() => '/api/v1/schools', { defaultValue: [] });

  // Get the school ID from store or first school from API
  public schoolId = computed(() => {
    const storeSchoolId = this.store.currentSchoolId();
    if (storeSchoolId) return storeSchoolId;
    return this.schools.value()?.[0]?.id;
  });

  public gradeMetrics = httpResource<Array<{ id: string; name: string }>>(() => '/api/v1/grade-metrics', {
    defaultValue: [],
  });

  private formModel = signal({ name: '', shortName: '', gradeMetricId: '' });

  public form = form(this.formModel, (schemaPath) => {
    required(schemaPath.name, { message: 'El nombre es requerido' });
    required(schemaPath.shortName, { message: 'El nombre corto es requerido' });
  });
  public onSubmit(event: Event) {
    event.preventDefault();
    if (this.form().invalid()) {
      this.toasts.showError('Por favor, completa todos los campos');
      return;
    }

    const schoolId = this.schoolId();
    if (!schoolId) {
      this.toasts.showError('No se encontró la escuela');
      return;
    }

    this.saving.set(true);

    const { name, shortName, gradeMetricId } = this.formModel();

    this.#http
      .post<{ id: string; name: string }>('/api/v1/degrees', {
        name,
        shortName,
        schoolId,
        gradeMetricId: gradeMetricId || null,
      })
      .subscribe({
        next: (degree) => {
          this.saving.set(false);
          if (degree) {
            this.entityCreated.emit({ id: degree.id, name: degree.name, type: 'degree' });
            this.toasts.showSuccess(`Nivel "${degree.name}" creado`);
          }
          this.form().reset({ name: '', shortName: '', gradeMetricId: '' });

          if (!this.addAnother()) {
            this.completed.emit();
          }
        },
        error: (err) => {
          this.saving.set(false);
          this.toasts.showError(apiErrorMessage(err, 'Error al crear el nivel'));
        },
      });
  }

  public onSkip() {
    this.skipped.emit();
  }
}
