import {
  Breadcrumbs,
  Button,
  Card,
  courseColorVar,
  CourseCover,
  EmptyState,
  Icon,
  Loader,
  Modal,
  Toast,
  UiTab,
  UiTabContent,
  UiTabList,
  UiTabPanel,
  UiTabs,
  Alert,
  UiSelect,
  UiRowAction,
  UiRowActions,
  Formats,
} from '#/ui';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import AssignmentForm from '../assignments/assignment-form';
import CourseAttendance from '../attendance/course-attendance';
import Auth from '../auth/auth';
import { isValidId } from '../core/validators';
import { ASSIGNMENTS_TEXTS } from '../assignments/i18n/assignments.texts';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { TranslatedTitleStrategy } from '../core/title.strategy';
import { COURSE_TEXTS } from './i18n/course.texts';
import GradebookGrid from '../gradebook/gradebook-grid';
import { ParentContext } from '../parent/parent-context.service';
import CourseAssignments from './course-assignments';
import CourseCalendarDialog from './course-calendar-dialog';
import CourseCustomizeDialog from './course-customize-dialog';
import CourseRosterDialog from './course-roster-dialog';
import { CourseAssignmentsList } from './course-assignments-list';
import CourseFiles from './course-files';
import CourseGradeBuckets from './course-grade-buckets';
import { CourseGradesSummaryView } from './course-grades-summary';
import { CourseParticipants, CourseParticipantsList } from './course-participants';
import { CourseOverview } from './course-overview';
import { CourseChannelsList } from './course-channels-list';
import {
  askChannel,
  assignmentDueText,
  ChannelAssignment,
  channelKindText,
  ChannelViewer,
  CourseChannel,
  courseChannels,
  newCount,
  openChannelId,
  toAnswerTotal,
} from './course-channels';
import Channel from '../communication/channel';
import { CourseWork, WORK_ICONS, workType } from './course-work';
import { CourseQuizzes } from '../quizzes/course-quizzes';
import { CommunicationApi } from '../communication/communication-api';
import type { ChannelSummary } from '@/shared';

type CourseVm = {
  id: string;
  name: string;
  code: string;
  /** Resolved by the API: never null (ACA-001 BR .11). */
  color: string;
  subject?: { name?: string; icon?: string | null; area?: string | null } | null;
  teacher?: {
    id?: string;
    firstName?: string;
    fatherName?: string;
    name?: string;
    initials?: string;
    color?: string;
    user?: { id?: string; firstName?: string; lastName?: string; color?: string | null };
    userId?: string | null;
  } | null;
  studyPlan: { name?: string; gradeMetric: unknown };
  /** FR-ACA-001.3: presigned cover photo; null keeps the color cover. */
  coverUrl?: string | null;
  /** FR-ACA-001.3: the teacher's icon; null shows the subject's. */
  icon?: string | null;
  /** FR-ACA-001.3: the course's teacher or an admin may set color and cover. */
  canCustomize?: boolean;
  /** BR-ACA-001.3: who is looking; students and parents carry the student. */
  viewer?: { kind: 'STAFF' | 'HOMEROOM' | 'STUDENT' | 'PARENT'; student: { id: string; firstName: string } | null };
  /** The student's group (students and parents). */
  classGroup?: { id: string; name: string } | null;
  /** BR-ACA-001.9 for the student's group; null for staff. */
  schedule?: {
    days: string;
    place: string | null;
    times: string | null;
    /** The class days in week order and whether every slot is remote, to write them in the reader's language. */
    weekdays?: Weekday[];
    everyDay?: boolean;
    online?: boolean;
  } | null;
};

type Weekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

