import { courseColorVar, Icon, UI_ICONS, UiIconName, UiInputGroup } from '#/ui';
import { DEFAULT_SUBJECT_ICON, resolveCourseColor } from '@/shared';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { GROUPS_TEXTS } from './i18n/groups.texts';

/** A course of the group's study plan as the group detail (`GET /class-groups/:id`) returns it. */
interface GroupCourseRow {
  id: string;
  name: string;
  code: string;
  color?: string | null;
  subject?: { name: string; code?: string | null; icon?: string | null } | null;
  teacher?: { firstName?: string | null; fatherName?: string | null } | null;
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** The group's courses: a searchable list of cards with each course's color, code and teacher. */
@Component({
  selector: 'app-group-courses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, UiInputGroup],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <h2 class="font-display text-xl font-medium text-ink-strong">{{ t('courses.title') }}</h2>
          <p class="text-sm text-ink-muted">
            {{ t(rows().length === 1 ? 'courses.one' : 'courses.many', { count: rows().length }) }}
            @if (search()) {
              ·
              {{ t(filtered().length === 1 ? 'courses.matchOne' : 'courses.matchMany', { count: filtered().length }) }}
            }
          </p>
        </div>
        <label uiInputGroup class="w-full sm:w-80">
          <ui-icon name="search" />
          <input
            class="pl-0"
            type="search"
            [placeholder]="t('courses.search')"
            [attr.aria-label]="t('courses.searchLabel')"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </label>
      </div>

      @if (filtered().length) {
        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          @for (course of filtered(); track course.id) {
            <li>
              <a
                class="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 transition-colors hover:border-line-strong hover:bg-surface-0"
                [routerLink]="['/courses', course.id]"
              >
                <span
                  aria-hidden="true"
                  class="grid size-11 shrink-0 place-items-center rounded-xl"
                  [style.background]="course.background"
                  [style.color]="course.foreground"
                >
                  <ui-icon [name]="course.icon" class="text-xl" />
                </span>
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span class="truncate text-sm font-semibold text-ink-strong">{{ course.name }}</span>
                  <span class="flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
                    <span class="shrink-0 font-mono">{{ course.code }}</span>
                    <span aria-hidden="true">·</span>
                    <span class="truncate">{{ course.teacher }}</span>
                  </span>
                </span>
                <ui-icon name="chevron-right" class="shrink-0 text-lg text-ink-subtle" />
              </a>
            </li>
          }
        </ul>
      } @else {
        <div class="flex flex-col items-center gap-2 rounded-2xl bg-surface-0 p-8 text-center">
          <ui-icon [name]="search() ? 'search-x' : 'book-open'" class="text-3xl text-ink-muted" />
          <p class="text-sm text-ink-muted">
            {{ t(search() ? 'courses.noMatch' : 'courses.empty') }}
          </p>
        </div>
      }
    </div>
  `,
})
export default class GroupCourses {
  readonly courses = input.required<GroupCourseRow[]>();
  readonly search = signal('');
  protected readonly t = inject(I18n).area(GROUPS_TEXTS);

  protected readonly rows = computed(() =>
    this.courses().map((c) => {
      const color = resolveCourseColor(c.id, c.color);
      const name = c.subject?.name ?? c.name;
      const teacher = [c.teacher?.firstName, c.teacher?.fatherName].filter(Boolean).join(' ') || this.t('noTeacher');
      return {
        id: c.id,
        name,
        code: c.code,
        teacher,
        icon: (c.subject?.icon && c.subject.icon in UI_ICONS ? c.subject.icon : DEFAULT_SUBJECT_ICON) as UiIconName,
        background: courseColorVar(color),
        foreground: `var(--color-course-${color.toLowerCase()}-content)`,
        key: normalize(`${name} ${c.code} ${teacher}`),
      };
    }),
  );

  protected readonly filtered = computed(() => {
    const q = normalize(this.search().trim());
    return q ? this.rows().filter((r) => r.key.includes(q)) : this.rows();
  });
}
