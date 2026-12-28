import {
  AppDatePipe,
  Avatar,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  EmptyState,
  Icon,
  Loader,
  Formats,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, input, signal, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { hiddenSectionsMessage } from '../core/hidden-sections';
import { PersonPhoto } from '../core/person-photo';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import { isValidId } from '../core/validators';
import { TeacherStats } from './teacher-stats';
import { OWN_PROFILE_ROUTE, PREVIEW_BACK, PREVIEW_BANNER, PREVIEW_COURSES_NOTE } from './teacher-own';
import {
  courseMeta,
  courseTitle,
  displayName,
  groupMeta,
  homeroomChip,
  hiredAtText,
  educationTitle,
  personalNote,
  photoCaption,
  showsPersonalData,
  TeacherCourseRow,
  TeacherEducationRow,
  TeacherProfile,
  TeacherSummary,
  teacherSubline,
  viewerCrumb,
} from './teacher-layout';
import { formatBirthday, hiddenTeacherSectionCount, TeacherSections } from './teacher-sections';

/** Fallback while the profile loads: nothing is shown that the server did not allow. */
const NO_SECTIONS: TeacherSections = { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none', stats: false };

/**
 * The teacher profile (PPL-003-S02 FR .1, .2, .4–.7): a header card, the office-hours strip and two columns
 * (Sobre mí and Cursos y grupos; Contacto, Datos personales and Datos laborales) that stack on a narrow
 * screen. The server decides what each row sees (`sections`), the header actions, the course rows and the
 * role summary, so the page derives no role.
 */
@Component({
  selector: 'app-teacher',
  imports: [AppDatePipe, Avatar, Badge, Breadcrumbs, Button, Card, CardBody, EmptyState, Icon, Loader, PersonPhoto, ProfilePhotoEditor, RouterLink, TeacherStats],
  template: `@defer {
      @if (teacherResource.hasValue() && teacherResource.value()?.id) {
        @let teacher = teacherResource.value()!;
        @let sections = teacher.sections ?? noSections;
        @let crumb = crumbOf(teacher);
        <div class="mx-auto flex w-full max-w-[75rem] flex-col gap-6">
          @if (preview()) {
            <!-- FR .8: the profile exactly as a guardian receives it (GET /teachers/me?as=family). -->
            <div role="status" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-action-subtle px-4 py-3" data-testid="preview-banner">
              <p class="flex items-center gap-2 text-sm font-semibold text-ink-strong"><ui-icon name="eye" class="text-lg text-action" /> {{ previewBanner }}</p>
              <a uiButton variant="secondary" class="min-h-11" [routerLink]="backLink(teacher)" data-testid="preview-back">{{ previewBack }}</a>
            </div>
          }
          <ui-breadcrumbs [items]="[{ label: 'Inicio', link: '/' }, { label: crumb.label, link: crumb.link }, { label: teacher.name }]" />

          <section uiCard aria-labelledby="teacher-name" data-testid="teacher-header">
            <div uiCardBody>
              <div class="flex flex-wrap items-start gap-6">
                <div class="flex w-37 shrink-0 flex-col items-center gap-2">
                  <div class="relative">
                    <app-person-photo size="xl" [url]="avatarUrl()" [name]="teacher.name" [initials]="teacher.initials" [color]="teacher.user?.color" />
                    @if (sections.photo === 'edit' && !preview()) {
                      <button
                        uiButton
                        variant="secondary"
                        iconOnly
                        type="button"
                        class="absolute -right-2 -bottom-2 min-h-11 min-w-11"
                        aria-label="Cambiar foto"
                        aria-controls="teacher-photo-panel"
                        [attr.aria-expanded]="editingPhoto()"
                        (click)="editingPhoto.set(!editingPhoto())"
                      >
                        <ui-icon name="camera" class="text-lg" />
                      </button>
                    }
                  </div>
                  <p class="text-center text-xs text-ink-muted" data-testid="photo-caption">{{ captionOf(teacher) }}</p>
                </div>

                <div class="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
                  <h1 id="teacher-name" class="type-heading-lg">{{ nameOf(teacher) }}</h1>
                  @if (sublineOf(teacher); as line) {
                    <p class="text-ink-muted" data-testid="teacher-subline">{{ line }}</p>
                  }
                  <div class="flex flex-wrap items-center gap-2" data-testid="teacher-chips">
                    @for (subject of teacher.subjects ?? []; track subject.id) {
                      <span uiBadge tone="action">{{ subject.name }}</span>
                    }
                    @for (group of teacher.classGroups ?? []; track group.id) {
                      <a uiBadge tone="neutral" [routerLink]="['/groups', group.id]">{{ homeroomChipOf(teacher, group.name) }}</a>
                    }
                    @if (teacher.acceptsParentMessages) {
                      <span uiBadge tone="success" class="gap-1" data-testid="accepts-messages">
                        <ui-icon name="circle-check" class="text-xs" />
                        Recibe mensajes de familias
                      </span>
                    }
                  </div>
                </div>

                @if (teacher.actions?.length) {
                  <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Acciones del perfil" data-testid="teacher-actions">
                    @for (action of teacher.actions; track action.id; let first = $first) {
                      <a uiButton class="min-h-11" [variant]="first ? 'primary' : 'secondary'" [routerLink]="action.link">{{ action.label }}</a>
                    }
                  </div>
                }
              </div>
            </div>

            @if (sections.photo === 'edit' && editingPhoto() && !preview()) {
              <div id="teacher-photo-panel" class="border-t border-line p-6">
                <app-profile-photo-editor
                  kind="teachers"
                  [personId]="teacher.id"
                  [name]="teacher.name"
                  [initials]="teacher.initials"
                  [color]="teacher.user?.color"
                  (changed)="photoResource.reload()"
                />
              </div>
            }
            @if (!preview() && hiddenMessage(); as message) {
              <p class="px-6 pb-4 text-xs text-ink-subtle" data-testid="hidden-sections">{{ message }}</p>
            }
          </section>

          @if (teacher.officeHours) {
            <div role="note" class="flex items-center gap-3 rounded-xl border border-line bg-action-subtle px-4 py-3 text-sm text-ink" data-testid="office-hours">
              <ui-icon name="clock" class="text-lg text-action" />
              <p><strong class="font-semibold">Horario de atención:</strong> {{ teacher.officeHours }}</p>
            </div>
          }

          @if (sections.stats) {
            <app-teacher-stats [summary]="summaryResource.hasValue() ? summaryResource.value() : undefined" />
            @if (summaryResource.error()) {
              <p class="text-sm text-danger" role="alert">No se pudieron cargar los indicadores.</p>
            }
          }

          <div class="flex flex-wrap items-start gap-6">
            <div class="flex min-w-0 flex-[999_1_32rem] flex-col gap-6">
              <section uiCard aria-labelledby="about-title" data-testid="about">
                <div uiCardBody>
                  <div class="flex items-center justify-between gap-2">
                    <h2 id="about-title" class="text-base/7 font-semibold">Sobre mí</h2>
                    @if ((teacher.bio || teacher.education?.length) && teacher.viewer === 'self' && sections.edit !== 'none') {
                      <a class="link link-primary inline-flex min-h-11 items-center text-sm" [routerLink]="ownProfileLink">Editar</a>
                    }
                  </div>
                  @if (teacher.bio) {
                    <p class="whitespace-pre-line text-sm/6 text-ink">{{ teacher.bio }}</p>
                  } @else if (teacher.viewer === 'self' && sections.edit !== 'none') {
                    <a uiButton class="min-h-11 self-start" [routerLink]="ownProfileLink"><ui-icon name="plus" /> Agregar</a>
                  } @else if (!teacher.education?.length) {
                    <p class="text-sm text-ink-muted">Aún no ha escrito su presentación.</p>
                  }
                  @if (teacher.education?.length) {
                    <div class="flex flex-col gap-2" data-testid="education">
                      <h3 class="text-sm font-semibold text-ink-strong">Formación</h3>
                      <ul class="flex flex-col gap-2 text-sm">
                        @for (row of teacher.education; track row.id) {
                          <li class="flex flex-col" data-testid="education-row">
                            <span class="text-ink">{{ educationOf(row) }}</span>
                            @if (row.institution) {
                              <span class="text-xs text-ink-muted">{{ row.institution }}</span>
                            }
                          </li>
                        }
                      </ul>
                    </div>
                  }
                </div>
              </section>

              <section uiCard aria-labelledby="courses-title" data-testid="courses">
                <div uiCardBody>
                  <h2 id="courses-title" class="text-base/7 font-semibold">{{ sections.courses === 'family' ? 'Con tu familia' : 'Cursos y grupos' }}</h2>
                  <ul class="flex flex-col divide-y divide-line">
                    @for (row of teacher.courseRows ?? []; track row.courseId + (row.groupId ?? '')) {
                      <li>
                        <a class="flex min-h-11 items-center gap-3 py-3 hover:bg-surface-subtle" [routerLink]="['/courses', row.courseId]">
                          <ui-avatar [name]="row.subject" [size]="40" />
                          <span class="flex min-w-0 flex-col">
                            <span class="text-sm font-medium text-ink-strong" data-testid="course-title">{{ titleOf(row) }}</span>
                            @if (metaOf(row); as meta) {
                              <span class="text-xs text-ink-muted" data-testid="course-meta">{{ meta }}</span>
                            }
                          </span>
                        </a>
                      </li>
                    }
                    @for (group of teacher.classGroups ?? []; track group.id) {
                      <li>
                        <a class="flex min-h-11 items-center gap-3 py-3 hover:bg-surface-subtle" [routerLink]="['/groups', group.id]">
                          <ui-avatar [name]="group.name" [size]="40" />
                          <span class="flex min-w-0 flex-col">
                            <span class="text-sm font-medium text-ink-strong" data-testid="group-title">Consejería · {{ group.name }}</span>
                            <span class="text-xs text-ink-muted">{{ groupMetaOf(group) }}</span>
                          </span>
                        </a>
                      </li>
                    }
                  </ul>
                  @if (teacher.coursesSample) {
                    <p class="text-sm text-ink-muted" data-testid="courses-sample">{{ coursesNote }}</p>
                  } @else if (!teacher.courseRows?.length && !teacher.classGroups?.length) {
                    <p class="text-sm text-ink-muted" data-testid="no-courses">
                      {{ sections.courses === 'family' ? 'No hay cursos compartidos.' : 'Aún no tiene cursos ni grupos asignados.' }}
                    </p>
                  }
                  @if (sections.courses === 'family' && !teacher.coursesSample) {
                    <p class="text-xs text-ink-muted" data-testid="family-note">Solo ves los cursos que la docente da a tus hijos.</p>
                  }
                </div>
              </section>
            </div>

            <div class="flex min-w-0 flex-[1_1_20rem] flex-col gap-6">
              <section uiCard aria-labelledby="contact-title" data-testid="contact">
                <div uiCardBody>
                  <h2 id="contact-title" class="text-base/7 font-semibold">Contacto</h2>
                  @if (sections.workEmail) {
                    <dl class="text-sm">
                      <dt class="text-ink-muted">Correo institucional</dt>
                      <dd class="flex flex-wrap items-center gap-2 text-ink">
                        <a class="link link-primary break-all" [href]="'mailto:' + teacher.user?.email">{{ teacher.user?.email }}</a>
                        @if (teacher.user?.emailVerified) {
                          <span uiBadge tone="success" size="sm" class="gap-1"><ui-icon name="circle-check" class="text-xs" /> Verificado</span>
                        } @else {
                          <span uiBadge tone="warning" size="sm" class="gap-1"><ui-icon name="clock" class="text-xs" /> Pendiente</span>
                        }
                      </dd>
                    </dl>
                  } @else {
                    <p class="text-sm text-ink-muted">Escríbele por Skooltrak. Los datos personales del personal docente no se comparten.</p>
                  }
                </div>
              </section>

              @if (showsPersonal(teacher)) {
                <section uiCard aria-labelledby="personal-title" data-testid="personal-data">
                  <div uiCardBody>
                    <div class="flex items-center justify-between gap-2">
                      <h2 id="personal-title" class="text-base/7 font-semibold">Datos personales</h2>
                      <span uiBadge tone="neutral" size="sm" class="gap-1"><ui-icon name="lock" class="text-xs" /> Privado</span>
                    </div>
                    <dl class="divide-y divide-line text-sm">
                      @if (sections.private === 'full') {
                        <div class="grid gap-1 py-3">
                          <dt class="text-ink-muted">Documento de identidad</dt>
                          <dd class="text-ink">{{ teacher.private?.documentId }}</dd>
                        </div>
                        <div class="grid gap-1 py-3">
                          <dt class="text-ink-muted">Fecha de nacimiento</dt>
                          <dd class="text-ink">{{ teacher.private?.birthDate | appDate: 'date' : 'UTC' }}</dd>
                        </div>
                        <div class="grid gap-1 py-3">
                          <dt class="text-ink-muted">Teléfono</dt>
                          <dd class="text-ink">{{ teacher.private?.phoneNumber || 'No especificado' }}</dd>
                        </div>
                        <div class="grid gap-1 py-3">
                          <dt class="text-ink-muted">Correo personal</dt>
                          <dd class="break-all text-ink">{{ teacher.private?.personalEmail || 'No especificado' }}</dd>
                        </div>
                        <div class="grid gap-1 py-3">
                          <dt class="text-ink-muted">Dirección</dt>
                          <dd class="text-ink">{{ teacher.private?.address || 'No especificada' }}</dd>
                        </div>
                      } @else if (teacher.birthday) {
                        <div class="grid gap-1 py-3">
                          <dt class="text-ink-muted">Cumpleaños</dt>
                          <dd class="text-ink" data-testid="birthday">{{ birthdayText(teacher.birthday) }}</dd>
                        </div>
                      }
                    </dl>
                    @if (noteOf(teacher); as note) {
                      <p class="text-xs text-ink-muted" data-testid="personal-note">{{ note }}</p>
                    }
                  </div>
                </section>
              }

              @if (sections.workEmail) {
                <section uiCard aria-labelledby="work-title" data-testid="work-data">
                  <div uiCardBody>
                    <h2 id="work-title" class="text-base/7 font-semibold">Datos laborales</h2>
                    <dl class="divide-y divide-line text-sm">
                      <div class="grid gap-1 py-3">
                        <dt class="text-ink-muted">En la escuela</dt>
                        <dd class="text-ink" data-testid="member-since">{{ hiredAtOf(teacher) }}</dd>
                      </div>
                      <div class="grid gap-1 py-3">
                        <dt class="text-ink-muted">Código</dt>
                        <dd class="font-mono text-ink" data-testid="employee-code">{{ teacher.employeeCode || '—' }}</dd>
                      </div>
                      @if (teacher.roleSummary; as role) {
                        <div class="grid gap-1 py-3" data-testid="role">
                          <dt class="text-ink-muted">Rol y permisos</dt>
                          <dd class="flex flex-col gap-2 text-ink">
                            <span>{{ role.name }}{{ role.extraPermissions.length ? '' : ' · sin permisos extra' }}</span>
                            @if (role.extraPermissions.length) {
                              <span class="flex flex-wrap gap-1" aria-label="Permisos adicionales al rol Docente">
                                @for (permission of role.extraPermissions; track permission) {
                                  <span uiBadge size="sm" tone="info" class="font-mono">{{ permission }}</span>
                                }
                              </span>
                            }
                          </dd>
                        </div>
                      }
                    </dl>
                  </div>
                </section>
              }
            </div>
          </div>
        </div>
      } @else if (forbidden()) {
        <lib-empty-state title="No tienes acceso a este docente" description="Solo ves a los docentes de tus hijos." icon="lock" />
      } @else {
        <div>No se encontró el docente</div>
      }
    } @placeholder (minimum 1s) {
      <lib-loader />
    } @loading (after 100ms; minimum 1s) {
      <lib-loader />
    }`,
})
export default class Teacher {
  protected readonly formats = inject(Formats);
  public id = input<string>();
  /** *Ver como familia* (`/profile/teacher/preview`, PPL-003-S04): the server's family view of the caller's own profile. Set by the route's `data`. */
  public preview = input(false);
  protected readonly noSections = NO_SECTIONS;
  protected readonly previewBanner = PREVIEW_BANNER;
  protected readonly previewBack = PREVIEW_BACK;
  protected readonly coursesNote = PREVIEW_COURSES_NOTE;
  protected readonly ownProfileLink = OWN_PROFILE_ROUTE;
  public teacherResource = httpResource<TeacherProfile>(() => {
    if (this.preview()) return { url: '/api/v1/teachers/me', params: { as: 'family' } };
    const id = this.id();
    if (!id || !isValidId(id)) {
      return undefined;
    }
    return { url: `/api/v1/teachers/${id}` };
  });

  /** The teacher's picture: the official photo, else the account image, else initials (PPL-001 FR .9). */
  public photoResource = httpResource<{ url: string }>(() => {
    const id = this.teacherResource.value()?.id;
    return id ? `/api/v1/teachers/${id}/photo` : undefined;
  });

  /** The load stats (PPL-003-S05): asked for only when the server's `sections.stats` says this row may read them. */
  public summaryResource = httpResource<TeacherSummary>(() => {
    const teacher = this.teacherResource.value();
    return teacher?.id && teacher.sections?.stats ? `/api/v1/teachers/${teacher.id}/summary` : undefined;
  });

  public avatarUrl = computed(() => (this.photoResource.hasValue() ? this.photoResource.value().url || null : null));
  public editingPhoto = signal(false);
  public forbidden = computed(() => (this.teacherResource.error() as { status?: number } | undefined)?.status === 403);

  crumbOf(teacher: TeacherProfile) {
    return this.preview() ? { label: 'Mi perfil', link: OWN_PROFILE_ROUTE } : viewerCrumb(teacher.viewer);
  }

  /** *Volver a mi perfil*: the teacher's own profile page. */
  backLink(teacher: TeacherProfile) {
    return ['/teachers', teacher.id];
  }

  captionOf(teacher: TeacherProfile) {
    return photoCaption(teacher.viewer);
  }

  nameOf(teacher: TeacherProfile) {
    return displayName(teacher);
  }

  sublineOf(teacher: TeacherProfile) {
    return teacherSubline(teacher);
  }

  homeroomChipOf(teacher: TeacherProfile, groupName: string) {
    return homeroomChip(teacher.gender, groupName);
  }

  titleOf(row: TeacherCourseRow) {
    return courseTitle(row);
  }

  metaOf(row: TeacherCourseRow) {
    return courseMeta(row, this.formats.current());
  }

  groupMetaOf(group: { studentCount: number | null }) {
    return groupMeta(group);
  }

  showsPersonal(teacher: TeacherProfile) {
    return showsPersonalData({ sections: teacher.sections ?? NO_SECTIONS, birthday: teacher.birthday });
  }

  noteOf(teacher: TeacherProfile) {
    return personalNote(teacher.viewer, teacher.sections ?? NO_SECTIONS);
  }

  hiredAtOf(teacher: TeacherProfile) {
    return hiredAtText(teacher.hiredAt, this.formats.current());
  }

  educationOf(row: TeacherEducationRow) {
    return educationTitle(row);
  }

  /** *"14 de marzo"*: the day and month a colleague's teacher chose to share. */
  birthdayText(birthday: { day: number; month: number }): string {
    return formatBirthday(birthday, this.formats.current());
  }

  /** "N datos no se muestran a tu rol." under the header card; empty when nothing is hidden. */
  public hiddenMessage = computed(() =>
    hiddenSectionsMessage(hiddenTeacherSectionCount(this.teacherResource.value()?.sections)),
  );
}
