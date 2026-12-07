import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  EmptyState,
  Icon,
  Loader,
  UiTab,
  UiTabContent,
  UiTabList,
  UiTabPanel,
  UiTabs,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PersonPhoto } from '../core/person-photo';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import { isValidId } from '../core/validators';
import { ChangeRequestsStore } from './change-request';
import { consentBadge } from './photo-consent';
import { StudentPhotoProposal } from './photo-proposal';
import StudentActivity from './student-activity';
import StudentAttendanceReport from './student-attendance-report';
import { StudentFamily } from './student-family';
import { StudentGrades } from './student-grades';
import { StudentHealth } from './student-health';
import { StudentHealthStrip } from './student-health-strip';
import {
  ENROLLMENT_LABELS,
  ENROLLMENT_TONES,
  identityLine,
  photoActionLabel,
  photoCaption,
  resolveTab,
  StudentProfile,
  StudentSummary,
  viewerCrumb,
} from './student-layout';
import { StudentResumen } from './student-resumen';
import { StudentSchedule } from './student-schedule';
import { StudentStats } from './student-stats';

/**
 * The student profile (PPL-002 FR .1, .3, .4, .5): a header, four stats and the tabs of the caller's row.
 * The server decides what each row sees (`sections`), which tabs and which header actions it gets, so
 * the page derives no role. The selected tab lives in `?tab=`.
 */
@Component({
  selector: 'app-student',
  imports: [
    Badge,
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    EmptyState,
    Icon,
    Loader,
    PersonPhoto,
    ProfilePhotoEditor,
    RouterLink,
    StudentActivity,
    StudentAttendanceReport,
    StudentFamily,
    StudentGrades,
    StudentHealth,
    StudentHealthStrip,
    StudentPhotoProposal,
    StudentResumen,
    StudentSchedule,
    StudentStats,
    UiTab,
    UiTabContent,
    UiTabList,
    UiTabPanel,
    UiTabs,
  ],
  // One fetch of the guardian's change requests, shared by the four sections that offer *Solicitar cambio*.
  providers: [ChangeRequestsStore],
  template: `
    @if (studentResource.isLoading()) {
      <lib-loader />
    } @else if (studentResource.hasValue() && studentResource.value()?.id) {
      @let student = studentResource.value()!;
      @let crumb = crumbOf(student);
      <div class="mx-auto flex w-full max-w-[75rem] flex-col gap-6">
        <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: crumb.label, link: crumb.link }, { label: student.name }]" />

        <section uiCard aria-labelledby="student-name" data-testid="student-header">
          <div uiCardBody>
            <div class="flex flex-wrap items-start gap-6">
              <div class="flex w-30 shrink-0 flex-col items-center gap-2">
                <div class="relative">
                  <app-person-photo size="xl" [url]="photoUrl()" [name]="student.name" [initials]="student.initials" [color]="student.color" />
                  @if (photoLabel(student); as label) {
                    <button
                      uiButton
                      variant="secondary"
                      iconOnly
                      type="button"
                      class="absolute -right-2 -bottom-2 min-h-11 min-w-11"
                      [attr.aria-label]="label"
                      [attr.aria-expanded]="photoPanel()"
                      aria-controls="student-photo-panel"
                      (click)="photoPanel.set(!photoPanel())"
                    >
                      <ui-icon name="camera" class="text-lg" />
                    </button>
                  }
                </div>
                <p class="text-center text-xs text-ink-muted" data-testid="photo-caption">{{ captionOf(student) }}</p>
              </div>

              <div class="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
                <h1 id="student-name" class="type-heading-lg">{{ student.name }}</h1>
                @if (identityOf(student); as line) {
                  <p class="text-ink-muted" data-testid="student-identity">{{ line }}</p>
                }
                <div class="flex flex-wrap items-center gap-2">
                  @if (student.classGroup; as group) {
                    <a uiBadge tone="action" [routerLink]="['/groups', group.id]">{{ groupChip(student) }}</a>
                  } @else {
                    <span class="text-sm text-ink-subtle">Sin grupo asignado</span>
                  }
                  <span uiBadge [tone]="statusTone(student)" data-testid="enrollment-status">{{ statusLabel(student) }}</span>
                  @if (student.studentCode) {
                    <span uiBadge tone="neutral" class="font-mono" data-testid="student-code">{{ student.studentCode }}</span>
                  }
                  @if (photoBadge(); as badge) {
                    <span uiBadge size="sm" [tone]="badge.tone" data-testid="photo-consent-badge">{{ badge.label }}</span>
                  }
                  @if (student.photoProposalPending) {
                    <a uiBadge size="sm" tone="warning" routerLink="/photo-proposals" data-testid="photo-proposal-pending">
                      Propuesta de foto pendiente
                    </a>
                  }
                  @if (student.sections.contact === 'full') {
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
                @if (student.homeroomTeacher; as homeroom) {
                  <p class="text-sm text-ink-muted" data-testid="homeroom">Consejero: {{ homeroom.name }}</p>
                }
              </div>

              @if (student.actions.length) {
                <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Acciones del perfil" data-testid="student-actions">
                  @for (action of student.actions; track action.id; let first = $first) {
                    <a uiButton class="min-h-11" [variant]="first ? 'primary' : 'secondary'" [routerLink]="action.link" [queryParams]="action.queryParams">
                      {{ action.label }}
                    </a>
                  }
                </div>
              }
            </div>
          </div>

          @if (photoPanel()) {
            <div id="student-photo-panel" class="border-t border-line p-6">
              @if (student.sections.photo === 'edit') {
                <app-profile-photo-editor
                  kind="students"
                  [personId]="student.id"
                  [name]="student.name"
                  [initials]="student.initials"
                  [color]="student.color"
                  (changed)="onPhotoChanged()"
                />
              } @else if (student.sections.photoProposal === 'propose') {
                <app-photo-proposal [studentId]="student.id" [name]="student.name" [initials]="student.initials" />
              }
            </div>
          }
        </section>

        <app-student-health-strip [student]="student" />

        <app-student-stats [summary]="summaryResource.hasValue() ? summaryResource.value() : undefined" />
        @if (summaryResource.error()) {
          <p class="text-sm text-danger" role="alert">No se pudieron cargar los indicadores.</p>
        }

        <div uiTabs>
          <div uiTabList [selectedTab]="selectedTab()" (selectedTabChange)="selectTab($event)" aria-label="Secciones del estudiante">
            @for (item of student.tabs; track item.id) {
              <button uiTab class="min-h-11" [value]="item.id">{{ item.label }}</button>
            }
          </div>
          <div class="pt-4">
            @for (item of student.tabs; track item.id) {
              <div uiTabPanel [value]="item.id">
                <ng-template uiTabContent>
                  @switch (item.id) {
                    @case ('summary') {
                      <app-student-resumen
                        [student]="student"
                        [summary]="summaryResource.hasValue() ? summaryResource.value() : undefined"
                        (regenerated)="studentResource.reload()"
                        (seeActivity)="selectTab('activity')"
                      />
                    }
                    @case ('grades') {
                      <app-student-grades [student]="student" [metric]="student.classGroup?.studyPlan?.gradeMetric ?? null" />
                    }
                    @case ('attendance') {
                      <app-student-attendance-report [studentId]="student.id" />
                    }
                    @case ('schedule') {
                      <app-student-schedule />
                    }
                    @case ('family') {
                      <app-student-family [student]="student" />
                    }
                    @case ('health') {
                      <app-student-health [student]="student" />
                    }
                    @case ('activity') {
                      <app-student-activity [studentId]="student.id" />
                    }
                  }
                </ng-template>
              </div>
            }
          </div>
        </div>
      </div>
    } @else if (forbidden()) {
      <lib-empty-state title="No tienes acceso a este estudiante" description="Solo ves a los estudiantes que atiendes o tus hijos." icon="lock" />
    } @else {
      <div>No se encontró el alumno</div>
    }
  `,
})
export default class Student {
  public id = input.required<string>();
  /** `?tab=`: the section to open. */
  public tab = input<string | undefined>(undefined);

