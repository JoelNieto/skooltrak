import { Badge, EmptyState, Icon, Formats } from '#/ui';
import { Component, input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ASSIGNMENTS_TEXTS } from '../assignments/i18n/assignments.texts';
import { I18n } from '../core/i18n/i18n';
import { CourseWork, CourseWorkItem, workDate, workPill, WORK_ICONS, workType } from './course-work';
import { COURSE_TEXTS } from './i18n/course.texts';

/**
 * *Asignaciones* for students and parents (ACA-001 FR .13): *Próximas* (soonest first) and
 * *Pasadas* (most recent first), each row with its type, date and status pill (BR .6).
 */
@Component({
  selector: 'app-course-assignments-list',
  imports: [Badge, EmptyState, Icon, RouterLink],
  template: `
    @for (section of sections(); track section.id) {
      <section class="mb-6 last:mb-0" [attr.aria-labelledby]="section.id">
        <h3 [id]="section.id" class="mb-2 text-sm font-semibold text-ink-strong">{{ section.title }}</h3>
        @if (section.items.length) {
          <ul class="flex flex-col">
            @for (item of section.items; track item.assignmentId + item.dueAt) {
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
          <p class="text-sm text-ink-muted">{{ section.empty }}</p>
        }
      </section>
    } @empty {
      <lib-empty-state [title]="t('work.empty')" [description]="t('work.emptyText')" icon="clipboard-list" />
    }
  `,
})
export class CourseAssignmentsList {
  protected readonly formats = inject(Formats);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(COURSE_TEXTS);
  readonly #kinds = this.#i18n.area(ASSIGNMENTS_TEXTS);
  readonly work = input.required<CourseWork>();
  /** False for a homeroom teacher's read-only view (BR-ACA-001.16): items don't open the assignment. */
  readonly linkable = input(true);

  protected sections() {
    const work = this.work();
    if (!work.upcoming.length && !work.past.length) return [];
    return [
      { id: 'work-upcoming', title: this.t('work.upcoming'), items: work.upcoming, empty: this.t('work.nothingUpcoming') },
      { id: 'work-past', title: this.t('work.past'), items: work.past, empty: this.t('work.noPast') },
    ];
  }

  protected icon = (item: CourseWorkItem) => WORK_ICONS[workType(item.type)];
  protected kind = (item: CourseWorkItem) => this.#kinds(`type.${workType(item.type)}`);
  protected pill = (item: CourseWorkItem) => workPill(item, this.formats.current(), this.t);
  protected date(item: CourseWorkItem) {
    return workDate(item, this.work().timezone, this.formats.current());
  }
}
