import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  courseColorVar,
  EditorViewer,
  EmptyState,
  Error as ErrorComponent,
  Icon,
  Loader,
  Toast,
  Formats,
} from '#/ui';
import { resolveCourseColor } from '@/shared';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import Auth from '../auth/auth';
import Store from '../core/store';
import { isValidId } from '../core/validators';
import { loadErrorText } from '../core/load-error-text';
import { OwnTeacher } from '../core/own-teacher';
import { I18n } from '../core/i18n/i18n';
import { ASSIGNMENTS_TEXTS } from './i18n/assignments.texts';
import { KEY_PATTERN } from './assignment-key';
import { assignmentTypeInfo, dueParts, dueState } from './assignment-meta';
import AssignmentSubmissionForm from './assignment-submission-form';
import AssignmentSubmissionsList from './assignment-submissions-list';

type AssignmentDetail = {
  id: string;
  /** ACA-003: short stable key such as `MAT7-12`. */
  key: string;
  title: string;
  details: string;
  type: string;
  date: string;
  requireSubmission: boolean;
  course: { id: string; name: string; color?: string | null; teacherId?: string | null };
  teacher?: { firstName?: string; fatherName?: string; userId?: string | null } | null;
  dates?: { id: string; date: string; classGroup: { id: string; name: string } }[];
  channel?: { id: string; closesAt: string | null; archivedAt: string | null } | null;
};

