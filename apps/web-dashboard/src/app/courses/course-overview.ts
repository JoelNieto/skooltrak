import { Badge, Icon, Formats } from '#/ui';
import { Component, computed, input, output, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ASSIGNMENTS_TEXTS } from '../assignments/i18n/assignments.texts';
import { I18n } from '../core/i18n/i18n';
import { CourseWork, CourseWorkItem, workDate, workPill, WORK_ICONS, workType } from './course-work';
import { COURSE_TEXTS } from './i18n/course.texts';

/**
 * *Resumen* for students and parents (ACA-001 FR .12): the grade summary (projected), the next 3 items
 * of work, the course's teacher and, projected with `courseOverviewAside`, its Canales card (FR .22).
 */
@Component({
  selector: 'app-course-overview',
  imports: [Badge, Icon, RouterLink],
  template: `
    <section [attr.aria-label]="t('overview.gradesLabel')" class="mb-6">
      <!-- FR .12: the grade summary from FR .14, without the table. -->
      <ng-content />
    </section>
    <div class="grid gap-6 md:grid-cols-[2fr_1fr]">
      <section aria-labelledby="overview-next">
        <div class="mb-2 flex items-center justify-between">
          <h3 id="overview-next" class="text-sm font-semibold text-ink-strong">{{ t('overview.next') }}</h3>
          <button type="button" class="link link-primary text-sm" (click)="seeAll.emit()">{{ t('overview.seeAll') }}</button>
        </div>
        @if (next().length) {
          <ul class="flex flex-col">
            @for (item of next(); track item.assignmentId + item.dueAt) {
              <li class="border-t border-line first:border-t-0">
                <a
                  [routerLink]="linkable() ? ['/assignments', item.assignmentId] : null"
                  class="flex items-center gap-3 py-2.5 hover:bg-surface-2"
                >
                  <ui-icon [name]="icon(item)" class="text-xl text-ink-muted" />
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-2">
                      <span uiBadge size="sm" class="shrink-0 font-mono">{{ item.key }}</span>
                      <span class="truncate font-medium text-ink-strong">{{ item.title }}</span>
                    </span>
                    <span class="block text-xs text-ink-muted">{{ kind(item) }} · {{ date(item) }}</span>
                  </span>
                  <span uiBadge size="sm" [tone]="pill(item).tone">{{ pill(item).label }}</span>
                </a>
              </li>
            }
          </ul>
        } @else {
          <p class="text-sm text-ink-muted">{{ t('overview.nothing') }}</p>
        }
      </section>
      <div class="flex flex-col gap-6">
        <section aria-labelledby="overview-teachers">
          <h3 id="overview-teachers" class="mb-2 text-sm font-semibold text-ink-strong">{{ t('overview.teacher') }}</h3>
          @if (teacher(); as t) {
            <div class="flex items-center gap-2 text-sm text-ink">
              <div class="avatar avatar-placeholder" aria-hidden="true">
                <div class="w-8 rounded-full text-white" [style.background]="t.color">
                  <span class="text-xs">{{ t.initials }}</span>
                </div>
              </div>
              {{ t.name }}
            </div>
          } @else {
            <p class="text-sm text-ink-muted">{{ t('overview.noTeacher') }}</p>
          }
        </section>
        <!-- FR-ACA-001.22: the course page projects its Canales card here, under the teacher. -->
        <ng-content select="[courseOverviewAside]" />
      </div>
    </div>
  `,
})
export class CourseOverview {
  protected readonly formats = inject(Formats);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(COURSE_TEXTS);
  readonly #kinds = this.#i18n.area(ASSIGNMENTS_TEXTS);
  readonly work = input.required<CourseWork>();
  /** False for a homeroom teacher's read-only view (BR-ACA-001.16): items don't open the assignment. */
  readonly linkable = input(true);
  readonly teacher = input<{ name: string; initials: string; color: string } | null>(null);
  /** Opens the *Asignaciones* tab. */
  readonly seeAll = output<void>();

  /** FR .12: the next 3 items, overdue first. */
  protected readonly next = computed(() => {
    const work = this.work();
    const overdue = work.past.filter((i) => i.status === 'VENCIDA').reverse();
    return [...overdue, ...work.upcoming].slice(0, 3);
  });

  protected icon = (item: CourseWorkItem) => WORK_ICONS[workType(item.type)];
  protected kind = (item: CourseWorkItem) => this.#kinds(`type.${workType(item.type)}`);
  protected pill = (item: CourseWorkItem) => workPill(item, this.formats.current(), this.t);
  protected date(item: CourseWorkItem) {
    return workDate(item, this.work().timezone, this.formats.current());
  }
}
