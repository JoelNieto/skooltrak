import {
  Badge,
  BadgeTone,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  Icon,
  Loader,
  Toast,
  UiSelect,
  UiTab,
  UiTabContent,
  UiTable,
  UiTabList,
  UiTabPanel,
  UiTabs,
  UiRowActions,
} from '#/ui';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { $Enums } from '@generated/prisma';
import * as QRCode from 'qrcode';
import Auth from '../auth/auth';
import Store from '../core/store';
import { isValidId } from '../core/validators';
import StudentAttendanceReport from './student-attendance-report';
import { hiddenSectionsMessage } from '../core/hidden-sections';
import StudentActivity from './student-activity';
import { PersonPhoto } from '../core/person-photo';
import { consentBadge } from './photo-consent';
import { StudentPhotoProposal } from './photo-proposal';
import { hiddenSectionCount, StudentSections } from './student-sections';

/** REST `GET /api/v1/students/:id` payload (includes nested relations used by this page). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StudentView = any;

/** Fallback while the profile loads: nothing is shown that the server did not allow. */
const NO_SECTIONS: StudentSections = {
  photo: 'view',
  photoConsent: 'none',
  photoProposal: 'none',
  documentId: 'none',
  birthDate: 'none',
  contact: 'none',
  guardianContact: 'names',
  emergencyContacts: 'none',
  health: 'none',
  grades: 'none',
  enrollmentCode: false,
  activity: false,
};

type StudentParent = {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  /** Whether the parent has signed in to Skooltrak. */
  hasAccount: boolean;
};

const ENROLLMENT_STATUS_LABELS: Record<$Enums.EnrollmentStatus, string> = {
  ACTIVE: 'Activo',
  CANDIDATE: 'Candidato',
  RETIRED: 'Retirado',
};

const ENROLLMENT_STATUS_TONES: Record<$Enums.EnrollmentStatus, BadgeTone> = {
  ACTIVE: 'success',
  CANDIDATE: 'warning',
  RETIRED: 'neutral',
};

