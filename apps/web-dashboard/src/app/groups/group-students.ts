import { Badge, BadgeTone, Icon, UiInputGroup } from '#/ui';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PersonPhoto } from '../core/person-photo';
import { studentPhotoUrls } from '../core/student-photo-urls';
import { I18n } from '../core/i18n/i18n';
import { GROUPS_TEXTS } from './i18n/groups.texts';

/** A student as the group detail (`GET /class-groups/:id`) returns it. */
interface GroupStudent {
  id: string;
  firstName: string;
  middleName?: string | null;
  fatherName: string;
  motherName?: string | null;
  documentId: string;
  enrollmentStatus?: 'ACTIVE' | 'CANDIDATE' | 'RETIRED' | null;
  user?: {
    name?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    color?: string | null;
  } | null;
}

const STATUS = {
  CANDIDATE: { text: 'students.status.CANDIDATE', tone: 'info' },
  RETIRED: { text: 'students.status.RETIRED', tone: 'warning' },
} as const satisfies Record<string, { text: string; tone: BadgeTone }>;

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** The group's students: a searchable list of cards linking to each profile. */
@Component({
  selector: 'app-group-students',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Badge, Icon, PersonPhoto, RouterLink, UiInputGroup],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <h2 class="font-display text-xl font-medium text-ink-strong">{{ t('students.title') }}</h2>
          <p class="text-sm text-ink-muted">
            {{ t(rows().length === 1 ? 'students.one' : 'students.many', { count: rows().length }) }}
            @if (search()) {
              ·
              {{ t(filtered().length === 1 ? 'students.matchOne' : 'students.matchMany', { count: filtered().length }) }}
            }
          </p>
        </div>
        <label uiInputGroup class="w-full sm:w-80">
          <ui-icon name="search" />
          <input
            class="pl-0"
            type="search"
            [placeholder]="t('students.search')"
            [attr.aria-label]="t('students.searchLabel')"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </label>
      </div>

      @if (filtered().length) {
        <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          @for (student of filtered(); track student.id) {
            <li>
              <a
                class="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 transition-colors hover:border-line-strong hover:bg-surface-0"
                [routerLink]="['/students', student.id]"
              >
                <app-person-photo
                  class="shrink-0"
                  [url]="photoUrls()[student.id]"
                  [name]="student.name"
                  [initials]="student.initials"
                  [color]="student.color"
                />
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span class="truncate text-sm font-semibold text-ink-strong">{{ student.name }}</span>
                  <span class="truncate font-mono text-xs text-ink-muted">{{ student.documentId || '—' }}</span>
                </span>
                @if (student.status; as status) {
                  <span uiBadge size="sm" [tone]="status.tone">{{ t(status.text) }}</span>
                }
                <ui-icon name="chevron-right" class="shrink-0 text-lg text-ink-subtle" />
              </a>
            </li>
          }
        </ul>
      } @else {
        <div class="flex flex-col items-center gap-2 rounded-2xl bg-surface-0 p-8 text-center">
          <ui-icon [name]="search() ? 'search-x' : 'users'" class="text-3xl text-ink-muted" />
          <p class="text-sm text-ink-muted">
            {{ t(search() ? 'students.noMatch' : 'students.empty') }}
          </p>
        </div>
      }
    </div>
  `,
})
export default class GroupStudents {
  readonly students = input.required<GroupStudent[]>();
  readonly search = signal('');
  protected readonly t = inject(I18n).area(GROUPS_TEXTS);
  /** Official photos the caller may see (PPL-001 FR .9); a student's own account image is never shown here. */
  protected readonly photoUrls = studentPhotoUrls(() => this.students().map((s) => s.id));

  protected readonly rows = computed(() =>
    this.students().map((s) => {
      const name = s.user?.name || [s.firstName, s.middleName, s.fatherName, s.motherName].filter(Boolean).join(' ');
      const first = s.user?.firstName || s.firstName;
      const last = s.user?.lastName || s.fatherName;
      return {
        id: s.id,
        name,
        documentId: s.documentId,
        initials: `${first?.[0] ?? ''}${last?.[0] ?? ''}`.toUpperCase(),
        color: s.user?.color || 'var(--ui-ink-subtle)',
        status: s.enrollmentStatus && s.enrollmentStatus !== 'ACTIVE' ? STATUS[s.enrollmentStatus] : null,
        key: normalize(`${name} ${s.documentId}`),
      };
    }),
  );

  protected readonly filtered = computed(() => {
    const q = normalize(this.search().trim());
    return q ? this.rows().filter((r) => r.key.includes(q)) : this.rows();
  });
}
