import { Button, Icon, ModalFooter, TextEditor, Toast, UiChoice, UiField, UiInput, UiSelect, UiToggle } from '#/ui';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { applyEach, form, FormField, required } from '@angular/forms/signals';
import { addDays, format, setHours, setMinutes } from 'date-fns';
import { firstValueFrom } from 'rxjs';
import Store from '../core/store';
import { ASSIGNMENT_TYPE_OPTIONS, AssignmentType } from './assignment-meta';

const NO_GROUPS: { id: string; name: string }[] = [];

interface AssignmentFormData {
  title: string;
  details: string;
  type: AssignmentType;
  date: string;
  requireSubmission: boolean;
  teacherId: string;
  courseId: string;
  groupDates: { classGroupId: string; date: string }[];
}

@Component({
  selector: 'app-assignment-form',
  imports: [UiChoice, UiField, UiInput, UiSelect, UiToggle, Button, Icon, TextEditor, FormField, ModalFooter],
  template: `<form class="flex flex-col gap-6" (submit)="onSubmit($event)" novalidate>
    <!-- 1. What kind of work -->
    <fieldset class="flex flex-col gap-3">
      <legend class="mb-3 text-sm font-semibold text-ink-strong">
        Tipo de asignación <span class="text-error" aria-hidden="true">*</span>
      </legend>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        @for (option of types; track option.value) {
          <label
            class="flex cursor-pointer items-center gap-3 rounded-xl border border-line-control bg-surface-1 p-3 transition-colors hover:bg-surface-0 has-checked:border-action has-checked:bg-action-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action"
          >
            <input
              type="radio"
              name="assignment-type"
              class="sr-only"
              [value]="option.value"
              [checked]="form.type().value() === option.value"
              (change)="form.type().value.set(option.value)"
            />
            <span
              class="flex size-9 shrink-0 items-center justify-center rounded-lg text-lg"
              [class.bg-action]="form.type().value() === option.value"
              [class.text-action-content]="form.type().value() === option.value"
              [class.bg-surface-2]="form.type().value() !== option.value"
              [class.text-ink-muted]="form.type().value() !== option.value"
              aria-hidden="true"
            >
              <ui-icon [name]="option.icon" />
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="font-semibold text-ink-strong">{{ option.label }}</span>
              <span class="truncate text-xs text-ink-muted">{{ option.hint }}</span>
            </span>
          </label>
        }
      </div>
    </fieldset>

    <!-- 2. The basics -->
    <div class="grid gap-4 md:grid-cols-2">
      <ui-field label="Titulo" [field]="form.title" class="md:col-span-2">
        <input uiInput type="text" placeholder="Ej.: Lectura del capítulo 3" [formField]="form.title" />
      </ui-field>
      <ui-field label="Curso" [field]="form.courseId">
        <select uiSelect [formField]="form.courseId">
          <option disabled value="">Seleccionar curso</option>
          @for (course of courses.value(); track course.id) {
            <option [value]="course.id">{{ course.name }}</option>
          }
        </select>
      </ui-field>
      <ui-field label="Profesor" [field]="form.teacherId">
        <select uiSelect [formField]="form.teacherId">
          <option disabled value="">Seleccionar profesor</option>
          @for (teacher of teachers.value(); track teacher.id) {
            <option [value]="teacher.id">{{ teacher.name }}</option>
          }
        </select>
      </ui-field>
    </div>

    <!-- 3. Instructions -->
    <ui-field label="Instrucciones" optional hint="Explica qué deben hacer, materiales y criterios de evaluación.">
      <lib-text-editor [formField]="form.details" [bordered]="true" placeholder="Instrucciones para los estudiantes" />
    </ui-field>

    <!-- 4. Due dates -->
    <section class="flex flex-col gap-3 rounded-xl border border-line p-4" aria-labelledby="due-title">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <ui-icon name="calendar-clock" class="text-ink-muted" />
          <h3 id="due-title" class="font-semibold text-ink-strong">Fecha de entrega</h3>
        </div>
        @if (groups().length > 1) {
          <button uiButton variant="ghost" size="sm" type="button" (click)="applyFirstDateToAll()">
            <ui-icon name="copy" />
            Usar la misma fecha para todos
          </button>
        }
      </div>

      @if (groups().length) {
        <p class="text-sm text-ink-muted">Cada grupo del curso puede tener su propia fecha.</p>
        <ul class="flex flex-col divide-y divide-line">
          @for (group of form.groupDates; let i = $index; track i) {
            <li class="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <label class="flex items-center gap-2 font-medium text-ink-strong" [for]="'group-date-' + i">
                <ui-icon name="users-round" class="text-ink-muted" />
                {{ groups()[i]?.name }}
              </label>
              <input
                uiInput
                [id]="'group-date-' + i"
                type="datetime-local"
                class="sm:max-w-64"
                [formField]="group.date"
              />
            </li>
          }
        </ul>
      } @else {
        <ui-field
          label="Fecha y hora"
          [field]="form.date"
          [hint]="form.courseId().value() ? 'Este curso no tiene grupos; la fecha aplica a todos.' : 'Elige un curso para fijar una fecha por grupo.'"
        >
          <input uiInput type="datetime-local" class="sm:max-w-64" [formField]="form.date" />
        </ui-field>
      }
    </section>

    <!-- 5. Online submission -->
    <div
      class="rounded-xl border p-4 transition-colors"
      [class.border-action]="form.requireSubmission().value()"
      [class.bg-action-subtle]="form.requireSubmission().value()"
      [class.border-line]="!form.requireSubmission().value()"
    >
      <ui-choice
        label="Recibir entregas en línea"
        hint="Los estudiantes suben un archivo desde la asignación y tú revisas las entregas en un solo lugar."
        [field]="form.requireSubmission"
      >
        <input uiToggle type="checkbox" [formField]="form.requireSubmission" />
      </ui-choice>
    </div>

    <div uiModalFooter class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button uiButton variant="ghost" type="button" (click)="closeModal.emit()">Cancelar</button>
      <button uiButton variant="primary" type="submit" [loading]="saving()" [disabled]="saving()">
        <ui-icon name="send" />
        Publicar asignación
      </button>
    </div>
  </form>`,
})
export default class AssignmentForm {
  public data = input<{ courseId?: string }>();
  public closeModal = output<void>();
  private http = inject(HttpClient);
  private store = inject(Store);
  private toast = inject(Toast);

