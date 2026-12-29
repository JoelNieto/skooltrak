import {
  AppNumberPipe,
  Badge,
  BadgeTone,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardTitle,
  Chip,
  ChipCount,
  CourseCover,
  EmptyState,
  Icon,
  Loader,
  Meter,
  StatCard,
  UiInputGroup,
  Formats,
} from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import Auth from '../auth/auth';
import { I18n } from '../core/i18n/i18n';
import { keptValue, loaded } from '../core/loaded';
import { ParentContext } from '../parent/parent-context.service';
import { ALL_AREAS, areaChips, inArea } from './course-areas';
import { unreadByCourse } from './course-channels';
import { COURSES_TEXTS } from './i18n/courses.texts';
import type { ChannelSummary } from '@/shared';
import { oneDecimal } from '../core/formatting';

/** `GET /api/v1/courses/mine` (ACA-001-S02, S03). */
interface MyCourses {
  timezone: string;
  periods: { id: string; name: string }[];
  periodId: string | null;
  classGroup: { id: string; name: string } | null;
  courses: {
    id: string;
    name: string;
    color: string;
    coverUrl: string | null;
    /** The course's icon (FR-ACA-001.3), else its subject's. */
    icon: string | null;
    subject: { name: string; icon: string | null; area: string | null };
    teacher: { name: string; initials: string; color: string | null } | null;
    schedule: string | null;
    average: number | null;
    band: 'AL_DIA' | 'EN_RIESGO' | null;
    scale: { maximum: number; minimumApproval: number } | null;
    next: { assignmentId: string; title: string; dueAt: string; overdue: boolean } | null;
    progress: { done: number; total: number };
  }[];
  isCurrentPeriod: boolean;
  stats: {
    average: { value: number | null; previous: number | null; delta: number | null };
    week: { due: number; overdue: number };
    done: number;
    total: number;
  };
}

/** `GET /api/v1/home/parent/children` (HOM-001 FR .18), shared with the parent home. */
type ParentChild = {
  studentId: string;
  name: string;
  organizationId: string;
  classGroup: { id: string; name: string } | null;
  school: { id: string; name: string };
};
type ParentChildren = { firstName: string; defaultStudentId: string | null; children: ParentChild[] };

const BAND: Record<'AL_DIA' | 'EN_RIESGO', { label: 'onTrack' | 'atRisk'; tone: BadgeTone }> = {
  AL_DIA: { label: 'onTrack', tone: 'success' },
  EN_RIESGO: { label: 'atRisk', tone: 'danger' },
};

/**
 * A student's *Mis cursos* (ACA-001-S02–S04, FR .4–.7): a stats row, area chips, then one card per
 * enrolled course with its schedule, teacher, period average, *Próxima entrega* and progress. Parents
 * see the same for the child chosen in the switcher shared with the parent home (S05, FR .8).
 */
