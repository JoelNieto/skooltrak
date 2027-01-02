import {
  Alert,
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
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { TranslatedTitleStrategy } from '../core/title.strategy';
import { isValidId } from '../core/validators';
import GroupCourses from './group-courses';
import GroupHabits from './group-habits';
import GroupHome from './group-home';
import GroupStudents from './group-students';
import { GROUPS_TEXTS } from './i18n/groups.texts';
import { CommunicationApi } from '../communication/communication-api';

@Component({
  imports: [
    Alert,
    Breadcrumbs,
    Card,
    Button,
    Loader,
    GroupStudents,
    GroupCourses,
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
    @let group = data();
    @if (groupResource.isLoading()) {
      <lib-loader />
    } @else {
      @if (group && group.id) {
        <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('title'), link: '/groups' }]" />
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
                {{ t('page.tutor') }}
                <strong class="font-semibold text-ink-strong">{{ tutorName() }}</strong>
              </span>
              <span class="flex items-center gap-1.5">
                <ui-icon name="users" class="text-base" />
                {{ t(studentCount() === 1 ? 'page.student' : 'page.students', { count: studentCount() }) }}
              </span>
            </div>
          </div>
          <div class="flex flex-wrap gap-2" data-testid="group-header">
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
                {{ t('page.message') }}
              </button>
            }
          </div>
        </header>

        <div uiTabs class="mt-4 flex flex-col gap-4">
          <div uiTabList [(selectedTab)]="tab" class="max-w-full flex-nowrap overflow-x-auto" [attr.aria-label]="t('page.sections')">
            <button uiTab value="inicio" class="shrink-0 flex-nowrap gap-1.5 whitespace-nowrap">
              <ui-icon name="house" class="text-xl" />
              {{ t('page.tabs.home') }}
            </button>
            <button uiTab value="estudiantes" class="shrink-0 flex-nowrap gap-1.5 whitespace-nowrap">
              <ui-icon name="users" class="text-xl" />
              {{ t('page.tabs.students') }}
            </button>
            <button uiTab value="cursos" class="shrink-0 flex-nowrap gap-1.5 whitespace-nowrap">
              <ui-icon name="book-open" class="text-xl" />
              {{ t('page.tabs.courses') }}
            </button>
            @if (canManageHabits()) {
              <button uiTab value="habitos" class="shrink-0 flex-nowrap gap-1.5 whitespace-nowrap">
                <ui-icon name="brain" class="text-xl" />
                {{ t('page.tabs.habits') }}
              </button>
            }
          </div>
          <div uiTabPanel value="inicio">
            <ng-template uiTabContent>
              <app-group-home [groupId]="id()" [groupName]="group.name" [schoolId]="group.schoolId" />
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
          @if (canManageHabits()) {
            <div uiTabPanel uiCard value="habitos" class="p-6">
              <ng-template uiTabContent>
                <app-group-habits [groupId]="id()" [students]="$any(group.students ?? [])" />
              </ng-template>
            </div>
          }
        </div>
      } @else if (failed()) {
        <div uiAlert tone="danger" role="alert">
          <span>{{ t('page.loadFailed') }}</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="groupResource.reload()">
            {{ t('retry') }}
          </button>
        </div>
      } @else {
        <p class="text-ink-muted">{{ t('page.notFound') }}</p>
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
  protected readonly t = inject(I18n).area(GROUPS_TEXTS);
  openingChannel = signal(false);

  constructor() {
    // The tab takes the group's name, which is the school's.
    inject(TranslatedTitleStrategy).titleScreen(computed(() => this.data()?.name ?? null));
  }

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
      this.toast.showError(this.t('page.channelFailed'));
    } finally {
      this.openingChannel.set(false);
    }
  }

  // Check if current user can manage habits for this group
  public canManageHabits = computed(() => {
    const user = this.auth.user();
    const group = this.data();

    if (!user || !group) return false;

    // Allow admins
    if (this.auth.isAdmin()) return true;

    // Allow if user is the teacher of this group
    return group.teacher?.user?.id === user.id;
  });

  /** "Premedia · Plan Básico General" */
  protected readonly planLabel = computed(() => {
    const plan = this.data()?.studyPlan;
    return [plan?.degree?.name, plan?.name].filter(Boolean).join(' · ');
  });

  /** The group's counselor (consejero): the teacher assigned to it. */
  protected readonly tutorName = computed(() => {
    const teacher = this.data()?.teacher;
    const name = teacher?.user?.name || [teacher?.firstName, teacher?.fatherName].filter(Boolean).join(' ');
    return name || this.t('page.unassigned');
  });

  protected readonly studentCount = computed(() => this.data()?.students?.length ?? 0);

  public groupResource = httpResource<ClassGroupDetail | null>(() =>
    isValidId(this.id()) ? `/api/v1/class-groups/${this.id()}` : undefined,
  );

  protected readonly data = computed(() => loaded(this.groupResource));

  /** A load that may work if asked again; a refusal or a missing group reads as not found. */
  protected readonly failed = computed(() => {
    const status = (this.groupResource.error() as { status?: number } | undefined)?.status;
    return this.groupResource.status() === 'error' && !(status && status >= 400 && status < 500);
  });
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
