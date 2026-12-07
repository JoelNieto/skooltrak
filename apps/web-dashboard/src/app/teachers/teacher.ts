import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  Icon,
  Loader,
  UiTab,
  UiTabContent,
  UiTabList,
  UiTabPanel,
  UiTabs,
} from '#/ui';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { hiddenSectionsMessage } from '../core/hidden-sections';
import { PersonPhoto } from '../core/person-photo';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import { isValidId } from '../core/validators';
import { canEditTeacher, formatBirthday, hiddenTeacherSectionCount, TeacherSections } from './teacher-sections';

/** REST `GET /api/v1/teachers/:id` payload: only the sections the caller's role allows. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TeacherView = any;

/** Fallback while the profile loads: nothing is shown that the server did not allow. */
const NO_SECTIONS: TeacherSections = { photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none' };

@Component({
  imports: [
    Breadcrumbs,
    Badge,
    Card,
    CardBody,
    Button,
    Loader,
    RouterLink,
    DatePipe,
    PersonPhoto,
    ProfilePhotoEditor,
    UiTab,
    UiTabContent,
    UiTabList,
    UiTabPanel,
    UiTabs,
    Icon,
  ],
  template: `@defer {
      @if (teacherResource.hasValue() && teacherResource.value()?.id) {
        @let teacher = teacherResource.value()!;
        @let sections = sectionsOf(teacher);
        <ui-breadcrumbs
          [items]="[{ label: 'Inicio', link: '/' }, { label: 'Docentes', link: '/teachers' }, { label: teacher.name }]"
        />
        <div uiCard class="mt-4">
          <div uiCardBody class="flex flex-row justify-between items-center">
            <div class="flex gap-2 items-center ">
              <app-person-photo
                [url]="avatarUrl()"
                [name]="teacher.name"
                [initials]="teacher.initials"
                [color]="teacher.user?.color"
              />
              <div class="flex flex-col">
                <div class="flex items-center gap-2">
                  {{ teacher.name }}
                  @if (sections.workEmail) {
                    @if (teacher.user?.emailVerified) {
                      <span uiBadge tone="success" size="sm" class="gap-1">
                        <ui-icon name="circle-check" class="text-sm!" />
                        Verificado
                      </span>
                    } @else {
                      <span uiBadge tone="warning" size="sm" class="gap-1">
                        <ui-icon name="clock" class="text-sm!" />
                        Pendiente
                      </span>
                    }
                  }
                </div>
                @if (sections.workEmail) {
                  <span class="text-sm text-ink-subtle">{{ teacher.user?.email }}</span>
                }
              </div>
            </div>
            <div class="flex gap-2 items-center">
              @if (sections.photo === 'edit') {
                <button
                  uiButton
                  size="sm"
                  type="button"
                  aria-label="Cambiar foto"
                  [attr.aria-expanded]="editingPhoto()"
                  (click)="editingPhoto.set(!editingPhoto())"
                >
                  <ui-icon name="image" />
                </button>
              }
              @if (sections.edit === 'self') {
                <a uiButton size="sm" routerLink="edit"> <ui-icon name="pencil" /> Editar mi perfil</a>
              } @else if (canEdit(sections)) {
                <a uiButton size="sm" routerLink="edit" aria-label="Editar docente"> <ui-icon name="pencil" /></a>
              }
              <button uiButton variant="primary" size="sm"><ui-icon name="message-circle" /></button>
            </div>
          </div>
          @if (sections.photo === 'edit' && editingPhoto()) {
            <div class="px-6 pb-4">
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
          @if (hiddenMessage(); as message) {
            <p class="px-6 pb-4 text-xs text-ink-subtle" data-testid="hidden-sections">{{ message }}</p>
          }
        </div>
        <div uiTabs class="mt-4 flex flex-col gap-4">
          <div uiTabList [(selectedTab)]="tab" aria-label="Secciones del docente">
            <button uiTab value="informacion-personal">Información Personal</button>
            <button uiTab value="informacion-academica">Información Académica</button>
          </div>
          <div uiTabPanel uiCard value="informacion-personal" class="p-6">
            <ng-template uiTabContent>
              <div>
                <div class="px-4 sm:px-0">
                  <h3 class="text-base/7 font-semibold">Información Personal</h3>
                  <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">Detalles personales y de contacto</p>
                </div>
                <div class="mt-6 border-t border-line">
                  <dl class="divide-y divide-line">
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Nombre completo</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        {{ teacher.fullName }}
                      </dd>
                    </div>
                    @if (sections.private === 'full') {
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Documento de identidad</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ teacher.private?.documentId }}
                        </dd>
                      </div>
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Fecha de nacimiento</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ teacher.private?.birthDate | date: 'dd/MM/yyyy' }}
                        </dd>
                      </div>
                    }
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Género</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        {{ teacher.gender === 'MALE' ? 'Masculino' : 'Femenino' }}
                      </dd>
                    </div>
                    @if (sections.private === 'full') {
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Dirección</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ teacher.private?.address || 'No especificada' }}
                        </dd>
                      </div>
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Teléfono</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ teacher.private?.phoneNumber || 'No especificado' }}
                        </dd>
                      </div>
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Correo personal</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ teacher.private?.personalEmail || 'No especificado' }}
                        </dd>
                      </div>
                    }
                    @if (sections.private !== 'full' && teacher.birthday) {
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Cumpleaños</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0" data-testid="birthday">
                          {{ birthdayText(teacher.birthday) }}
                        </dd>
                      </div>
                    }
                    @if (teacher.about) {
                      <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                        <dt class="text-sm/6 font-medium text-ink-strong">Acerca de</dt>
                        <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                          {{ teacher.about }}
                        </dd>
                      </div>
                    }
                  </dl>
                </div>
              </div>
            </ng-template>
          </div>
          <div uiTabPanel uiCard value="informacion-academica" class="p-6">
            <ng-template uiTabContent>
              <div>
                <div class="px-4 sm:px-0">
                  <h3 class="text-base/7 font-semibold">Información Académica</h3>
                  <p class="mt-1 max-w-2xl text-sm/6 text-ink-muted">Materias, cursos y grupos asignados</p>
                </div>
                <div class="mt-6 border-t border-line">
                  <dl class="divide-y divide-line">
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Docente desde</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        {{ teacher.teacherSince || 'No especificado' }}
                      </dd>
                    </div>
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Horario de atención</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        {{ teacher.officeHours || 'No especificado' }}
                      </dd>
                    </div>
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Miembro desde</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        {{ teacher.memberSince ? (teacher.memberSince | date: 'dd/MM/yyyy') : 'No especificado' }}
                      </dd>
                    </div>
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Materias</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        <div class="flex flex-wrap gap-2">
                          @for (subject of teacher.subjects; track subject.id) {
                            <span uiBadge>
                              {{ subject.name }}
                            </span>
                          } @empty {
                            <span class="text-sm/6 text-ink-muted"> No hay materias asignadas </span>
                          }
                        </div>
                      </dd>
                    </div>
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Cursos</dt>
                      <dd class="mt-1 text-sm/6 text-ink sm:col-span-2 sm:mt-0">
                        <div class="flex flex-wrap gap-2">
                          @for (course of teacher.courses; track course.id) {
                            <a uiBadge tone="action" [routerLink]="['/courses', course.id]">
                              {{ course.name }}
                            </a>
                          } @empty {
                            <span class="text-sm/6 text-ink-muted"> No hay cursos asignados </span>
                          }
                        </div>
                      </dd>
                    </div>
                    <div class="px-4 py-6 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
                      <dt class="text-sm/6 font-medium text-ink-strong">Grupos</dt>
                      <dd class="mt-2 text-sm text-ink sm:col-span-2 sm:mt-0">
                        <div class="flex flex-wrap gap-2">
                          @for (group of teacher.classGroups; track group.id) {
                            <a uiBadge [routerLink]="['/groups', group.id]">
                              {{ group.name }}
                            </a>
                          } @empty {
                            <span class="text-sm/6 text-ink-muted"> No hay grupos asignados </span>
                          }
                        </div>
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </ng-template>
          </div>
        </div>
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
  /** Selected section; the tab list and panels follow it. */
  readonly tab = signal('informacion-personal');
  public id = input.required<string>();
  public teacherResource = httpResource<TeacherView>(() => {
    if (!isValidId(this.id())) {
      return undefined;
    }
    return { url: `/api/v1/teachers/${this.id()}` };
  });

  /** The teacher's picture: the official photo, else the account image, else initials (PPL-001 FR .9). */
  public photoResource = httpResource<{ url: string }>(() =>
    this.teacherResource.value()?.id ? `/api/v1/teachers/${this.id()}/photo` : undefined,
  );

  public avatarUrl = computed(() => (this.photoResource.hasValue() ? this.photoResource.value().url || null : null));
  public editingPhoto = signal(false);

  /** What the server lets this caller see (PPL-001 FR .5); nothing until the profile has loaded. */
  sectionsOf(teacher: TeacherView): TeacherSections {
    return teacher?.sections ?? NO_SECTIONS;
  }

  /** *"14 de marzo"*: the day and month a colleague's teacher chose to share. */
  birthdayText(birthday: { day: number; month: number }): string {
    return formatBirthday(birthday);
  }

  canEdit(sections: TeacherSections): boolean {
    return canEditTeacher(sections);
  }

  /** "N datos no se muestran a tu rol." under the header card; empty when nothing is hidden. */
  public hiddenMessage = computed(() =>
    hiddenSectionsMessage(hiddenTeacherSectionCount(this.teacherResource.value()?.sections)),
  );
}