@Component({
  selector: 'app-student',
  imports: [
    UiRowActions,
    Breadcrumbs,
    UiTable,
    Badge,
    Card,
    CardBody,
    UiSelect,
    Button,
    RouterLink,
    Loader,
    DatePipe,
    FormsModule,
    UiTabList,
    UiTab,
    UiTabs,
    UiTabPanel,
    UiTabContent,
    DecimalPipe,
    StudentAttendanceReport,
    StudentActivity,
    Icon,
    PersonPhoto,
    StudentPhotoProposal,
  ],
  template: `
    @if (studentResource.isLoading()) {
      <lib-loader />
    } @else {
      @if (studentResource.hasValue() && studentResource.value()?.id) {
        @let student = studentResource.value()!;
        @let sections = sectionsOf(student);
        @let metric = $safeNavigationMigration(student.classGroup?.studyPlan?.gradeMetric);
        <ui-breadcrumbs
          [items]="[{ label: 'Inicio', link: '/' }, { label: 'Alumnos', link: '/students' }, { label: student.name }]"
        />
        <div uiCard class="w-full mt-4">
          <div uiCardBody>
            <div class="flex items-center justify-between">
              <div class="flex gap-3 items-center">
                <app-person-photo [url]="photoUrl()" [name]="student.name" [initials]="student.initials" [color]="student.color" />
                <div class="flex flex-col">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold">{{ student.name }}</span>
                    <span uiBadge size="sm" [tone]="enrollmentTone(student.enrollmentStatus ?? 'ACTIVE')">
                      {{ getStatusLabel(student.enrollmentStatus ?? 'ACTIVE') }}
                    </span>
                    @if (photoBadge(); as badge) {
                      <span uiBadge size="sm" [tone]="badge.tone" data-testid="photo-consent-badge">{{ badge.label }}</span>
                    }
                    @if (student.photoProposalPending) {
                      <a uiBadge size="sm" tone="warning" routerLink="/photo-proposals" data-testid="photo-proposal-pending">
                        Propuesta de foto pendiente
                      </a>
                    }
                    @if (sections.contact === 'full') {
                      @if (student.user?.emailVerified) {
                        <span uiBadge tone="success" size="sm" class="gap-1">
                          <ui-icon name="circle-check" class="text-xs" />
                          Verificado
                        </span>
                      } @else {
                        <span uiBadge tone="warning" size="sm" class="gap-1">
                          <ui-icon name="clock" class="text-xs" />
                          Pendiente
                        </span>
                      }
                    }
                  </div>
                  @if (student.classGroup) {
                    <span class="text-sm text-ink-muted">{{ student.classGroup.name }}</span>
                  } @else {
                    <span class="text-sm text-ink-subtle">Sin grupo asignado</span>
                  }
                </div>
              </div>
              <div class="flex flex-col items-end gap-3">
                <div class="flex items-center gap-2" data-testid="student-header">
                  <ui-row-actions
                    [actions]="[
                      {
                        id: 'grade-report',
                        label: 'Boletín',
                        icon: 'file-text',
                        link: ['/students', student.id, 'grade-report'],
                      },
                    ]"
                    triggerText="Más acciones"
                  />
                  @if (auth.hasPermission('MANAGE_STUDENTS')) {
                    <a uiButton variant="primary" [routerLink]="['/students', student.id, 'edit']">
                      <ui-icon name="pencil" class="text-lg" />
                      Editar
                    </a>
                  }
                </div>
              </div>
            </div>
          </div>
          @if (sections.photoProposal === 'propose') {
            <div class="px-6 pb-4">
              <app-photo-proposal [studentId]="student.id" [name]="student.name" [initials]="student.initials" />
            </div>
          }
          @if (hiddenMessage(); as message) {
            <p class="px-6 pb-4 text-xs text-ink-subtle" data-testid="hidden-sections">{{ message }}</p>
          }
        </div>

        <div uiTabs>
          <div class="flex justify-between items-center mt-4">
            <div uiTabList selectedTab="info" aria-label="Secciones del estudiante">
              <button uiTab value="info">Información Personal</button>
              @if (sections.health !== 'none') {
                <button uiTab value="medical">Información Médica</button>
              }
              <button uiTab value="courses">Cursos</button>
              <button uiTab value="attendance">Asistencia</button>
              @if (sections.activity) {
                <button uiTab value="activity">Actividad</button>
              }
            </div>
            <div class="w-64">
              <select uiSelect [ngModel]="periodId()" (ngModelChange)="periodId.set($event)">
                <option disabled selected value="">Selecciona un periodo...</option>
                @for (period of periodsResource.value(); track period.id) {
                  <option [value]="period.id">{{ period.name }}</option>
                }
              </select>
            </div>
          </div>
          <div class="p-1">
            <div uiTabPanel value="info">
              <ng-template uiTabContent>
                <div class="bg-surface-1 border-line p-4 rounded-lg">
                  <div class="px-4 sm:px-0">
                    <h3 class="text-base/7 font-semibold">Información Personal</h3>
                    <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">Detalles personales y de contacto</p>
                  </div>
                  <div class="mt-6 border-t border-line">
                    <dl class="divide-y divide-line">
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Nombre completo</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ student.fullName }}
                        </dd>
                      </div>
                      @if (sections.documentId !== 'none') {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Documento de identidad</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            @if (sections.documentId === 'masked') {
                              <ui-icon name="lock" class="mr-1 text-sm text-ink-subtle" label="Oculto parcialmente" />
                            }
                            {{ student.documentId }}
                          </dd>
                        </div>
                      }
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Grupo</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          @if (student.classGroup) {
                            <a
                              uiBadge
                              tone="action"
                              [routerLink]="['/groups', student.classGroup.id]"
                              class="cursor-pointer"
                            >
                              <span class="text-sm">{{ student.classGroup.name }}</span>
                            </a>
                          } @else {
                            <span class="text-ink-subtle">-</span>
                          }
                        </dd>
                      </div>
                      @if (sections.birthDate !== 'none') {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Fecha de nacimiento</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            @if (sections.birthDate === 'dayMonth' && student.birthDayMonth; as dayMonth) {
                              <ui-icon name="lock" class="mr-1 text-sm text-ink-subtle" label="Solo día y mes" />
                              {{ dayMonth.day }}/{{ dayMonth.month }}
                            } @else {
                              {{ student.birthDate | date: 'dd/MM/yyyy' }}
                            }
                          </dd>
                        </div>
                      }
                      @if (sections.contact === 'full') {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Correo electrónico</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">{{ student.email }}</dd>
                        </div>
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Teléfono</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            {{ student.phone || '-' }}
                          </dd>
                        </div>
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Dirección</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            {{ student.address || '-' }}
                          </dd>
                        </div>
                      }
                      @if (sections.enrollmentCode) {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Código de matrícula</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            <div class="flex items-center gap-2">
                              @if (student.enrollmentCode) {
                                <span uiBadge tone="action" class="font-mono text-sm">{{
                                  student.enrollmentCode
                                }}</span>
                                <button
                                  uiButton
                                  variant="ghost"
                                  size="sm"
                                  iconOnly
                                  type="button"
                                  title="Copiar código"
                                  (click)="copyCode()"
                                >
                                  <ui-icon name="copy" class="text-lg" />
                                </button>
                              } @else {
                                <span class="text-sm text-ink-subtle">Sin código</span>
                              }
                              @if (sections.enrollmentCode) {
                                <button
                                  uiButton
                                  [loading]="regenerating()"
                                  variant="ghost"
                                  size="sm"
                                  iconOnly
                                  type="button"
                                  title="Regenerar código"
                                  [disabled]="regenerating()"
                                  (click)="regenerate()"
                                >
                                  @if (!regenerating()) {
                                    <ui-icon name="refresh-cw" class="text-lg" />
                                  }
                                </button>
                              }
                              @if (student.enrollmentCode && student.enrollmentCodeGeneratedAt) {
                                <span class="text-xs text-ink-subtle">
                                  Generado {{ student.enrollmentCodeGeneratedAt | date: 'dd/MM/yyyy HH:mm' }}
                                </span>
                              }
                            </div>
                          </dd>
                        </div>
                      }
                      @if (sections.enrollmentCode) {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Conexión de padres (QR)</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            @if (connectQr(); as qr) {
                              <div class="flex flex-col gap-2">
                                <!-- eslint-disable @nx/workspace-design-tokens -- QR codes need a white quiet zone to scan in dark mode -->
                                <img
                                  [src]="qr"
                                  alt="Código QR de conexión"
                                  class="h-40 w-40 rounded-lg border border-line bg-white p-2"
                                />
                                <!-- eslint-enable @nx/workspace-design-tokens -->
                                <div class="flex items-center gap-2">
                                  <button uiButton size="sm" type="button" (click)="copyConnectUrl()">
                                    <ui-icon name="link" class="text-lg" />
                                    Copiar enlace
                                  </button>
                                  <button
                                    uiButton
                                    [loading]="connectQrLoading()"
                                    variant="ghost"
                                    size="sm"
                                    type="button"
                                    [disabled]="connectQrLoading()"
                                    (click)="generateConnectQr()"
                                  >
                                    @if (!connectQrLoading()) {
                                      <ui-icon name="refresh-cw" class="text-lg" />
                                    }
                                    Regenerar
                                  </button>
                                </div>
                                <span class="text-xs text-ink-subtle">
                                  El código es de un solo uso y expira en 30 días. Regenerarlo invalida el anterior.
                                </span>
                              </div>
                            } @else {
                              <button
                                uiButton
                                [loading]="connectQrLoading()"
                                variant="primary"
                                size="sm"
                                type="button"
                                [disabled]="connectQrLoading()"
                                (click)="generateConnectQr()"
                              >
                                @if (!connectQrLoading()) {
                                  <ui-icon name="qr-code" class="text-lg" />
                                }
                                Generar QR de conexión
                              </button>
                            }
                          </dd>
                        </div>
                      }
                    </dl>
                  </div>

                  <!-- Emergency Contact Section -->
                  @if (sections.emergencyContacts === 'full') {
                    <div class="mt-8 px-4 sm:px-0">
                      <h3 class="text-base/7 font-semibold">Contacto de Emergencia</h3>
                    </div>
                    <div class="mt-4 border-t border-line">
                      <dl class="divide-y divide-line">
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Nombre</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            {{ student.emergencyContactName || '-' }}
                          </dd>
                        </div>
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Teléfono</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            {{ student.emergencyContactPhone || '-' }}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  }

                  <!-- Parents Section -->
                  <div class="mt-8 px-4 sm:px-0">
                    <h3 class="text-base/7 font-semibold">Padres y acudientes</h3>
                  </div>
                  <div class="mt-4 border-t border-line">
                    <dl class="divide-y divide-line">
                      @for (parent of studentParents(student); track parent.id) {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">
                            {{ parent.relationship || 'Acudiente' }}
                          </dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            <div class="flex items-center gap-2">
                              <span>{{ parent.name }}</span>
                              @if (parent.hasAccount) {
                                <span uiBadge tone="success" size="sm">Activo</span>
                              } @else {
                                <span uiBadge tone="neutral" size="sm" title="Aún no ha ingresado a Skooltrak">
                                  Sin cuenta
                                </span>
                              }
                            </div>
                            <div class="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                              @if (parent.phone) {
                                <a class="link link-hover" [href]="'tel:' + parent.phone">{{ parent.phone }}</a>
                              }
                              @if (parent.email) {
                                <a class="link link-hover" [href]="'mailto:' + parent.email">{{ parent.email }}</a>
                              }
                            </div>
                          </dd>
                        </div>
                      } @empty {
                        <p class="px-4 py-6 text-sm text-ink-subtle sm:px-0">
                          Ningún padre o acudiente vinculado todavía.
                          @if (sections.enrollmentCode) {
                            Comparte el código de matrícula o el QR de conexión para que se vinculen.
                          }
                        </p>
                      }
                    </dl>
                  </div>
                </div>
              </ng-template>
            </div>

            <div uiTabPanel value="medical">
              <ng-template uiTabContent>
                <div class="bg-surface-1 border-line p-4 rounded-lg">
                  <div class="px-4 sm:px-0">
                    <h3 class="text-base/7 font-semibold">Información Médica</h3>
                    <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">Datos médicos relevantes del estudiante</p>
                  </div>
                  <div class="mt-6 border-t border-line">
                    <dl class="divide-y divide-line">
                      @if (sections.health === 'full') {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Tipo de sangre</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            {{ student.bloodType || '-' }}
                          </dd>
                        </div>
                      }
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Alergias</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ student.allergies || 'Ninguna registrada' }}
                        </dd>
                      </div>
                      @if (sections.health === 'full') {
                        <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                          <dt class="text-sm/6 font-medium text-ink-strong">Notas médicas</dt>
                          <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                            {{ student.medicalNotes || 'Ninguna' }}
                          </dd>
                        </div>
                      }
                    </dl>
                  </div>
                </div>
              </ng-template>
            </div>
            <div uiTabPanel value="attendance">
              <ng-template uiTabContent>
                <app-student-attendance-report [studentId]="id()" />
              </ng-template>
            </div>

            @if (sections.activity) {
              <div uiTabPanel value="activity">
                <ng-template uiTabContent>
                  <app-student-activity [studentId]="id()" />
                </ng-template>
              </div>
            }

            <div uiTabPanel value="courses">
              <ng-template uiTabContent>
                <div class="flex flex-col gap-4">
                  @for (course of student.courses; track course.id) {
                    <div uiCard>
                      <div class="flex flex-col p-4 border-b border-line">
                        <h2 class="font-semibold">{{ course.subject?.name }}</h2>
                        <p class="text-sm text-ink-muted">{{ course.teacher?.name ?? 'Sin profesor' }}</p>
                      </div>
                      @if (sections.grades !== 'none') {
                        <div class="overflow-x-auto">
                          <table uiTable density="compact" zebra>
                            <thead>
                              <tr>
                                <th class="w-1/5">Nombre</th>
                                <th class="w-1/5">Tipo</th>
                                <th class="w-1/5">Fecha</th>
                                <th class="w-1/5">Comentarios</th>
                                <th class="w-1/5">Calificación</th>
                              </tr>
                            </thead>
                            <tbody>
                              @for (grade of student.studentGrades; track grade.id) {
                                @if (grade.grade?.course?.id === course.id) {
                                  <tr>
                                    <td>{{ grade.grade?.title }}</td>
                                    <td>{{ grade.grade?.bucket?.name }}</td>
                                    <td>{{ $safeNavigationMigration(grade.grade?.date) | date: 'dd/MM/yyyy' }}</td>
                                    <td>{{ grade.comments }}</td>
                                    <td>
                                      @if (grade.excused) {
                                        <span uiBadge size="sm">Exenta</span>
                                      } @else {
                                        <span uiBadge size="sm" [tone]="gradeTone(grade, metric)">
                                          {{ grade.score | number: '1.1-1' }}
                                        </span>
                                      }
                                    </td>
                                  </tr>
                                }
                              }
                            </tbody>
                          </table>
                        </div>
                      }
                    </div>
                  }
                </div>
              </ng-template>
            </div>
          </div>
        </div>
      } @else {
        <div>No se encontró el alumno</div>
      }
    }
  `,
})
export default class Student {
  public id = input.required<string>();
  private http = inject(HttpClient);
  private store = inject(Store);
  public auth = inject(Auth);
  public periodId = signal<string>('');

