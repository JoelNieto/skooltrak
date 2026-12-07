import { Badge, Card, CardBody, Icon } from '#/ui';
import { Component, computed, input } from '@angular/core';
import { ChangeRequestAction } from './change-request-action';
import { alertPhrase, canOpenPlan, severityTone } from './student-health-alerts';
import { KIND_LABELS, SEVERITY_LABELS } from './student-health-editor';
import { StudentProfile } from './student-layout';
import { StudentPlanLink } from './student-plan-link';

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
 * "Salud": the full record (blood type, allergies and conditions with their severity, medications and the
 * emergency plan), the classroom alerts or the student's own alerts, as the server allows (PPL-001, PPL-002
 * FR .11, BR .7). Render it only when `sections.health` isn't `none`.
 */
@Component({
  selector: 'app-student-health',
  imports: [Badge, Card, CardBody, ChangeRequestAction, Icon, StudentPlanLink],
  template: `
    <section uiCard aria-labelledby="health-title" data-testid="student-health">
      <div uiCardBody>
        <h3 id="health-title" class="text-base/7 font-semibold">{{ title() }}</h3>
        @if (full()) {
          <dl class="divide-y divide-line text-sm">
            <div class="flex justify-between gap-4 py-2">
              <dt class="text-ink-muted">Tipo de sangre</dt>
              <dd class="text-right text-ink" data-testid="health-blood">{{ student().health?.bloodType || '—' }}</dd>
            </div>
            <div class="flex flex-col gap-2 py-2">
              <dt class="text-ink-muted">Alergias y condiciones</dt>
              <dd>
                @if (items().length) {
                  <ul class="flex flex-col gap-2" data-testid="health-items">
                    @for (item of items(); track item.id ?? $index) {
                      <li class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-ink">{{ item.name }} <span class="text-ink-muted">· {{ kindLabel(item.kind) }}</span></span>
                        <span class="flex flex-wrap items-center gap-1">
                          <span uiBadge size="sm" [tone]="tone(item.severity)">{{ severityLabel(item.severity) }}</span>
                          @if (item.showInClassroom) {
                            <span uiBadge size="sm" tone="info">En el aula</span>
                          }
                        </span>
                      </li>
                    }
                  </ul>
                } @else {
                  <span class="text-ink" data-testid="health-none">Ninguna registrada</span>
                }
              </dd>
            </div>
            <div class="flex justify-between gap-4 py-2">
              <dt class="text-ink-muted">Medicamentos</dt>
              <dd class="text-right text-ink" data-testid="health-medications">{{ student().health?.medications || 'Ninguno' }}</dd>
            </div>
            <div class="flex items-center justify-between gap-4 py-2">
              <dt class="text-ink-muted">Plan de emergencia</dt>
              <dd class="text-right text-ink">
                @if (student().health?.emergencyPlan; as plan) {
                  <span class="text-xs text-ink-muted">{{ plan.name }}</span>
                } @else {
                  Sin plan
                }
              </dd>
            </div>
          </dl>
        } @else {
          <div class="flex flex-col gap-2 text-sm">
            @if (alerts().length) {
              <ul class="flex flex-col gap-1" data-testid="health-alerts">
                @for (alert of alerts(); track $index) {
                  <li class="flex items-center gap-2 text-ink">
                    <ui-icon name="triangle-alert" class="text-error" />
                    {{ phrase(alert) }}
                  </li>
                }
              </ul>
            } @else {
              <p class="text-ink-muted" data-testid="health-none">Sin alertas de salud para el aula</p>
            }
          </div>
        }
        @if (planOpen()) {
          <div><app-student-plan-link [studentId]="student().id" /></div>
        }
        <p class="text-xs text-ink-subtle">{{ note() }}</p>
        @if (full()) {
          <app-change-request [student]="student()" section="HEALTH" />
        }
      </div>
    </section>
  `,
})
export class StudentHealth {
  readonly student = input.required<StudentProfile>();
  protected readonly full = computed(() => this.student().sections.health === 'full');
  protected readonly items = computed(() => this.student().health?.items ?? []);
  protected readonly alerts = computed(() => this.student().health?.alerts ?? []);
  protected readonly planOpen = computed(() => canOpenPlan(this.student().health, this.student().viewer));
  protected readonly title = computed(() => healthTitle(this.student().viewer, this.student().sections.health));
  protected readonly note = computed(() => healthNote(this.student().viewer, this.student().sections.health));
  protected readonly phrase = alertPhrase;
  protected readonly tone = severityTone;
  protected readonly kindLabel = (kind: keyof typeof KIND_LABELS) => KIND_LABELS[kind];
  protected readonly severityLabel = (severity: keyof typeof SEVERITY_LABELS) => SEVERITY_LABELS[severity];
}