@Component({
  selector: 'app-my-courses',
  imports: [
    AppNumberPipe,
    Badge,
    Breadcrumbs,
    Button,
    Card,
    CardBody,
    CardTitle,
    Chip,
    ChipCount,
    CourseCover,
    EmptyState,
    FormsModule,
    Icon,
    Loader,
    Meter,
    RouterLink,
    StatCard,
    UiInputGroup,
  ],
  template: `
    <ui-breadcrumbs [items]="[{ label: t('home'), link: '/' }, { label: t('courses') }]" />
    <div class="mb-4 flex flex-wrap items-end gap-3">
      <h1 class="me-auto text-2xl font-semibold">{{ title() }}</h1>
      <label uiInputGroup class="w-64!">
        <ui-icon name="search" />
        <input type="search" [placeholder]="t('search')" [attr.aria-label]="t('searchLabel')" [(ngModel)]="search" />
      </label>
    </div>

    @if (isParent()) {
      @if (childrenRes.hasValue() && !children().length) {
        <lib-empty-state
          [title]="t('noChildren')"
          [description]="t('noChildrenText')"
          icon="users"
        />
      } @else if (children().length > 1) {
        <div class="mb-4 flex flex-wrap gap-2" role="group" [attr.aria-label]="t('chooseChild')">
          @for (child of children(); track child.studentId) {
            <button
              uiButton
              size="sm"
              type="button"
              [variant]="child.studentId === childId() ? 'primary' : 'ghost'"
              [attr.aria-pressed]="child.studentId === childId()"
              (click)="selectChild(child)"
            >
              {{ child.name }}
            </button>
          }
        </div>
      }
    }
    @if (mine.isLoading() && !data()) {
      <lib-loader />
    } @else if (childrenRes.error() || mine.error()) {
      <lib-empty-state
        [title]="t('loadFailed')"
        [description]="t('tryLater')"
        icon="circle-alert"
      />
    } @else if (data(); as data) {
      @if (!data.courses.length) {
        <lib-empty-state
          [title]="data.classGroup ? t('notEnrolled') : t('noGroup')"
          [description]="data.classGroup ? t('notEnrolledText') : t('noGroupText')"
          icon="book-open"
        />
      } @else {
        <div
          class="mb-5 grid gap-4 md:grid-cols-3"
          [class.xl:grid-cols-4]="showChannels()"
          role="group"
          [attr.aria-label]="t('periodSummary')"
        >
          <lib-stat-card
            [label]="t('periodAverage')"
            icon="chart-column"
            [value]="data.stats.average.value === null ? '—' : (data.stats.average.value | appNumber: 1 : 1)"
            [helper]="averageHelper(data.stats.average)"
          />
          <lib-stat-card
            [label]="t('thisWeek')"
            icon="calendar-days"
            [value]="data.stats.week.due + ''"
            [helper]="
              data.stats.week.overdue
                ? data.stats.week.overdue === 1
                  ? t('oneOverdue')
                  : t('manyOverdue', { count: data.stats.week.overdue })
                : t('dueThisWeek')
            "
            [color]="data.stats.week.overdue ? 'error' : 'primary'"
          />
          <lib-stat-card
            [label]="t('completed')"
            icon="check-check"
            [value]="t('doneOfTotal', { done: data.stats.done, total: data.stats.total })"
            [helper]="t('periodAssignments')"
          />
          @if (showChannels()) {
            <!-- FR-ACA-001.24 -->
            <lib-stat-card
              [label]="t('newInChannels')"
              icon="message-circle"
              [value]="channelsRes.error() ? '—' : channelStat(data).value"
              [helper]="channelsRes.error() ? t('channelsFailed') : channelStat(data).helper"
              [color]="channelStat(data).total && !channelsRes.error() ? 'warning' : 'primary'"
            />
          }
        </div>
        @if (chips().length > 2) {
          <div class="mb-4 flex flex-wrap gap-2" role="group" [attr.aria-label]="t('filterByArea')">
            @for (chip of chips(); track chip.key) {
              <button uiChip [pressed]="area() === chip.key" (click)="area.set(chip.key)">
                {{ chip.label }}
                <span uiChipCount>{{ chip.count }}</span>
              </button>
            }
          </div>
        }
        <ul class="grid gap-5 md:grid-cols-2 xl:grid-cols-3" [attr.aria-label]="t('myCourses')">
          @for (course of visible(); track course.id) {
            <li>
              <a
                uiCard
                [routerLink]="['/courses', course.id]"
                [attr.aria-label]="cardLabel(course, data)"
                class="group block h-full overflow-hidden"
              >
                <ui-course-cover [color]="course.color" [icon]="course.icon" [image]="course.coverUrl">
                  @if (course.subject.area) {
                    <span uiBadge size="sm" class="absolute top-2 left-2 bg-surface-1 text-ink-strong">{{
                      course.subject.area
                    }}</span>
                  }
                  @if (unread().get(course.id); as n) {
                    <!-- FR-ACA-001.23 -->
                    <span uiBadge tone="new" size="sm" class="absolute top-2 right-2">{{ n === 1 ? t('oneNew') : t('manyNew', { count: n }) }}</span>
                  }
                </ui-course-cover>
                <div uiCardBody class="gap-3 p-4">
                  <h2 uiCardTitle class="text-base">{{ course.name }}</h2>
                  @if (course.schedule) {
                    <p class="flex items-center gap-1.5 text-sm text-ink-muted">
                      <ui-icon name="calendar-days" class="text-base" />
                      {{ course.schedule }}
                    </p>
                  }
                  <div class="flex items-center gap-2 text-sm text-ink">
                    @if (course.teacher) {
                      <div class="avatar avatar-placeholder" aria-hidden="true">
                        <div
                          class="w-7 rounded-full text-white"
                          [style.background]="course.teacher.color ?? 'var(--ui-ink-subtle)'"
                        >
                          <span class="text-xs">{{ course.teacher.initials }}</span>
                        </div>
                      </div>
                      {{ course.teacher.name }}
                    } @else {
                      <span class="text-ink-muted">{{ t('noTeacher') }}</span>
                    }
                  </div>
                  @if (data.isCurrentPeriod) {
                    <div class="rounded-box bg-surface-0 px-3 py-2 text-sm">
                      <span class="block text-xs text-ink-muted">{{ t('nextDue') }}</span>
                      @if (course.next; as next) {
                        <span class="block truncate font-medium text-ink-strong">{{ next.title }}</span>
                        <span
                          class="block text-xs"
                          [class.text-error]="next.overdue"
                          [class.font-medium]="next.overdue"
                          [class.text-ink-muted]="!next.overdue"
                        >
                          {{ dueText(next, data.timezone) }}
                        </span>
                      } @else {
                        <span class="block text-ink-muted">{{ t('nothingDue') }}</span>
                      }
                    </div>
                  }
                  @if (course.progress.total) {
                    <ui-meter
                      [value]="course.progress.done"
                      [max]="course.progress.total"
                      [label]="t('completedOfTotal', { done: course.progress.done, total: course.progress.total })"
                      tone="success"
                    />
                  }
                  <div class="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                    <span class="text-xs text-ink-muted">{{ t('average') }}</span>
                    @if (!course.scale) {
                      <span class="text-xs text-ink-muted">{{ t('noScale') }}</span>
                    } @else if (course.average === null) {
                      <span class="text-sm text-ink-muted">{{ t('noGrades') }}</span>
                    } @else {
                      <span class="flex items-center gap-2">
                        <span class="font-semibold type-num text-ink-strong">
                          {{ course.average | appNumber: 1 : 1 }}
                          <span class="text-xs font-normal text-ink-muted">/ {{ course.scale.maximum }}</span>
                        </span>
                        @if (course.band) {
                          <span uiBadge size="sm" [tone]="band[course.band].tone">{{ t(band[course.band].label) }}</span>
                        }
                      </span>
                    }
                  </div>
                </div>
              </a>
            </li>
          } @empty {
            <li class="col-span-full">
              <lib-empty-state
                [title]="t('noneFound')"
                [description]="t('noneFoundText')"
                icon="search"
              />
            </li>
          }
        </ul>
      }
    }
  `,
})
export default class MyCoursesPage {
  protected readonly formats = inject(Formats);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(COURSES_TEXTS);
  protected readonly band = BAND;
  protected readonly search = signal('');