@Component({
  imports: [
    Breadcrumbs,
    Badge,
    Button,
    Card,
    CardBody,
    RouterLink,
    Loader,
    EditorViewer,
    EmptyState,
    ErrorComponent,
    AssignmentSubmissionForm,
    AssignmentSubmissionsList,
    Icon,
  ],
  template: `
    @defer {
      @if (vm(); as vm) {
        @let assignment = vm.assignment;
        <ui-breadcrumbs
          [items]="[
            { label: t('home'), link: '/' },
            { label: t('title'), link: '/assignments' },
          ]"
        />

        <!-- Header: course colour, type, title, teacher and the next due date at a glance. -->
        <section uiCard class="mt-4 overflow-hidden" aria-labelledby="assignment-title">
          <div class="h-2" [style.background-color]="vm.color" aria-hidden="true"></div>
          <div class="flex flex-col gap-5 px-6 py-5 md:flex-row md:items-start md:justify-between md:px-8">
            <div class="flex min-w-0 gap-4">
              <span
                class="hidden size-14 shrink-0 items-center justify-center rounded-2xl text-2xl text-white sm:flex"
                [style.background-color]="vm.color"
                aria-hidden="true"
              >
                <ui-icon [name]="vm.type.icon" />
              </span>
              <div class="flex min-w-0 flex-col gap-2">
                <div class="flex flex-wrap items-center gap-2 text-sm">
                  <span class="font-semibold text-ink-muted">{{ vm.type.label }}</span>
                  <span class="text-ink-subtle" aria-hidden="true">·</span>
                  <a class="font-medium text-ink hover:text-action hover:underline" [routerLink]="['/courses', assignment.course.id]">
                    {{ assignment.course.name }}
                  </a>
                </div>
                <!-- ACA-003 FR .2: the key above the title, with a button to copy it. -->
                <div class="flex items-center gap-1">
                  <span uiBadge class="font-mono" [attr.aria-label]="t('detail.key')">{{ assignment.key }}</span>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="copyKey(assignment.key)">
                    <ui-icon name="copy" />
                    {{ t('detail.copyKey') }}
                  </button>
                </div>
                <h1 id="assignment-title" class="text-2xl font-bold text-ink-strong md:text-3xl">{{ assignment.title }}</h1>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink">
                  @if (vm.teacher; as teacher) {
                    <span class="flex items-center gap-2">
                      <span
                        class="flex size-7 items-center justify-center rounded-full bg-action-subtle text-xs font-semibold text-action"
                        aria-hidden="true"
                        >{{ teacher.initials }}</span
                      >
                      {{ t('detail.teacher', { name: teacher.name }) }}
                    </span>
                  }
                  <span class="flex items-center gap-1.5">
                    <ui-icon [name]="assignment.requireSubmission ? 'cloud-upload' : 'clipboard-check'" class="text-ink-muted" />
                    {{ assignment.requireSubmission ? t('detail.online') : t('detail.notOnline') }}
                  </span>
                </div>
              </div>
            </div>

            @if (vm.next; as next) {
              <div class="flex shrink-0 flex-col gap-1 rounded-xl bg-surface-0 px-4 py-3 md:min-w-56 md:text-right">
                <span class="text-xs font-semibold text-ink-muted">
                  {{ vm.dueRows.length > 1 ? t('detail.nextDueDate') : t('detail.dueDate') }}
                </span>
                <span class="font-semibold text-ink-strong first-letter:uppercase">{{ next.day }}</span>
                <span class="flex items-center gap-2 text-sm text-ink md:justify-end">
                  {{ next.time }}
                  <span uiBadge size="sm" [tone]="next.state.tone">{{ next.state.label }}</span>
                </span>
              </div>
            }
          </div>
        </section>

        <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <!-- Main column -->
          <div class="flex min-w-0 flex-col gap-4">
            <section uiCard aria-labelledby="instructions-title">
              <div uiCardBody class="gap-3">
                <h2 id="instructions-title" class="flex items-center gap-2 text-lg font-semibold text-ink-strong">
                  <ui-icon name="file-text" class="text-ink-muted" />
                  {{ t('detail.instructions') }}
                </h2>
                @if (vm.hasDetails) {
                  <lib-editor-viewer class="type-body" [innerHTML]="assignment.details" />
                } @else {
                  <p class="text-ink-muted">{{ t('detail.noInstructions') }}</p>
                }
              </div>
            </section>

            @if (assignment.requireSubmission && vm.reviewsWork) {
              <section uiCard aria-labelledby="submissions-title">
                <div uiCardBody class="gap-3">
                  <h2 id="submissions-title" class="flex items-center gap-2 text-lg font-semibold text-ink-strong">
                    <ui-icon name="clipboard-check" class="text-ink-muted" />
                    {{ t('detail.submissions') }}
                  </h2>
                  <app-assignment-submissions-list [assignmentId]="assignment.id" />
                </div>
              </section>
            }
          </div>

          <!-- Side column -->
          <aside class="flex flex-col gap-4">
            @if (assignment.requireSubmission && auth.isStudent()) {
              <section uiCard class="border-2 border-action" aria-labelledby="my-submission-title">
                <div uiCardBody class="gap-3">
                  <h2 id="my-submission-title" class="flex items-center gap-2 text-lg font-semibold text-ink-strong">
                    <ui-icon name="cloud-upload" class="text-action" />
                    {{ t('detail.yourSubmission') }}
                  </h2>
                  <app-assignment-submission-form [assignmentId]="assignment.id" />
                </div>
              </section>
            }

            <section uiCard aria-labelledby="dates-title">
              <div uiCardBody class="gap-3">
                <h2 id="dates-title" class="flex items-center gap-2 text-lg font-semibold text-ink-strong">
                  <ui-icon name="calendar-clock" class="text-ink-muted" />
                  {{ vm.dueRows.length > 1 ? t('detail.datesByGroup') : t('detail.dueDate') }}
                </h2>
                @if (vm.dueRows.length) {
                  <ul class="flex flex-col divide-y divide-line">
                    @for (row of vm.dueRows; track row.id) {
                      <li class="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                        <div class="flex min-w-0 flex-col">
                          @if (row.group) {
                            <span class="font-semibold text-ink-strong">{{ row.group }}</span>
                          }
                          <span class="text-sm text-ink first-letter:uppercase">{{ row.day }}</span>
                          <span class="text-sm text-ink-muted">{{ row.time }}</span>
                        </div>
                        <span uiBadge size="sm" class="shrink-0" [tone]="row.state.tone">{{ row.state.label }}</span>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="text-sm text-ink-muted">{{ t('detail.noDate') }}</p>
                }
              </div>
            </section>

            @if (vm.channel; as channel) {
              <section uiCard aria-labelledby="qa-title">
                <div uiCardBody class="gap-3">
                  <h2 id="qa-title" class="flex items-center gap-2 text-lg font-semibold text-ink-strong">
                    <ui-icon name="messages-square" class="text-ink-muted" />
                    {{ t('detail.questions') }}
                  </h2>
                  <p class="text-sm text-ink">
                    @if (channel.closed) {
                      {{ t('detail.channelClosed') }}
                    } @else if (auth.isStudent()) {
                      {{ t('detail.ask') }}
                    } @else {
                      {{ t('detail.answer') }}
                    }
                  </p>
                  <a uiButton size="sm" [routerLink]="['/communication/channels', channel.id]">
                    <ui-icon name="message-circle" />
                    {{ channel.closed ? t('detail.viewQuestions') : t('detail.openChannel') }}
                  </a>
                </div>
              </section>
            }
          </aside>
        </div>
      } @else if (notFound()) {
        <!-- BR-ACA-003.7: a key the caller may not see answers like a missing one. -->
        <lib-empty-state
          class="mt-4"
          icon="search-x"
          [title]="t('detail.notFound')"
          [description]="t('detail.notFoundText')"
        />
      } @else if (assignmentResource.error()) {
        <lib-error (retry)="assignmentResource.reload()" [description]="loadError()" />
      } @else if (!assignmentResource.isLoading()) {
        <lib-empty-state
          class="mt-4"
          icon="search-x"
          [title]="t('detail.missing')"
          [description]="t('detail.notFoundText')"
        />
      }
    } @placeholder (minimum 1s) {
      <lib-loader />
    } @loading (after 100ms; minimum 1s) {
      <lib-loader />
    }
  `,
})
export default class Assignment {
  protected readonly formats = inject(Formats);
  public id = input.required<string>();
  public auth = inject(Auth);
  private store = inject(Store);
  private toast = inject(Toast);
  private ownTeacher = inject(OwnTeacher);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(ASSIGNMENTS_TEXTS);

