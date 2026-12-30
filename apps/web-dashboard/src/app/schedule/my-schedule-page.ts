import { Button, EmptyState, Icon, Loader, PageHeader } from '#/ui';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { ParentContext } from '../parent/parent-context.service';
import { SCHEDULE_TEXTS } from './i18n/schedule.texts';
import { MySchedule, WeekSchedule } from './week-schedule';

type Ref = { id: string; name: string };
/** `GET /api/v1/home/parent/children` (HOM-001 FR .18). */
type ParentChild = { studentId: string; name: string; organizationId: string; classGroup: Ref | null; school: Ref };
type ParentChildren = { defaultStudentId: string | null; children: ParentChild[] };

export type ScheduleAudience = 'student' | 'parent' | 'teacher';

/**
 * The read-only weekly schedule: a student's own group (/student/schedule), the selected child's
 * group for a parent (/parent/schedule) or a teacher's classes in all their groups
 * (/teacher/schedule). The route's `audience` data picks which.
 */
@Component({
  selector: 'app-my-schedule-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, Loader, PageHeader, WeekSchedule],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <lib-page-header [title]="title()" [subtitle]="subtitle()" />
        @if (schedule.hasValue() && schedule.value()?.slots?.length) {
          <button uiButton type="button" iconOnly [attr.aria-label]="t('print')" class="print:hidden" (click)="print()">
            <ui-icon name="printer" class="text-lg" />
          </button>
        }
      </div>

      @if (audience() === 'parent' && children().length > 1) {
        <div class="flex flex-wrap gap-2 print:hidden" role="group" [attr.aria-label]="t('chooseChild')">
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

      @if (audience() === 'parent' && childrenRes.hasValue() && !children().length) {
        <lib-empty-state
          [title]="t('noChildren')"
          [description]="t('noChildrenText')"
          icon="users"
        />
      } @else if (schedule.isLoading() && !schedule.hasValue()) {
        <lib-loader />
      } @else if (schedule.error()) {
        <lib-empty-state
          [title]="t('loadFailed')"
          [description]="t('tryLater')"
          icon="calendar-x"
        />
      } @else if (schedule.value(); as data) {
        @if (data.kind === 'STUDENT' && !data.group) {
          <lib-empty-state
            [title]="t('noGroup')"
            [description]="audience() === 'parent' ? t('childNoGroup', { name: data.name }) : t('youNoGroup')"
            icon="calendar-days"
          />
        } @else if (!data.slots.length) {
          <lib-empty-state
            [title]="t('noSchedule')"
            [description]="
              data.kind === 'TEACHER'
                ? t('teacherNoSchedule')
                : t('groupNoSchedule', { group: data.group?.name ?? '' })
            "
            icon="calendar-days"
          />
        } @else {
          <app-week-schedule
            [slots]="data.slots"
            [now]="data.now"
            [perspective]="data.kind === 'TEACHER' ? 'teacher' : 'student'"
          />
        }
      }
    </div>
  `,
})
export default class MySchedulePage {
  /** From the route's data. */
  readonly audience = input<ScheduleAudience>('student');

  #ctx = inject(ParentContext);
  protected readonly t = inject(I18n).area(SCHEDULE_TEXTS);

  readonly childrenRes = httpResource<ParentChildren>(() =>
    this.audience() === 'parent' ? '/api/v1/home/parent/children' : undefined,
  );
  protected readonly children = computed(() => loaded(this.childrenRes)?.children ?? []);
  /** The shared switcher's child while still linked, else the parent home's default (BR-HOM-001.9). */
  protected readonly childId = computed(() => {
    const list = this.children();
    const chosen = this.#ctx.selectedChild()?.studentId;
    if (chosen && list.some((c) => c.studentId === chosen)) return chosen;
    return loaded(this.childrenRes)?.defaultStudentId ?? list[0]?.studentId ?? null;
  });

  readonly schedule = httpResource<MySchedule>(() => {
    if (this.audience() !== 'parent') return { url: '/api/v1/groups-schedules/mine' };
    const studentId = this.childId();
    return studentId ? { url: '/api/v1/groups-schedules/mine', params: { studentId } } : undefined;
  });

  protected readonly title = computed(() => {
    if (this.audience() === 'teacher') return this.t('mySchedule');
    if (this.audience() === 'parent') {
      const child = this.children().find((c) => c.studentId === this.childId());
      return child ? this.t('scheduleOf', { name: child.name.split(' ')[0] }) : this.t('schedule');
    }
    return this.t('mySchedule');
  });

  protected readonly subtitle = computed(() => {
    const data = loaded(this.schedule);
    if (!data) return '';
    if (data.kind === 'TEACHER') {
      const count = data.slots.length;
      const groups = new Set(data.slots.map((s) => s.group.id)).size;
      return this.t('teacherWeek', {
        name: data.name,
        classes: count === 1 ? this.t('oneClass') : this.t('manyClasses', { count }),
        groups: groups === 1 ? this.t('oneGroup') : this.t('manyGroups', { count: groups }),
      });
    }
    return data.group ? this.t('studentWeek', { name: data.name, group: data.group.name }) : data.name;
  });

  protected selectChild(child: ParentChild) {
    this.#ctx.select({
      studentId: child.studentId,
      name: child.name,
      schoolId: child.school.id,
      schoolName: child.school.name,
      organizationId: child.organizationId,
      classGroupName: child.classGroup?.name ?? null,
    });
  }

  protected print() {
    window.print();
  }
}