  // ── ACA-001-S05: parents see the courses of the child chosen in the shared switcher (FR .8) ──
  #auth = inject(Auth);
  #ctx = inject(ParentContext);
  protected readonly isParent = this.#auth.isParent;
  protected readonly childrenRes = httpResource<ParentChildren>(() =>
    this.isParent() ? '/api/v1/home/parent/children' : undefined,
  );
  protected readonly children = computed(() => loaded(this.childrenRes)?.children ?? []);
  /** The context's child while still linked, else the parent home's default (BR-HOM-001.9). */
  protected readonly childId = computed(() => {
    const list = this.children();
    const chosen = this.#ctx.selectedChild()?.studentId;
    if (chosen && list.some((c) => c.studentId === chosen)) return chosen;
    return loaded(this.childrenRes)?.defaultStudentId ?? list[0]?.studentId ?? null;
  });
  protected readonly title = computed(() => {
    if (!this.isParent()) return this.t('myCourses');
    const child = this.children().find((c) => c.studentId === this.childId());
    return child ? this.t('coursesOf', { name: child.name.split(' ')[0] }) : this.t('courses');
  });

  protected readonly mine = httpResource<MyCourses>(() => {
    // The API writes each course's days in the language on screen: a switch asks again.
    this.#i18n.language();
    const params: Record<string, string> = {};
    if (this.isParent()) {
      const childId = this.childId();
      if (!childId) return undefined;
      params['studentId'] = childId;
    }
    return { url: '/api/v1/courses/mine', params };
  });
  protected readonly data = keptValue(this.mine, () => (this.isParent() ? this.childId() : null));