@Component({
  imports: [
    NgTemplateOutlet,
    Alert,
    UiSelect,
    EmptyState,
    UiTabs,
    UiTabList,
    UiTab,
    UiTabPanel,
    UiTabContent,
    Breadcrumbs,
    Card,
    CourseCover,
    Button,
    Loader,
    CourseAssignments,
    CourseAttendance,
    CourseFiles,
    CourseGradeBuckets,
    CourseQuizzes,
    GradebookGrid,
    CourseGradesSummaryView,
    CourseParticipantsList,
    CourseAssignmentsList,
    CourseOverview,
    CourseChannelsList,
    Channel,
    Icon,
    RouterLink,
    UiRowActions,
  ],
  template: ` @if (courseResource.isLoading()) {
      <lib-loader />
    }
    @if (courseResource.error()) {
      <!-- BR-ACA-001.3 -->
      <div class="mt-4">
        <lib-empty-state
          [title]="forbidden() ? t('page.forbidden') : t('page.loadFailed')"
          [description]="forbidden() ? t('page.forbiddenText') : t('page.tryLater')"
          icon="circle-alert"
        />
        <p class="mt-2 text-center"><a routerLink="/courses" class="link link-primary">{{ t('page.back') }}</a></p>
      </div>
    }
    @if (courseResource.hasValue() && courseResource.value()?.id) {
      @let course = transformedCourse()!;
      <div>
        <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('courses'), link: '/courses' }]" />
        <div uiTabs class="mt-4 flex flex-col gap-4">
          <!-- FR-ACA-001.10: the cover as a banner, then name, area, group, teacher, schedule and room. -->
          <section uiCard class="overflow-hidden" aria-labelledby="course-title">
            <ui-course-cover
              variant="banner"
              [color]="course.color"
              [icon]="course.icon ?? course.subject?.icon"
              [image]="course.coverUrl"
            >
              @if (course.canCustomize) {
                <button
                  uiButton
                  size="sm"
                  type="button"
                  class="absolute right-5 bottom-5 rounded-full border-0 bg-surface-1 text-ink-strong hover:bg-surface-2"
                  (click)="customize()"
                >
                  <ui-icon name="palette" />
                  {{ t('page.customize') }}
                </button>
              }
            </ui-course-cover>
            <div class="flex flex-wrap items-start justify-between gap-5 px-6 py-5 md:px-8">
              <div class="flex min-w-0 flex-col gap-2.5">
                <div class="flex flex-wrap items-center gap-3">
                  <span
                    class="course-color-dot inline-block size-3.5 shrink-0 rounded-full"
                    [style.background-color]="colorVar(course.color)"
                    aria-hidden="true"
                  ></span>
                  <h1 id="course-title" class="text-2xl font-bold text-ink-strong md:text-3xl">{{ course.name }}</h1>
                  @if (course.subject?.area) {
                    <span uiBadge>{{ course.subject?.area }}</span>
                  }
                  @if (course.classGroup) {
                    <span uiBadge>{{ course.classGroup.name }}</span>
                  } @else if (course.studyPlan.name) {
                    <span uiBadge>{{ course.studyPlan.name }}</span>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink">
                  @if (course.teacher) {
                    <span class="flex items-center gap-2">
                      <span class="avatar avatar-placeholder" aria-hidden="true">
                        <span class="w-7 rounded-full text-white" [style.background]="course.teacher.color">
                          <span class="text-xs">{{ course.teacher.initials }}</span>
                        </span>
                      </span>
                      @if (course.teacher.id && auth.hasPermission('VIEW_TEACHERS')) {
                        {{ t('page.teacher', { name: '' }) }}
                        <a class="link link-hover" [routerLink]="['/teachers', course.teacher.id]">{{ course.teacher.name }}</a>
                      } @else {
                        {{ t('page.teacher', { name: course.teacher.name ?? '' }) }}
                      }
                    </span>
                  } @else {
                    <span class="text-ink-subtle">{{ t('page.noTeacher') }}</span>
                  }
                  @if (course.schedule; as schedule) {
                    <span class="flex items-center gap-1.5">
                      <ui-icon name="calendar-days" class="text-base text-ink-muted" />
                      {{ scheduleDays(schedule) }}{{ schedule.times ? ' · ' + schedule.times : '' }}
                    </span>
                    @if (schedule.place) {
                      <span class="flex items-center gap-1.5">
                        <ui-icon name="map-pin" class="text-base text-ink-muted" />
                        {{ schedule.online ? t('schedule.online') : schedule.place }}
                      </span>
                    }
                  }
                  @if (!family()) {
                    <span class="text-ink-muted">{{ course.code }}</span>
                  }
                </div>
              </div>

              <!-- DSG-001.12: one primary, chosen by who is looking; the rest sit under "Más acciones". -->
              <div class="flex flex-wrap items-center gap-2" data-testid="course-header">
                @if (hasSecondaryActions()) {
                  <ui-row-actions
                    [actions]="secondaryActions()"
                    [triggerText]="t('page.moreActions')"
                    (action)="onMenuAction($event)"
                  />
                }
                @if (canAddAssignment()) {
                  <button uiButton variant="primary" type="button" (click)="addAssignment()">
                    <ui-icon name="clipboard-plus" />
                    {{ t('page.newAssignment') }}
                  </button>
                } @else if (ask(); as channel) {
                  <!-- FR-ACA-001.25: the course conversation, where the student replies under the latest post. -->
                  <button uiButton variant="primary" type="button" (click)="openInTab(channel.id)">
                    <ui-icon name="message-circle" />
                    {{ t('page.ask') }}
                  </button>
                }
              </div>
            </div>
            <!-- FR-ACA-001.11: the section tabs close the header, as in the design. -->
            <!-- Below sm a label wraps under its icon, which needs more than the tab's fixed height. -->
            <div
              uiTabList
              variant="line"
              [(selectedTab)]="tab"
              [attr.aria-label]="t('tab.label')"
              class="border-t border-line px-4 max-sm:[&_button]:h-auto max-sm:[&_button]:min-h-16 max-sm:[&_button]:content-center max-sm:[&_button]:py-2 md:px-6"
            >
              @if (family()) {
                <!-- FR-ACA-001.11: Resumen · Asignaciones · Calificaciones · Participantes · Recursos -->
                <button uiTab value="overview">
                  <ui-icon name="house" class="text-xl" />
                  {{ t('tab.overview') }}
                </button>
                <button uiTab value="work">
                  <ui-icon name="clipboard-list" class="text-xl" />
                  <span class="inline-flex items-center gap-1.5">
                    {{ t('tab.work') }}
                    @if (pending(); as count) {
                      <span uiBadge size="sm" tone="warning">
                        {{ count === 1 ? t('tab.onePending') : t('tab.manyPending', { count }) }}
                      </span>
                    }
                  </span>
                </button>
                <button uiTab value="grades">
                  <ui-icon name="star" class="text-xl" />
                  {{ t('tab.grades') }}
                </button>
                @if (showChannels()) {
                  <!-- FR-ACA-001.21 -->
                  <button uiTab value="channels">
                    <ui-icon name="message-circle" class="text-xl" />
                    <span class="inline-flex items-center gap-1.5">
                      {{ t('tab.channels') }}
                      @if (channelsUnread()) {
                        <span uiBadge tone="new" size="sm">{{ newCount(channelsUnread()) }}</span>
                      }
                    </span>
                  </button>
                }
                <button uiTab value="participants">
                  <ui-icon name="users" class="text-xl" />
                  <span class="inline-flex items-center gap-1.5">
                    {{ t('tab.participants') }}
                    @if (headCount()) {
                      <span class="text-xs text-ink-muted">· {{ headCount() }}</span>
                    }
                  </span>
                </button>
                <button uiTab value="files">
                  <ui-icon name="folder-heart" class="text-xl" />
                  {{ t('tab.resources') }}
                </button>
              } @else {
                <button uiTab value="grades">
                  <ui-icon name="star" class="text-xl" />
                  @if (auth.isTeacher() || auth.isAdmin()) {
                    {{ t('tab.gradebook') }}
                  } @else {
                    {{ t('tab.grades') }}
                  }
                </button>
                <button uiTab value="calendar">
                  <ui-icon name="calendar-days" class="text-xl" />
                  {{ t('tab.calendar') }}
                </button>
                @if (auth.isTeacher() || auth.isAdmin()) {
                  <button uiTab value="attendance">
                    <ui-icon name="user-check" class="text-xl" />
                    {{ t('tab.attendance') }}
                  </button>
                }
                @if (showChannels()) {
                  <!-- FR-ACA-001.27: managers post, see receipts and answer here. -->
                  <button uiTab value="channels">
                    <ui-icon name="message-circle" class="text-xl" />
                    <span class="inline-flex items-center gap-1.5">
                      {{ t('tab.channels') }}
                      @if (channelsToAnswer()) {
                        <!-- FR-ACA-001.28 -->
                        <span uiBadge tone="new" size="sm">{{ t('tab.toAnswer', { count: channelsToAnswer() }) }}</span>
                      }
                    </span>
                  </button>
                }
                <button uiTab value="participants">
                  <ui-icon name="users" class="text-xl" />
                  <span class="inline-flex items-center gap-1.5">
                    {{ t('tab.participants') }}
                    @if (headCount()) {
                      <span class="text-xs text-ink-muted">· {{ headCount() }}</span>
                    }
                  </span>
                </button>
                <button uiTab value="files">
                  <ui-icon name="folder-heart" class="text-xl" />
                  {{ t('tab.files') }}
                </button>
                @if (quizzes()) {
                  <button uiTab value="quizzes">
                    <ui-icon name="list-checks" class="text-xl" />
                    {{ t('tab.quizzes') }}
                  </button>
                }
                @if (auth.isTeacher() || auth.isAdmin()) {
                  <button uiTab value="weights">
                    <ui-icon name="scale" class="text-xl" />
                    {{ t('tab.weighting') }}
                  </button>
                }
              }
            </div>
          </section>
          @if (homeroom()) {
            <!-- FR-ACA-001.18, BR .16: read-only, one student of the homeroom group at a time. -->
            <div uiAlert tone="info" class="flex flex-wrap items-center justify-between gap-3">
              <span class="flex items-center gap-2">
                <ui-icon name="eye" />
                {{ t('page.homeroomView') }}
              </span>
              <label class="flex items-center gap-2 text-sm">
                {{ t('page.student') }}
                <select
                  uiSelect
                  size="sm"
                  [attr.aria-label]="t('page.groupStudent')"
                  [value]="homeroomStudentId() ?? ''"
                  (change)="homeroomStudentId.set($any($event.target).value)"
                >
                  @for (s of members()?.students ?? []; track s.id) {
                    <option [value]="s.id" [selected]="s.id === homeroomStudentId()">{{ s.name }}</option>
                  }
                </select>
              </label>
            </div>
          }
          @if (family()) {
            <div uiTabPanel uiCard value="overview" class="p-6">
              <ng-template uiTabContent>
                @if (studentWork(); as w) {
                  <app-course-overview
                    [work]="w"
                    [teacher]="$any(course.teacher) ?? null"
                    [linkable]="!homeroom()"
                    (seeAll)="tab.set('work')"
                  >
                    <app-course-grades-summary [courseId]="id()" [studentId]="viewedStudentId()" [compact]="true" />
                    @if (showChannels() && (channelsRes.error() || hasOpenChannels())) {
                      <!-- FR-ACA-001.22: hidden when the course has no open channels. -->
                      <section courseOverviewAside aria-labelledby="overview-channels">
                        <div class="mb-2 flex items-center justify-between">
                          <h3 id="overview-channels" class="text-sm font-semibold text-ink-strong">{{ t('tab.channels') }}</h3>
                          <button type="button" class="link link-primary text-sm" (click)="tab.set('channels')">
                            {{ t('channel.viewAll') }}
                          </button>
                        </div>
                        <app-course-channels-list
                          [channels]="channels()"
                          [error]="!!channelsRes.error()"
                          [compact]="true"
                          (retry)="channelsRes.reload()"
                          (choose)="openInTab($event)"
                        />
                      </section>
                    }
                  </app-course-overview>
                } @else if (work.error()) {
                  <ng-container *ngTemplateOutlet="workFailed" />
                }
              </ng-template>
            </div>
            <div uiTabPanel uiCard value="work" class="p-6">
              <ng-template uiTabContent>
                @if (studentWork(); as w) {
                  <app-course-assignments-list [work]="w" [linkable]="!homeroom()" />
                } @else if (work.error()) {
                  <ng-container *ngTemplateOutlet="workFailed" />
                }
              </ng-template>
            </div>
          }

          @if (showChannels()) {
            <div uiTabPanel uiCard value="channels" class="p-6">
              <ng-template uiTabContent>
                <!-- FR-ACA-001.26, .27: the list, and the chosen channel beside it; stacked on a phone. -->
                <div class="grid gap-6 md:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
                  <div class="md:block" [class.hidden]="phoneShowsChannel()">
                    @if (channelsViewer() === 'MANAGER') {
                      <button
                        uiButton
                        variant="secondary"
                        size="sm"
                        type="button"
                        class="mb-3 w-full"
                        (click)="newCourseChannel()"
                      >
                        <ui-icon name="plus" />
                        {{ t('channel.newForCourse') }}
                      </button>
                    }
                    <app-course-channels-list
                      [channels]="channels()"
                      [loading]="channelsRes.isLoading()"
                      [error]="!!channelsRes.error()"
                      [selectedId]="shownChannelId()"
                      [emptyDescription]="
                        channelsViewer() === 'MANAGER' ? t('channel.emptyManager') : t('channel.emptyMember')
                      "
                      (retry)="channelsRes.reload()"
                      (choose)="openInTab($event)"
                    />
                  </div>
                  <div class="min-w-0 md:block" [class.hidden]="!phoneShowsChannel()">
                    @if (shownChannelId(); as channelId) {
                      <button
                        uiButton
                        variant="ghost"
                        size="sm"
                        type="button"
                        class="mb-3 md:hidden"
                        (click)="phoneShowsChannel.set(false)"
                      >
                        <ui-icon name="arrow-left" />
                        {{ t('channel.back') }}
                      </button>
                      @if (shownAssignment(); as assignment) {
                        <!-- FR-ACA-001.29: the Q&A channel's assignment, above its posts. -->
                        <div
                          class="mb-4 flex flex-wrap items-center gap-3 rounded-box border border-line bg-surface-1 p-4"
                        >
                          <ui-icon [name]="kindIcon(assignment.type)" class="text-2xl text-primary" />
                          <div class="min-w-0 flex-1">
                            <p class="font-semibold text-ink-strong">{{ assignment.title }}</p>
                            <p class="text-sm text-ink-muted">
                              {{ kind(assignment.type) }} · {{ dueText(assignment.dates) }}
                            </p>
                            <p class="text-xs text-ink-muted">{{ shownKind() }}</p>
                          </div>
                          <a uiButton variant="ghost" size="sm" [routerLink]="['/assignments', assignment.id]">
                            {{ t('channel.viewAssignment') }}
                          </a>
                        </div>
                      }
                      <app-channel
                        [id]="channelId"
                        [embedded]="true"
                        (read)="channelsRes.reload()"
                        (changed)="channelsRes.reload()"
                      />
                    } @else if (channels().length) {
                      <lib-empty-state
                        [title]="
                          channelsViewer() === 'MANAGER'
                            ? t('channel.chooseManager')
                            : t('channel.chooseMember')
                        "
                        [description]="t('channel.chooseText')"
                        icon="message-circle"
                      />
                    }
                  </div>
                </div>
              </ng-template>
            </div>
          }

          <div uiTabPanel uiCard value="grades" class="p-6">
            <ng-template uiTabContent>
              @if (staff()) {
                <app-gradebook-grid [courseId]="id()" />
              }
              @if (family()) {
                <app-course-grades-summary [courseId]="id()" [studentId]="viewedStudentId()" />
              }
            </ng-template>
          </div>
          @if (!family()) {
            <!-- Families open the calendar from the header (a panel without its tab would show under every tab). -->
            <div uiTabPanel uiCard value="calendar" class="p-6">
              <ng-template uiTabContent>
                <app-course-assignments [courseId]="id()" (reload)="courseResource.reload()" />
              </ng-template>
            </div>
          }
          @if (staff()) {
            <div uiTabPanel uiCard value="attendance" class="p-6">
              <ng-template uiTabContent><app-course-attendance [courseId]="id()" /></ng-template>
            </div>
          }
          <div uiTabPanel uiCard value="participants" class="p-6">
            <ng-template uiTabContent>
              @if (auth.hasPermission('MANAGE_COURSES')) {
                <!-- FR-ACA-001.19: admins add and remove students (electives, exemptions). -->
                <div class="mb-4 flex justify-end">
                  <button uiButton variant="secondary" size="sm" type="button" (click)="manageRoster()">
                    <ui-icon name="user-cog" />
                      {{ t('page.manageStudents') }}
                  </button>
                </div>
              }
              @if (members(); as p) {
                <app-course-participants [data]="p" />
              } @else if (participants.error()) {
                <div uiAlert tone="danger" role="alert">
                  <span class="flex-1">{{ t('page.participantsFailed') }}</span>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="participants.reload()">
                    {{ t('retry') }}
                  </button>
                </div>
              }
            </ng-template>
          </div>
          <div uiTabPanel uiCard value="files" class="p-6">
            <ng-template uiTabContent><app-course-files [courseId]="id()" [readOnly]="homeroom()" /></ng-template>
          </div>
          @if (quizzes()) {
            <!-- No card: the table is one. -->
            <div uiTabPanel value="quizzes">
              <ng-template uiTabContent><app-course-quizzes [courseId]="id()" /></ng-template>
            </div>
          }
          @if (staff()) {
            <div uiTabPanel uiCard value="weights" class="p-6">
              <ng-template uiTabContent><app-course-grade-buckets [courseId]="id()" /></ng-template>
            </div>
          }
        </div>
      </div>
    } @else if (!courseResource.isLoading() && !courseResource.error()) {
      <div>{{ t('page.notFound') }}</div>
    }

    <ng-template #workFailed>
      <div uiAlert tone="danger" role="alert">
        <span class="flex-1">{{ t('page.workFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="work.reload()">{{ t('retry') }}</button>
      </div>
    </ng-template>`,
})
export default class Course {
  protected readonly formats = inject(Formats);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(COURSE_TEXTS);
  readonly #kinds = this.#i18n.area(ASSIGNMENTS_TEXTS);
  public id = input.required<string>();
  /** FR-ACA-001.26: `?canal=<id>`, the channel open in the Canales tab. */
  readonly canal = input<string>();
  /** `?section=weights` or `quizzes`: a link to one of the staff's tabs. */
  readonly section = input<string>();
  public auth = inject(Auth);
  private modal = inject(Modal);
  private router = inject(Router);
  #route = inject(ActivatedRoute);
  private toast = inject(Toast);
  protected readonly colorVar = courseColorVar;
  #ctx = inject(ParentContext);