  /** What the server lets this caller see (PPL-001 FR .5); nothing until the profile has loaded. */
  sectionsOf(student: StudentView): StudentSections {
    return student?.sections ?? NO_SECTIONS;
  }

  /** The student's parents as `GET /api/v1/students/:id` returns them (contact details only). */
  studentParents(student: StudentView): StudentParent[] {
    return student?.parents ?? [];
  }

  getStatusLabel(status: $Enums.EnrollmentStatus): string {
    return ENROLLMENT_STATUS_LABELS[status] || status;
  }

  enrollmentTone(status: $Enums.EnrollmentStatus): BadgeTone {
    return ENROLLMENT_STATUS_TONES[status] || 'neutral';
  }

  gradeTone(
    grade: { score?: number | null },
    metric: { minimumExcellence?: number; minimumApproval?: number } | null | undefined,
  ): BadgeTone {
    if (!metric || grade.score == null || metric.minimumExcellence == null || metric.minimumApproval == null)
      return 'neutral';
    if (grade.score >= metric.minimumExcellence) return 'success';
    if (grade.score >= metric.minimumApproval) return 'warning';
    return 'danger';
  }

  public periodsResource = httpResource<Array<{ id: string; name: string; startDate: string; endDate: string }>>(
    () => {
      const school = this.store.currentSchool();
      if (!school?.currentYear) {
        return undefined;
      }
      return {
        url: '/api/v1/periods/by-year',
        params: { year: String(school.currentYear), schoolId: school.id },
      };
    },
    { defaultValue: [] },
  );

