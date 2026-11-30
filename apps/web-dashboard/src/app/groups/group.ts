import {
  Breadcrumbs,
  Button,
  Card,
  Icon,
  Loader,
  Toast,
  UiTab,
  UiTabContent,
  UiTabList,
  UiTabPanel,
  UiTabs,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import Auth from '../auth/auth';
import { isValidId } from '../core/validators';
import GroupCourses from './group-courses';
import GroupHabits from './group-habits';
import GroupHome from './group-home';
import GroupSchedule from './group-schedule';
import GroupStudents from './group-students';
import { CommunicationApi } from '../communication/communication-api';

@Component({
  imports: [
    Breadcrumbs,
    Card,
    Button,
    Loader,
    GroupStudents,
    GroupCourses,
    GroupSchedule,
    GroupHabits,
    GroupHome,
    UiTab,
    UiTabContent,
    UiTabList,
    UiTabPanel,
    UiTabs,
    Icon,
  ],
  template: `
    @let group = groupResource.value();
    @if (groupResource.isLoading()) {
      <lib-loader />
    } @else {
      @if (group && group.id) {
        <ui-breadcrumbs
          [items]="[{ label: 'Inicio', link: '/' }, { label: 'Grupos', link: '/groups' }, { label: group.name }]"
        />
        <header class="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center gap-3">
              <h1 class="font-display text-[32px] leading-[38px] font-bold tracking-tight text-ink-strong">
                {{ group.name }}
              </h1>
              @if (planLabel()) {
                <span class="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink">{{
                  planLabel()
                }}</span>
              }
            </div>
            <div class="flex flex-wrap gap-4 text-sm text-ink-muted">
              <span class="flex items-center gap-1.5">
                <ui-icon name="user" class="text-base" />
                Consejero:
                <strong class="font-semibold text-ink-strong">{{ tutorName() }}</strong>
              </span>
              <span class="flex items-center gap-1.5">
                <ui-icon name="users" class="text-base" />
                {{ studentCount() }} {{ studentCount() === 1 ? 'estudiante' : 'estudiantes' }}
              </span>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button uiButton type="button" (click)="tab.set('estudiantes')">Estudiantes</button>
            @if (canOpenChannel()) {
              <button
                uiButton
                variant="primary"
                type="button"
                [loading]="openingChannel()"
                [disabled]="openingChannel()"
                (click)="openChannel()"
              >
                @if (!openingChannel()) {
                  <ui-icon name="message-circle" class="text-lg" />
                }
                Mensaje al grupo
              </button>
            }
          </div>
        </header>

        <div uiTabs class="mt-4 flex flex-col gap-4">
          <div uiTabList [(selectedTab)]="tab" aria-label="Secciones del grupo">
            <button uiTab value="inicio">
              <ui-icon name="house" class="text-xl" />
              Inicio
            </button>
            <button uiTab value="estudiantes">
              <ui-icon name="users" class="text-xl" />
              Estudiantes
            </button>
            <button uiTab value="cursos">
              <ui-icon name="book-open" class="text-xl" />
              Cursos
            </button>
            <button uiTab value="horario">
              <ui-icon name="calendar-days" class="text-xl" />
              Horario
            </button>
            @if (canManageHabits()) {
              <button uiTab value="habitos">
                <ui-icon name="brain" class="text-xl" />
                Hábitos y actitudes
              </button>
            }
          </div>
          <div uiTabPanel value="inicio">
            <ng-template uiTabContent>
              <app-group-home [groupId]="id()" [schoolId]="group.schoolId" />
            </ng-template>
          </div>
          <div uiTabPanel uiCard value="estudiantes" class="p-6">
            <ng-template uiTabContent>
              <app-group-students [students]="$any(group.students ?? [])" />
            </ng-template>
          </div>
          <div uiTabPanel uiCard value="cursos" class="p-6">
            <ng-template uiTabContent>
              <app-group-courses [courses]="$any(group.courses ?? [])" />
            </ng-template>
          </div>
          <div uiTabPanel uiCard value="horario" class="p-6">
            <ng-template uiTabContent>
              <app-group-schedule [id]="id()" [groupName]="group.name" />
            </ng-template>
          </div>
          @if (canManageHabits()) {
            <div uiTabPanel uiCard value="habitos" class="p-6">
              <ng-template uiTabContent>
                <app-group-habits [groupId]="id()" [students]="$any(group.students ?? [])" />
              </ng-template>
            </div>
          }
        </div>
      } @else {
        <div>No group found</div>
      }
    }
  `,
})
export default class Group {
  /** Selected section; the tab list and panels follow it. */
  readonly tab = signal('inicio');
  public id = input.required<string>();
  private router = inject(Router);
  private toast = inject(Toast);
  private auth = inject(Auth);
  private communication = inject(CommunicationApi);
  openingChannel = signal(false);

  /** BR-COM-003.2: admins, and teachers of a course in the group's plan (the API decides which). */
  canOpenChannel() {
    if (!this.auth.hasPermission('COMMUNICATION_CHANNELS')) return false;
    return this.auth.isAdmin() || this.auth.isTeacher();
  }

  /** COM-003: the group's channel, or the create form set to it. */
  async openChannel() {
    this.openingChannel.set(true);
    try {
      const id = await this.communication.managedChannelFor('CLASS_GROUP', this.id());
      if (id) this.router.navigate(['/communication/channels', id]);
      else
        this.router.navigate(['/communication/channels/new'], {
          queryParams: { scope: 'CLASS_GROUP', targetId: this.id() },
        });
    } catch {
      this.toast.showError('No se pudo abrir el canal');
    } finally {
      this.openingChannel.set(false);
    }
  }

  // Check if current user can manage habits for this group
  public canManageHabits = computed(() => {
    const user = this.auth.user();
    const group = this.groupResource.value();

    if (!user || !group) return false;

    // Allow admins
    if (this.auth.isAdmin()) return true;

    // Allow if user is the teacher of this group
    return group.teacher?.user?.id === user.id;
  });

  /** "Premedia · Plan Básico General" */
  protected readonly planLabel = computed(() => {
    const plan = this.groupResource.value()?.studyPlan;
    return [plan?.degree?.name, plan?.name].filter(Boolean).join(' · ');
  });

  /** The group's counselor (consejero): the teacher assigned to it. */
  protected readonly tutorName = computed(() => {
    const t = this.groupResource.value()?.teacher;
    if (!t) return 'Sin asignar';
    return t.user?.name || [t.firstName, t.fatherName].filter(Boolean).join(' ') || 'Sin asignar';
  });

  protected readonly studentCount = computed(() => this.groupResource.value()?.students?.length ?? 0);

  public groupResource = httpResource<ClassGroupDetail | null>(() =>
    isValidId(this.id()) ? `/api/v1/class-groups/${this.id()}` : undefined,
  );
}

type ClassGroupDetail = {
  id: string;
  name: string;
  schoolId?: string;
  studyPlan?: { name?: string; degree?: { name?: string } };
  teacher?: {
    firstName?: string;
    fatherName?: string;
    user?: { id?: string; name?: string | null } | null;
  } | null;
  students?: unknown[];
  courses?: unknown[];
};
