import { Card, CardBody } from '#/ui';
import { Component, computed, input } from '@angular/core';
import { StudentProfile } from './student-layout';

/** The note under the health card, per viewer (PPL-002 FR .5, design notes). */
export function healthNote(viewer: StudentProfile['viewer'] | undefined, health: StudentProfile['sections']['health']): string {
  if (viewer === 'guardian') return 'Solo tú, enfermería y administración ven este expediente.';
  if (viewer === 'self') return 'Si algo cambia, avisa a tu acudiente o a enfermería.';
  // Whoever reads the full record is logged (PPL-001 FR .6).
  if (health === 'full') return 'Cada lectura del expediente queda registrada.';
  return 'El expediente completo lo ven enfermería y administración.';
}

/** The card's title: the student's own view says "Tus alertas"; a teacher's, what the classroom needs. */
export function healthTitle(viewer: StudentProfile['viewer'] | undefined, health: StudentProfile['sections']['health']): string {
  if (viewer === 'self') return 'Tus alertas de salud';
  return health === 'alerts' ? 'Salud: lo que necesitas en el aula' : 'Salud';
}

/**
 * "Salud": the full record, the classroom alerts or the student's own alerts, as the server allows
 * (PPL-001). Until PPL-002-S04 structures health, alerts are the allergies. Render it only when
 * `sections.health` isn't `none`.
 */
@Component({
  selector: 'app-student-health',
  imports: [Card, CardBody],
  template: `
    <section uiCard aria-labelledby="health-title" data-testid="student-health">
      <div uiCardBody>
        <h3 id="health-title" class="text-base/7 font-semibold">{{ title() }}</h3>
        <dl class="divide-y divide-line text-sm">
          @if (student().sections.health === 'full') {
            <div class="flex justify-between gap-4 py-2">
              <dt class="text-ink-muted">Tipo de sangre</dt>
              <dd class="text-right text-ink">{{ student().bloodType || '—' }}</dd>
            </div>
          }
          <div class="flex justify-between gap-4 py-2">
            <dt class="text-ink-muted">Alergias</dt>
            <dd class="text-right text-ink">{{ student().allergies || 'Ninguna registrada' }}</dd>
          </div>
          @if (student().sections.health === 'full') {
            <div class="flex justify-between gap-4 py-2">
              <dt class="text-ink-muted">Notas médicas</dt>
              <dd class="text-right text-ink">{{ student().medicalNotes || 'Ninguna' }}</dd>
            </div>
          }
        </dl>
        <p class="text-xs text-ink-subtle">{{ note() }}</p>
      </div>
    </section>
  `,
})
export class StudentHealth {
  readonly student = input.required<StudentProfile>();
  protected readonly title = computed(() => healthTitle(this.student().viewer, this.student().sections.health));
  protected readonly note = computed(() => healthNote(this.student().viewer, this.student().sections.health));
}