  private currentPeriodId = computed(() => {
    const periods = this.periodsResource.value();
    if (!periods?.length) return '';
    const today = new Date();
    const current = periods.find((p) => new Date(p.startDate ?? 0) <= today && today <= new Date(p.endDate ?? 0));
    return current?.id ?? '';
  });

  constructor() {
    afterRenderEffect(() => {
      const id = this.currentPeriodId();
      if (id) this.periodId.set(id);
    });
  }

  public studentResource = httpResource<StudentView | null>(() =>
    isValidId(this.id()) ? `/api/v1/students/${this.id()}` : undefined,
  );

  /** The official photo (PPL-001 FR .9); only asked for when the student has one, empty means initials. */
  private photoResource = httpResource<{ url: string }>(() =>
    isValidId(this.id()) && this.studentResource.value()?.hasPhoto ? `/api/v1/students/${this.id()}/photo` : undefined,
  );
  /** Only callers the server lets see an unauthorised photo get a URL and a consent section, so others see no hint. */
  public photoBadge = computed(() => consentBadge(!!this.photoUrl(), this.studentResource.value()?.photoConsent));
  public photoUrl = computed(() => (this.photoResource.hasValue() ? this.photoResource.value().url || null : null));

  /** "N datos no se muestran a tu rol." under the header card; empty when nothing is hidden. */
  public hiddenMessage = computed(() =>
    hiddenSectionsMessage(hiddenSectionCount(this.studentResource.value()?.sections)),
  );

