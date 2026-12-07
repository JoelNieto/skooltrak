import { Avatar, Badge, BadgeTone, Card, CardBody, Icon } from '#/ui';
import { DatePipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { hiddenSectionsMessage } from '../core/hidden-sections';
import StudentActivity from './student-activity';
import { StudentHealth } from './student-health';
import { StudentLinkCode } from './student-link-code';
import { StudentProfile, StudentSummary } from './student-layout';
import { hiddenSectionCount } from './student-sections';

const BAND_TONES = { EXCELLENT: 'success', PASSING: 'warning', BELOW: 'danger' } as const satisfies Record<string, BadgeTone>;

/** The sentence under "Datos personales" (design notes); the second part only when a value is shown partly. */
export function personalDataNote(student: Pick<StudentProfile, 'sections'>): string {
  const hidden = hiddenSectionsMessage(hiddenSectionCount(student.sections));
  if (!hidden) return '';
  const partial = student.sections.documentId === 'masked' || student.sections.birthDate === 'dayMonth';
  return partial ? `${hidden} Los datos con candado se ven parcialmente.` : hidden;
}

/**
 * "Resumen" tab (PPL-002 FR .5): personal data, courses, guardians, emergency contact and health, and for
 * admins the link code and the profile activity. Everything is drawn from what the server sent for this
 * caller's row; fields of later slices (supports, structured health, household) have no slot yet.
 */
@Component({
  selector: 'app-student-resumen',
  imports: [Avatar, Badge, Card, CardBody, DatePipe, Icon, RouterLink, StudentActivity, StudentHealth, StudentLinkCode],
  template: `
    <div class="flex flex-wrap items-start gap-6">
      <div class="flex min-w-0 flex-[999_1_32rem] flex-col gap-6">
        <section uiCard aria-labelledby="personal-title" data-testid="personal-data">
          <div uiCardBody>
            <div class="flex items-center justify-between gap-2">
              <h3 id="personal-title" class="text-base/7 font-semibold">Datos personales</h3>
              @if (editLink(); as link) {
                <a class="link link-primary inline-flex min-h-11 items-center text-sm" [routerLink]="link">Editar</a>
              }
            </div>
            <dl class="divide-y divide-line text-sm">
              <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                <dt class="text-ink-muted">Nombre completo</dt>
                <dd class="text-ink sm:col-span-2">{{ student().fullName }}</dd>
              </div>
              <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                <dt class="text-ink-muted">Nombre preferido</dt>
                <dd class="text-ink sm:col-span-2" data-testid="preferred-name">{{ student().preferredName || '—' }}</dd>
              </div>
              <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                <dt class="text-ink-muted">Fecha de ingreso</dt>
                <dd class="text-ink sm:col-span-2" data-testid="enrolled-at">
                  {{ student().enrolledAt ? (student().enrolledAt | date: 'dd/MM/yyyy' : 'UTC') : '—' }}
                </dd>
              </div>
              <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                <dt class="text-ink-muted">Código</dt>
                <dd class="font-mono text-ink sm:col-span-2" data-testid="student-code-row">{{ student().studentCode || '—' }}</dd>
              </div>
              @if (student().sections.documentId !== 'none') {
                <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                  <dt class="text-ink-muted">Documento de identidad</dt>
                  <dd class="text-ink sm:col-span-2">
                    @if (student().sections.documentId === 'masked') {
                      <ui-icon name="lock" class="mr-1 text-sm text-ink-subtle" label="Oculto parcialmente" />
                    }
                    {{ student().documentId }}
                  </dd>
                </div>
              }
              @if (student().sections.birthDate !== 'none') {
                <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                  <dt class="text-ink-muted">Fecha de nacimiento</dt>
                  <dd class="text-ink sm:col-span-2">
                    @if (student().sections.birthDate === 'dayMonth' && student().birthDayMonth; as dayMonth) {
                      <ui-icon name="lock" class="mr-1 text-sm text-ink-subtle" label="Solo día y mes" />
                      {{ dayMonth.day }}/{{ dayMonth.month }}
                    } @else {
                      {{ student().birthDate | date: 'dd/MM/yyyy' }}
                    }
                  </dd>
                </div>
              }
              @if (student().sections.contact === 'full') {
                <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                  <dt class="text-ink-muted">Correo electrónico</dt>
                  <dd class="break-words text-ink sm:col-span-2">{{ student().email || '—' }}</dd>
                </div>
                <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                  <dt class="text-ink-muted">Teléfono</dt>
                  <dd class="text-ink sm:col-span-2">{{ student().phone || '—' }}</dd>
                </div>
                <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                  <dt class="text-ink-muted">Dirección</dt>
                  <dd class="text-ink sm:col-span-2">{{ student().address || '—' }}</dd>
                </div>
              }
            </dl>
            @if (note(); as text) {
              <p class="text-xs text-ink-subtle" data-testid="hidden-sections">{{ text }}</p>
            }
          </div>
        </section>

        <section uiCard aria-labelledby="courses-title" data-testid="student-courses">
          <div uiCardBody>
            <h3 id="courses-title" class="text-base/7 font-semibold">{{ coursesTitle() }}</h3>
            <ul class="divide-y divide-line">
              @for (course of student().courses ?? []; track course.id) {
                <li class="flex items-center gap-3 py-3">
                  <ui-avatar [name]="course.subject?.name ?? ''" [size]="40" />
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium text-ink-strong">{{ course.subject?.name }}</p>
                    <p class="truncate text-xs text-ink-muted">{{ teacherName(course) }}</p>
                  </div>
                  @if (student().sections.grades !== 'none') {
                    @if (averageOf(course.id); as average) {
                      <span uiBadge [tone]="average.tone">{{ average.value }}</span>
                    } @else {
                      <span class="text-sm text-ink-subtle">—</span>
                    }
                  }
                </li>
              } @empty {
                <li class="py-3 text-sm text-ink-subtle">Sin cursos matriculados.</li>
              }
            </ul>
            @if (student().sections.grades === 'own') {
              <p class="text-xs text-ink-subtle">Las notas de otros cursos no se muestran a docentes.</p>
            }
          </div>
        </section>
      </div>

      <div class="flex min-w-0 flex-[1_1_20rem] flex-col gap-6">
        <section uiCard aria-labelledby="family-title" data-testid="student-family">
          <div uiCardBody>
            <h3 id="family-title" class="text-base/7 font-semibold">Familia y acudientes</h3>
            <ul class="divide-y divide-line">
              @for (parent of student().parents ?? []; track parent.id) {
                <li class="flex flex-col gap-1 py-3">
                  <div class="flex items-center gap-3">
                    <ui-avatar [name]="parent.name" [size]="40" />
                    <div class="min-w-0 flex-1">
                      <p class="truncate text-sm font-medium text-ink-strong">{{ parent.name }}</p>
                      <p class="truncate text-xs text-ink-muted">{{ parent.relationship || 'Acudiente' }}</p>
                    </div>
                    @if (parent.hasAccount) {
                      <span uiBadge size="sm" tone="success">Con cuenta</span>
                    } @else {
                      <span uiBadge size="sm" tone="neutral" title="Aún no ha ingresado a Skooltrak">Sin cuenta</span>
                    }
                  </div>
                  @if (parent.phone || parent.email) {
                    <div class="flex flex-wrap gap-x-3 pl-[3.25rem] text-sm text-ink-muted">
                      @if (parent.phone) {
                        <a class="link link-hover" [href]="'tel:' + parent.phone">{{ parent.phone }}</a>
                      }
                      @if (parent.email) {
                        <a class="link link-hover break-all" [href]="'mailto:' + parent.email">{{ parent.email }}</a>
                      }
                    </div>
                  } @else if (canMessage() && parent.hasAccount) {
                    <a class="link link-primary inline-flex min-h-11 items-center pl-[3.25rem] text-sm" routerLink="/communication/direct">
                      Enviar mensaje en Skooltrak
                    </a>
                  }
                </li>
              } @empty {
                <li class="py-3 text-sm text-ink-subtle">
                  Ningún padre o acudiente vinculado todavía.
                  @if (student().sections.enrollmentCode) {
                    Comparte el código de vinculación o el QR para que se vinculen.
                  }
                </li>
              }
            </ul>
          </div>
        </section>

        @if (student().sections.emergencyContacts === 'full') {
          <section uiCard aria-labelledby="emergency-title" data-testid="student-emergency">
            <div uiCardBody>
              <h3 id="emergency-title" class="text-base/7 font-semibold">Contactos de emergencia</h3>
              @if (student().emergencyContacts?.length) {
                <ol class="flex flex-col divide-y divide-line" data-testid="emergency-list">
                  @for (contact of student().emergencyContacts; track contact.priority) {
                    <li class="flex items-center gap-3 py-2">
                      <span class="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-ink-muted" aria-hidden="true">{{ contact.priority }}</span>
                      <div class="min-w-0">
                        <p class="truncate text-sm font-medium text-ink-strong">
                          {{ contact.name }}@if (contact.relationship) {<span class="font-normal text-ink-muted"> · {{ contact.relationship }}</span>}
                        </p>
                        <a class="link link-hover text-sm text-ink-muted" [href]="'tel:' + contact.phone">{{ contact.phone }}</a>
                      </div>
                    </li>
                  }
                </ol>
              } @else {
                <p class="text-sm text-ink-subtle">Sin contactos de emergencia</p>
                @if (editLink(); as link) {
                  <a class="link link-primary inline-flex min-h-11 items-center text-sm" [routerLink]="link" fragment="section-emergency" data-testid="add-emergency">Agregar</a>
                }
              }
            </div>
          </section>
        }

        @if (student().sections.health !== 'none') {
          <app-student-health [student]="student()" />
        }

        @if (student().sections.enrollmentCode) {
          <app-student-link-code
            [studentId]="student().id"
            [code]="student().enrollmentCode"
            [generatedAt]="student().enrollmentCodeGeneratedAt"
            (regenerated)="regenerated.emit()"
          />
        }

        @if (student().accommodations || (student().sections.supports === 'edit' && editLink())) {
          <section uiCard aria-labelledby="supports-title" data-testid="student-supports">
            <div uiCardBody>
              <div class="flex items-center justify-between gap-2">
                <h3 id="supports-title" class="text-base/7 font-semibold">Apoyos de aprendizaje</h3>
                @if (student().sections.supports === 'edit' && student().accommodations && editLink(); as link) {
                  <a class="link link-primary inline-flex min-h-11 items-center text-sm" [routerLink]="link" fragment="section-supports">Editar</a>
                }
              </div>
              @if (student().accommodations) {
                <p class="whitespace-pre-line text-sm text-ink" data-testid="supports-text">{{ student().accommodations }}</p>
              } @else {
                <p class="text-sm text-ink-subtle">Sin apoyos registrados</p>
                @if (editLink(); as link) {
                  <a class="link link-primary inline-flex min-h-11 items-center text-sm" [routerLink]="link" fragment="section-supports" data-testid="add-supports">Editar</a>
                }
              }
            </div>
          </section>
        }

        @if (student().sections.activity) {
          <app-student-activity [studentId]="student().id" [limit]="3" (seeAll)="seeActivity.emit()" />
        }
      </div>
    </div>
  `,
})
export class StudentResumen {
  readonly student = input.required<StudentProfile>();
  /** The averages of the current period per course; absent while it loads or when the row reads none. */
  readonly summary = input<StudentSummary | null | undefined>(null);
  /** The code was regenerated: reload the profile. */
  readonly regenerated = output<void>();
  /** "Ver toda la actividad": open the Actividad tab. */
  readonly seeActivity = output<void>();

  protected readonly note = computed(() => personalDataNote(this.student()));
  protected readonly editLink = computed(() => {
    const edit = this.student().actions.find((a) => a.id === 'edit');
    return edit ? [edit.link] : null;
  });
  /** The server only offers a message to a viewer who can send one (direct messages exist for them). */
  protected readonly canMessage = computed(
    () => this.student().sections.guardianContact === 'names' && this.student().actions.some((a) => a.id === 'message-guardians'),
  );
  protected readonly coursesTitle = computed(() => {
    const student = this.student();
    if (student.sections.grades !== 'own') return 'Cursos';
    return `Tu curso con ${student.name.split(' ')[0]}`;
  });

  protected teacherName(course: { teacher?: { firstName?: string; fatherName?: string } | null }): string {
    const teacher = course.teacher;
    return teacher ? [teacher.firstName, teacher.fatherName].filter(Boolean).join(' ') : 'Sin profesor';
  }

  protected averageOf(courseId: string): { value: string; tone: BadgeTone } | null {
    const course = this.summary()?.courses.find((c) => c.id === courseId);
    if (!course || course.average === null) return null;
    return { value: course.average.toFixed(1), tone: course.band ? BAND_TONES[course.band] : 'neutral' };
  }
}