  protected selectChild(child: ParentChild): void {
    this.#ctx.select({
      studentId: child.studentId,
      name: child.name,
      schoolId: child.school.id,
      schoolName: child.school.name,
      organizationId: child.organizationId,
      classGroupName: child.classGroup?.name ?? null,
    });
    this.area.set(ALL_AREAS);
  }

  /** BR-ACA-001.8: "Vencida desde lun 13 abr" / "Vence jue 16 abr, 12:00", in school time. */
  protected dueText(next: { dueAt: string; overdue: boolean }, timezone: string): string {
    const at = new Date(next.dueAt);
    const formats = this.formats.current();
    const day = formats.weekdayDate(at, { timeZone: timezone });
    if (next.overdue) return this.t('overdueSince', { day });
    return this.t('due', { day, time: formats.time(at, { timeZone: timezone }) });
  }

  /**
   * §8: one accessible name that sums the card up, e.g. "Matemáticas, Prof. Ana Rodríguez. Promedio
   * 4.6, Al día. Próxima: Taller 3, Vence jue 16 abr, 12:00. 3 de 4 completadas."
   */
  protected cardLabel(course: MyCourses['courses'][number], data: MyCourses): string {
    const parts = [
      course.teacher
        ? this.t('card.courseTaughtBy', { course: course.name, teacher: course.teacher.name })
        : this.t('card.course', { course: course.name }),
    ];
    if (!course.scale) parts.push(this.t('card.noScale'));
    else if (course.average === null) parts.push(this.t('card.noGrades'));
    else {
      const average = oneDecimal(this.formats.current(), course.average);
      parts.push(
        course.band
          ? this.t('card.averageBand', { average, band: this.t(BAND[course.band].label) })
          : this.t('card.average', { average }),
      );
    }
    if (data.isCurrentPeriod) {
      parts.push(
        course.next
          ? this.t('card.next', { title: course.next.title, due: this.dueText(course.next, data.timezone) })
          : this.t('card.nothingDue'),
      );
    }
    if (course.progress.total) {
      parts.push(this.t('card.completed', { done: course.progress.done, total: course.progress.total }));
    }
    const unread = this.unread().get(course.id);
    if (unread) {
      parts.push(unread === 1 ? this.t('card.oneNewMessage') : this.t('card.manyNewMessages', { count: unread }));
    }
    return parts.join(' ');
  }

  protected averageHelper(average: { previous: number | null; delta: number | null }): string {
    if (average.delta === null || average.previous === null) return this.t('ofThePeriod');
    const sign = average.delta > 0 ? '+' : average.delta < 0 ? '−' : '±';
    const formats = this.formats.current();
    return this.t('versusPrevious', {
      delta: `${sign}${oneDecimal(formats, Math.abs(average.delta))}`,
      previous: oneDecimal(formats, average.previous),
    });
  }

  /** FR-ACA-001.7: "Todas" plus one chip per subject area, with counts (BR .14). */
  protected readonly chips = computed(() =>
    areaChips(
      this.data()?.courses ?? [],
      { all: this.t('allAreas'), other: this.t('otherAreas') },
      this.#i18n.language(),
    ),
  );
  protected readonly area = signal(ALL_AREAS);

  /**
   * FR-ACA-001.23, .24: unread channel posts per course, from COM-003's channel list (BR-ACA-001.17).
   * A parent's list covers every linked child; only this child's courses are read from it. Without
   * COMMUNICATION_VIEW nothing is requested and no badge or stat shows.
   */
  protected readonly showChannels = computed(() => this.#auth.hasPermission('COMMUNICATION_VIEW'));
  protected readonly channelsRes = httpResource<ChannelSummary[]>(() =>
    this.showChannels() ? '/api/v1/communication/channels' : undefined,
  );
  // value() throws while the resource is in error; the cards must still render (BR-ACA-001.17).
  protected readonly unread = computed(() =>
    unreadByCourse(this.channelsRes.hasValue() ? this.channelsRes.value() : []),
  );
  /** FR-ACA-001.24: unread posts across this page's courses, "en {k} curso(s)" or "Nada nuevo". */
  protected channelStat(data: MyCourses): { total: number; value: string; helper: string } {
    const counts = data.courses.map((c) => this.unread().get(c.id) ?? 0).filter((n) => n > 0);
    const total = counts.reduce((sum, n) => sum + n, 0);
    if (!total) return { total, value: '0', helper: this.t('nothingNew') };
    const helper = counts.length === 1 ? this.t('inOneCourse') : this.t('inManyCourses', { count: counts.length });
    return { total, value: `${total}`, helper };
  }

  protected readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const area = this.area();
    return (this.data()?.courses ?? []).filter(
      (c) => inArea(c, area) && (!q || c.name.toLowerCase().includes(q) || c.subject.name.toLowerCase().includes(q)),
    );
  });
}