  private readonly router = inject(Router);

  public studentResource = httpResource<StudentProfile | null>(() =>
    isValidId(this.id()) ? `/api/v1/students/${this.id()}` : undefined,
  );

  constructor() {
    // Only the child's guardian has requests to show (PPL-002 FR .13); everyone else never asks.
    inject(ChangeRequestsStore).connect(
      computed(() => (isValidId(this.id()) && this.studentResource.value()?.viewer === 'guardian' ? this.id() : null)),
    );
  }

  /** The four stats (FR .3); read in parallel with the profile. */
  public summaryResource = httpResource<StudentSummary>(() =>
    isValidId(this.id()) ? `/api/v1/students/${this.id()}/summary` : undefined,
  );

  /** The official photo (PPL-001 FR .9); only asked for when the student has one, empty means initials. */
  private photoResource = httpResource<{ url: string }>(() =>
    isValidId(this.id()) && this.studentResource.value()?.hasPhoto ? `/api/v1/students/${this.id()}/photo` : undefined,
  );
  public photoUrl = computed(() => (this.photoResource.hasValue() ? this.photoResource.value().url || null : null));
  /** Only callers the server lets see an unauthorised photo get a consent section, so others see no hint. */
  public photoBadge = computed(() => consentBadge(!!this.photoUrl(), this.studentResource.value()?.photoConsent));

  /** The photo editor or proposal form, opened from the camera button. */
  public photoPanel = signal(false);

  public selectedTab = computed(() => resolveTab(this.tab(), this.studentResource.value()?.tabs ?? []));
  public forbidden = computed(() => (this.studentResource.error() as { status?: number } | undefined)?.status === 403);

  selectTab(id: string | undefined) {
    if (!id) return;
    this.router.navigate([], { queryParams: { tab: id }, queryParamsHandling: 'merge' });
  }

  crumbOf(student: StudentProfile) {
    return viewerCrumb(student.viewer, student.classGroup?.name);
  }

  photoLabel(student: StudentProfile) {
    return photoActionLabel(student.sections);
  }

  captionOf(student: StudentProfile) {
    const consent = student.photoConsent?.status === 'GRANTED' ? 'Imagen autorizada' : (this.photoBadge()?.label ?? null);
    return photoCaption(student.viewer, consent);
  }

  /** "Le dicen “Anita” · 9 años": the preferred name for every row, the age only for rows that get the birth date. */
  identityOf(student: StudentProfile) {
    return identityLine(student);
  }

  groupChip(student: StudentProfile) {
    const level = student.classGroup?.studyPlan?.degree?.name;
    return level ? `${student.classGroup?.name} · ${level}` : (student.classGroup?.name ?? '');
  }

  statusLabel(student: StudentProfile) {
    return ENROLLMENT_LABELS[student.enrollmentStatus ?? 'ACTIVE'];
  }

  statusTone(student: StudentProfile) {
    return ENROLLMENT_TONES[student.enrollmentStatus ?? 'ACTIVE'];
  }

  /** A new photo was saved: reload the profile and the picture. */
  onPhotoChanged() {
    this.studentResource.reload();
    this.photoResource.reload();
  }
}