  /** The route parameter is an assignment key (`MAT7-12`, any case) rather than an id (ACA-003 FR .3). */
  private readonly isKey = computed(() => KEY_PATTERN.test(this.id() ?? ''));

  public assignmentResource = httpResource<AssignmentDetail>(() => {
    if (!isValidId(this.id())) return undefined;
    if (this.isKey()) {
      const schoolId = this.store.currentSchoolId();
      return {
        url: `/api/v1/assignments/by-key/${encodeURIComponent(this.id())}`,
        params: schoolId ? { schoolId } : undefined,
      };
    }
    return { url: `/api/v1/assignments/${this.id()}` };
  });

  protected readonly loadError = loadErrorText(
    () => this.assignmentResource.error(),
    this.#i18n.language,
    () => this.t('detail.loadFailed'),
  );

  protected readonly notFound = computed(() => {
    const error = this.assignmentResource.error();
    return !!error && (error as { status?: number }).status === 404 && this.isKey();
  });

  protected async copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      this.toast.showSuccess(this.t('detail.keyCopied'));
    } catch {
      this.toast.showError(this.t('detail.keyCopyFailed'));
    }
  }

  private isOwnCourse(teacherId: string | null | undefined): boolean {
    return !!teacherId && teacherId === this.ownTeacher.id();
  }

  private timezone = computed(() => this.store.currentSchool()?.timezone ?? 'America/Panama');

  public vm = computed(() => {
    const formats = this.formats.current();
    if (!this.assignmentResource.hasValue()) return null;
    const assignment = this.assignmentResource.value();
    if (!assignment?.id) return null;
    const tz = this.timezone();
    const now = new Date();

    // Dates per class group; students and parents only get their group's (the API filters them).
    const sources = assignment.dates?.length
      ? assignment.dates.map((d) => ({ id: d.id, date: d.date, group: d.classGroup?.name ?? null }))
      : assignment.date
        ? [{ id: 'default', date: assignment.date, group: null }]
        : [];
    const dueRows = sources.map((s) => ({
      ...s,
      ...dueParts(s.date, tz, formats),
      state: dueState(s.date, tz, formats, now, this.t),
    }));
    const next = dueRows.find((r) => !r.state.past) ?? dueRows[dueRows.length - 1] ?? null;

    const teacher = assignment.teacher;
    const teacherName = [teacher?.firstName, teacher?.fatherName].filter(Boolean).join(' ');
    const channel = assignment.channel;

    return {
      assignment,
      color: courseColorVar(resolveCourseColor(assignment.course.id, assignment.course.color)),
      type: assignmentTypeInfo(assignment.type, this.t),
      teacher: teacherName
        ? { name: teacherName, initials: teacherName.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase() }
        : null,
      dueRows,
      next,
      hasDetails: /<(img|iframe|video)/i.test(assignment.details ?? '') || !!assignment.details?.replace(/<[^>]*>|&nbsp;/g, '').trim(),
      // The submission lists are for the organization's admins and the course's own teacher; unknown means no.
      reviewsWork: this.auth.isAdmin() || (this.auth.isTeacher() && this.isOwnCourse(assignment.course.teacherId)),
      // COM-003 FR .17: the Q&A channel's audience is students; staff manage it. Parents don't see it.
      channel:
        channel && !this.auth.isParent()
          ? {
              id: channel.id,
              closed: !!channel.archivedAt || (!!channel.closesAt && new Date(channel.closesAt).getTime() < now.getTime()),
            }
          : null,
    };
  });
}