  public saving = signal(false);
  public types = ASSIGNMENT_TYPE_OPTIONS;

  public courses = httpResource<{ id: string; name: string }[]>(() => {
    const schoolId = this.store.currentSchoolId();
    if (!schoolId) return undefined;
    return `/api/v1/courses/by-school/${schoolId}`;
  });

  public courseGroups = httpResource<{ id: string; name: string }[]>(() => {
    const courseId = this.form.courseId().value();
    if (!courseId) return undefined;
    return `/api/v1/class-groups/by-course/${courseId}`;
  });

  public groups = computed(() => (this.form.courseId().value() ? (this.courseGroups.value() ?? NO_GROUPS) : NO_GROUPS));

  public teachers = httpResource<{ id: string; name: string }[]>(() => {
    const organizationId = this.store.currentOrganizationId();
    if (!organizationId) return undefined;
    return `/api/v1/teachers/by-organization/${organizationId}`;
  });

  private defaultDate = format(addDays(setMinutes(setHours(new Date(), 8), 0), 1), "yyyy-MM-dd'T'HH:mm");

  assignmentModel = signal<AssignmentFormData>({
    title: '',
    details: '',
    type: 'HOMEWORK',
    date: this.defaultDate,
    requireSubmission: false,
    teacherId: '',
    courseId: '',
    groupDates: [],
  });

  form = form(this.assignmentModel, (model) => {
    required(model.title, { message: 'El titulo es requerido' });
    required(model.type, { message: 'El tipo es requerido' });
    required(model.date, { message: 'La fecha es requerida' });
    required(model.teacherId, { message: 'El profesor es requerido' });
    required(model.courseId, { message: 'El curso es requerido' });
    applyEach(model.groupDates, (groupDate) => {
      required(groupDate.date, { message: 'La fecha es requerida' });
    });
  });

  constructor() {
    // One date per group of the chosen course; none when the course has no groups.
    effect(() => {
      const groups = this.groups();
      this.assignmentModel.update((model) => ({
        ...model,
        groupDates: groups.map((group) => ({ classGroupId: group.id, date: model.date || this.defaultDate })),
      }));
    });
    afterRenderEffect(() => {
      if (this.data()?.courseId) {
        this.form.courseId().value.set(this.data()!.courseId!);
      }
      if (this.store.currentTeacher()) {
        this.form.teacherId().value.set(this.store.currentTeacher()!.id ?? '');
      }
    });
  }

  applyFirstDateToAll() {
    this.assignmentModel.update((model) => {
      const first = model.groupDates[0]?.date;
      if (!first) return model;
      return { ...model, groupDates: model.groupDates.map((gd) => ({ ...gd, date: first })) };
    });
  }

  async onSubmit(event?: Event) {
    event?.preventDefault();
    if (this.saving()) return;
    if (this.form().invalid()) {
      this.form().markAsTouched();
      this.toast.showError('Revisa los campos marcados');
      return;
    }

    const req = this.form().value();
    const groupDates = this.groups().length
      ? req.groupDates.map((gd) => ({ classGroupId: gd.classGroupId, date: new Date(gd.date) }))
      : undefined;
    // The assignment's own date is its earliest due date.
    const date = groupDates?.length
      ? new Date(Math.min(...groupDates.map((gd) => gd.date.getTime())))
      : new Date(req.date);

    this.saving.set(true);
    try {
      await firstValueFrom(
        this.http.post('/api/v1/assignments', {
          title: req.title,
          details: req.details,
          type: req.type,
          date: date.toISOString(),
          requireSubmission: req.requireSubmission,
          teacherId: req.teacherId ?? '',
          courseId: req.courseId ?? '',
          schoolId: this.store.currentSchoolId() ?? '',
          groupDates,
        }),
      );
      this.toast.showSuccess('Asignación publicada');
      this.closeModal.emit();
    } catch {
      this.toast.showError('No se pudo crear la asignación');
    } finally {
      this.saving.set(false);
    }
  }
}