  public regenerating = signal(false);
  private toasts = inject(Toast);

  public regenerate() {
    if (!isValidId(this.id())) return;
    if (!window.confirm('Regenerar el código revocará el actual. ¿Continuar?')) return;
    this.regenerating.set(true);
    this.http
      .post<{
        id: string;
        enrollmentCode: string;
        enrollmentCodeGeneratedAt: string;
      }>(`/api/v1/students/${this.id()}/enrollment-code/regenerate`, {})
      .subscribe({
        next: () => {
          this.regenerating.set(false);
          this.toasts.showSuccess('Código regenerado');
          this.studentResource.reload();
        },
        error: () => {
          this.regenerating.set(false);
          this.toasts.showError('No se pudo regenerar el código');
        },
      });
  }

  public async copyCode() {
    const code = this.studentResource.value()?.enrollmentCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.toasts.showSuccess('Código copiado');
    } catch {
      this.toasts.showError('No se pudo copiar el código');
    }
  }

  public connectQr = signal<string | null>(null);
  public connectQrLoading = signal(false);
  private connectUrl = signal<string | null>(null);

  /** Issue a single-use QR child-connect token and render it client-side. */
  public generateConnectQr() {
    if (!isValidId(this.id())) return;
    this.connectQrLoading.set(true);
    this.http
      .post<{ token: string; url: string }>('/api/v1/auth/child-connect/issue', {
        studentId: this.id(),
      })
      .subscribe({
        next: async ({ url }) => {
          try {
            const dataUrl = await QRCode.toDataURL(url, { width: 320, margin: 2 });
            this.connectUrl.set(url);
            this.connectQr.set(dataUrl);
          } catch {
            this.toasts.showError('No se pudo generar el código QR');
          } finally {
            this.connectQrLoading.set(false);
          }
        },
        error: () => {
          this.connectQrLoading.set(false);
          this.toasts.showError('No se pudo generar el código de conexión');
        },
      });
  }

  public async copyConnectUrl() {
    const url = this.connectUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.toasts.showSuccess('Enlace copiado');
    } catch {
      this.toasts.showError('No se pudo copiar el enlace');
    }
  }
}