  protected readonly viewerKind = computed(() => this.courseResource.value()?.viewer?.kind);
  /** The course's teacher or an admin: the only viewers with write actions (BR-ACA-001.3). */
  protected readonly staff = computed(() => this.viewerKind() === 'STAFF');
  /** A homeroom teacher's read-only view of a colleague's course (FR-ACA-001.18, BR .16). */
  protected readonly homeroom = computed(() => this.viewerKind() === 'HOMEROOM');
  /**
   * BR-ACA-001.3: students and parents get the family view of the page (FR-ACA-001.11); so does a
   * homeroom teacher, read-only, for one student of their group at a time (BR .16).
   */
  protected readonly family = computed(() => {
    const kind = this.viewerKind();
    return kind === 'STUDENT' || kind === 'PARENT' || kind === 'HOMEROOM';
  });
  /** BR .16: the homeroom teacher's chosen student; starts on the one the API picked. */
  protected readonly homeroomStudentId = linkedSignal(() =>
    this.homeroom() ? (this.courseResource.value()?.viewer?.student?.id ?? null) : null,
  );
  /** Whose work and grades the family view shows: a parent's child, a homeroom teacher's pick, else the caller. */
  protected readonly viewedStudentId = computed(() => {
    const viewer = this.courseResource.value()?.viewer;
    if (viewer?.kind === 'HOMEROOM') return this.homeroomStudentId();
    return viewer?.kind === 'PARENT' ? (viewer.student?.id ?? null) : null;
  });
  /** FR-ACA-004.20: the course's quizzes, for who manages them. */
  protected readonly quizzes = computed(() => this.staff() && this.auth.hasPermission('MANAGE_QUIZZES'));
  /** The tab the address asks for, when the viewer has it. */
  readonly #linked = computed(() => {
    const section = this.section();
    if (section === 'weights') return this.family() ? null : section;
    return section === 'quizzes' && this.quizzes() ? section : null;
  });
  /** Selected section; the tab list and panels follow it. Families start on Resumen. */
  readonly tab = linkedSignal<{ family: boolean; canal: boolean; linked: string | null }, string>({
    source: () => ({ family: this.family(), canal: !!this.canal() && this.showChannels(), linked: this.#linked() }),
    // FR-ACA-001.26, .27: a `?canal=` link opens on the Canales tab.
    computation: ({ family, canal, linked }) => (canal ? 'channels' : (linked ?? (family ? 'overview' : 'grades'))),
  });

  protected readonly forbidden = computed(() => {
    const error = this.courseResource.error();
    return error instanceof HttpErrorResponse && error.status === 403;
  });

  /** FR-ACA-001.15: teachers and students; the tab shows the head count (FR .11). */
  public participants = httpResource<CourseParticipants>(() => {
    const course = this.courseResource.value();
    if (!course?.id) return undefined;
    const studentId = course.viewer?.kind === 'PARENT' ? course.viewer.student?.id : undefined;
    const params: Record<string, string> = studentId ? { studentId } : {};
    return { url: `/api/v1/courses/${course.id}/participants`, params };
  });

  /** FR-ACA-001.12, .13: the student's work in this course. */
  public work = httpResource<CourseWork>(() => {
    if (!this.family()) return undefined;
    const studentId = this.viewedStudentId();
    const params: Record<string, string> = studentId ? { studentId } : {};
    return { url: `/api/v1/courses/${this.id()}/work`, params };
  });
  private communication = inject(CommunicationApi);

  /**
   * FR-ACA-001.21, .22, .27: students and parents read the course's channels from COM-003, and its
   * teacher or an admin manage them in the same tab. A homeroom teacher is neither manager nor member
   * (BR-ACA-001.19); without COMMUNICATION_VIEW nothing is requested (BR .17).
   */
  protected readonly channelsViewer = computed<ChannelViewer | null>(() => {
    if (!this.auth.hasPermission('COMMUNICATION_VIEW')) return null;
    const kind = this.viewerKind();
    if (kind === 'STUDENT' || kind === 'PARENT') return kind;
    // FR-ACA-001.27: the course's teacher or an admin, who manage its channels (BR-COM-003.3).
    return this.canOpenChannel() ? 'MANAGER' : null;
  });
  protected readonly showChannels = computed(() => !!this.channelsViewer());
  protected readonly channelsRes = httpResource<ChannelSummary[]>(() =>
    this.showChannels() ? '/api/v1/communication/channels' : undefined,
  );
  protected readonly channels = computed(() => {
    const viewer = this.channelsViewer();
    // value() throws while the resource is in error (BR-ACA-001.17's inline error must still render).
    const list = this.channelsRes.hasValue() ? this.channelsRes.value() : [];
    return viewer ? courseChannels(list, this.id(), viewer) : [];
  });
  /** DSG-001.12: staff who manage assignments get "Nueva asignación" as the header's primary action. */
  protected readonly canAddAssignment = computed(() => this.staff() && this.auth.hasPermission('MANAGE_ASSIGNMENTS'));
  /** Everything but the primary action, under "Más acciones"; each keeps its own visibility rule. */
  protected readonly secondaryActions = computed<UiRowAction[]>(() => [
    { id: 'calendar', label: this.t('page.viewCalendar'), icon: 'calendar-days', hidden: !this.family() },
    {
      id: 'channel',
      label: this.t('page.channel'),
      icon: 'megaphone',
      // Without COMMUNICATION_VIEW managers keep the Canal action (BR-ACA-001.19).
      hidden: !(this.canOpenChannel() && !this.showChannels()),
      disabled: this.openingChannel(),
    },
  ]);
  protected readonly hasSecondaryActions = computed(() => this.secondaryActions().some((a) => !a.hidden));
  protected onMenuAction(id: string) {
    if (id === 'calendar') this.openCalendar();
    else if (id === 'channel') void this.openChannel();
  }
  /** FR-ACA-001.25: students only; hidden without an open course conversation. */
  protected readonly ask = computed(() => (this.viewerKind() === 'STUDENT' ? askChannel(this.channels()) : null));
  protected readonly hasOpenChannels = computed(() => this.channels().some((c) => !c.archived));
  /** The tab's count: unread posts in the course's open channels. */
  protected readonly channelsUnread = computed(() =>
    this.channels().reduce((sum, c) => sum + (c.archived ? 0 : c.unread), 0),
  );
  protected readonly newCount = (n: number) => newCount(n, this.t);
  /** FR-ACA-001.28: managers' "por responder" across the course's open channels. */
  protected readonly channelsToAnswer = computed(() =>
    this.channelsViewer() === 'MANAGER' ? toAnswerTotal(this.channels()) : 0,
  );

  /** FR-ACA-001.26: the channel open beside the list; only one of the course's, never by itself. */
  protected readonly shownChannelId = computed(() => openChannelId(this.channels(), this.canal()));
  /** FR-ACA-001.29: the open channel, and its assignment when it is an assignment's Q&A channel. */
  protected readonly shownChannel = computed(() => this.channels().find((c) => c.id === this.shownChannelId()) ?? null);
  protected readonly assignmentRes = httpResource<ChannelAssignment>(() => {
    const channel = this.shownChannel();
    return channel?.scope === 'ASSIGNMENT' && channel.assignmentId
      ? `/api/v1/assignments/${channel.assignmentId}`
      : undefined;
  });
  protected readonly shownAssignment = computed(() =>
    this.shownChannel()?.scope === 'ASSIGNMENT' && this.assignmentRes.hasValue() ? this.assignmentRes.value() : null,
  );
  protected readonly dueText = (dates: ChannelAssignment['dates']) =>
    assignmentDueText(dates, this.formats.current(), this.t);
  protected readonly kind = (type: string) => this.#kinds(`type.${workType(type)}`);
  protected readonly kindIcon = (type: string) => WORK_ICONS[workType(type)];
  protected readonly shownKind = computed(() => {
    const channel: CourseChannel | null = this.shownChannel();
    return channel ? channelKindText(channel, this.t, this.formats.current()) : '';
  });
  /** On a phone the open channel replaces the list until "Volver a canales". */
  protected readonly phoneShowsChannel = linkedSignal(() => !!this.canal());

  /** FR-ACA-001.26: open a channel inside the Canales tab and keep it in the URL. */
  protected openInTab(channelId: string) {
    this.tab.set('channels');
    this.phoneShowsChannel.set(true);
    void this.router.navigate([], {
      relativeTo: this.#route,
      queryParams: { canal: channelId },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  openingChannel = signal(false);
  /** The loaded lists; `value()` throws after a failed request, which would stop the page being drawn. */
  protected readonly members = computed(() => loaded(this.participants));
  protected readonly headCount = computed(() => this.members()?.count ?? 0);
  protected readonly studentWork = computed(() => loaded(this.work));
  protected readonly pending = computed(() => this.studentWork()?.pending ?? 0);

  /** "Lun, Mié, Vie" or "Todos los días" in the reader's language. */
  protected scheduleDays(schedule: NonNullable<CourseVm['schedule']>): string {
    if (!schedule.weekdays) return schedule.days;
    if (schedule.everyDay) return this.t('schedule.everyDay');
    return schedule.weekdays.map((day) => this.t(`schedule.${day}`)).join(', ');
  }

  /** FR-ACA-001.27: the channel form, already set to this course (COM-003 §7). */
  protected newCourseChannel() {
    void this.router.navigate(['/communication/channels/new'], {
      queryParams: { scope: 'COURSE', targetId: this.id() },
    });
  }

  /** BR-COM-003.2: the course's teacher or an admin manages its channel. */
  canOpenChannel() {
    // BR-ACA-001.16: a homeroom teacher's view has no write actions.
    if (!this.staff()) return false;
    if (!this.auth.hasPermission('COMMUNICATION_CHANNELS')) return false;
    const course = this.courseResource.value() as {
      teacher?: { user?: { id?: string }; userId?: string | null };
    } | null;
    if (!course) return false;
    return this.auth.isAdmin() || course.teacher?.user?.id === this.auth.user()?.id;
  }

  /** COM-003: the course's channel, or the create form set to it. */
  async openChannel() {
    if (this.openingChannel()) return;
    this.openingChannel.set(true);
    try {
      const id = await this.communication.managedChannelFor('COURSE', this.id());
      if (id) this.router.navigate(['/communication/channels', id]);
      else
        this.router.navigate(['/communication/channels/new'], {
          queryParams: { scope: 'COURSE', targetId: this.id() },
        });
    } catch {
      this.toast.showError(this.t('page.channelFailed'));
    } finally {
      this.openingChannel.set(false);
    }
  }
  public courseResource = httpResource<CourseVm>(() => {
    const id = this.id();
    if (!isValidId(id)) {
      return undefined;
    }
    // Parents see the course for the child chosen in the shared switcher (BR-ACA-001.2).
    const childId = this.auth.isParent() ? this.#ctx.selectedChild()?.studentId : undefined;
    const params: Record<string, string> = childId ? { studentId: childId } : {};
    return { url: `/api/v1/courses/${id}`, params };
  });

  public transformedCourse = computed(() => {
    const c = this.courseResource.value();
    if (!c?.id) return c;

    const t = c.teacher;
    if (t) {
      const color = t.user?.color ?? 'var(--ui-ink-subtle)';
      const fn = t.user?.firstName ?? t.firstName ?? '';
      const ln = t.user?.lastName ?? t.fatherName ?? '';
      const name = `${fn} ${ln}`.trim();
      const initials = `${(fn || '?').charAt(0)}${(ln || '?').charAt(0)}`.toUpperCase();
      return { ...c, teacher: { ...t, name, initials, color } };
    }
    return c;
  });

  constructor() {
    // The tab takes the course's name, which is the school's.
    inject(TranslatedTitleStrategy).titleScreen(
      computed(() => (this.courseResource.hasValue() ? (this.courseResource.value()?.name ?? null) : null)),
    );
  }

  /** FR-ACA-001.3: color and cover, for the course's teacher or an admin. */
  public customize() {
    const course = this.courseResource.value();
    if (!course) return;
    this.modal
      .open<boolean, CourseCustomizeDialog>(CourseCustomizeDialog, {
        title: () => this.t('page.customizeTitle'),
        size: 'medium',
        data: {
          courseId: course.id,
          color: course.color,
          icon: course.icon ?? null,
          subjectIcon: course.subject?.icon ?? null,
          coverUrl: course.coverUrl ?? null,
        },
      })
      .closed.subscribe((changed) => {
        if (changed) this.courseResource.reload();
      });
  }

  /** FR-ACA-001.19: an admin adds or removes students on this course. */
  public manageRoster() {
    this.modal
      .open<boolean, CourseRosterDialog>(CourseRosterDialog, {
        title: () => this.t('page.rosterTitle'),
        size: 'large',
        data: { courseId: this.id() },
      })
      .closed.subscribe((changed) => {
        if (changed) this.participants.reload();
      });
  }

  /** FR-ACA-001.10: "Ver calendario" for students and parents. */
  public openCalendar() {
    this.modal.open(CourseCalendarDialog, {
      title: () => this.t('page.calendarTitle'),
      size: 'large',
      data: { courseId: this.id(), linkable: !this.homeroom() },
    });
  }

  public addAssignment() {
    this.modal.open(AssignmentForm, {
      title: () => this.t('page.newAssignment'),
      size: 'large',
      data: {
        courseId: this.id(),
      },
    });
  }
}
