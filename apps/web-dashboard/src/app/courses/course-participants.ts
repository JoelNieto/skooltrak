import { Badge, EmptyState, Icon, UiInputGroup } from '#/ui';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import Auth from '../auth/auth';
import { PersonPhoto } from '../core/person-photo';
import { studentPhotoUrls } from '../core/student-photo-urls';
import { I18n } from '../core/i18n/i18n';
import { COURSE_TEXTS } from './i18n/course.texts';

/** `GET /api/v1/courses/:id/participants` (ACA-001-S08, FR .15). */
export interface CourseParticipants {
  teachers: { id: string; name: string; initials: string; color: string | null; roles: ('TEACHER' | 'HOMEROOM')[] }[];
  students: { id: string; name: string; initials: string }[];
  count: number;
}

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * *Participantes* (ACA-001 FR .15): the course's teachers, labelled *Docente* / *Docente consejero*,
 * and its students, names and initials only (BR .13), with a name search. Parents get teachers only.
 */
@Component({
  selector: 'app-course-participants',
  imports: [Badge, EmptyState, Icon, PersonPhoto, RouterLink, UiInputGroup],
  template: `
    <label uiInputGroup class="mb-4 w-72!">
      <ui-icon name="search" />
      <input
        type="search"
        [placeholder]="t('participants.search')"
        [attr.aria-label]="t('participants.searchLabel')"
        [value]="query()"
        (input)="query.set($any($event.target).value)"
      />
    </label>

    <section aria-labelledby="participants-teachers" class="mb-6">
      <h3 id="participants-teachers" class="mb-2 text-sm font-semibold text-ink-strong">{{ t('participants.teachers') }}</h3>
      <ul class="flex flex-col">
        @for (teacher of teachers(); track teacher.id) {
          <li class="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
            <div class="avatar avatar-placeholder" aria-hidden="true">
              <div class="w-8 rounded-full text-white" [style.background]="teacher.color ?? 'var(--ui-ink-subtle)'">
                <span class="text-xs">{{ teacher.initials }}</span>
              </div>
            </div>
            @if (auth.hasPermission('VIEW_TEACHERS')) {
              <a class="link link-hover flex min-h-11 flex-1 items-center text-sm text-ink-strong" [routerLink]="['/teachers', teacher.id]">{{ teacher.name }}</a>
            } @else {
              <span class="flex-1 text-sm text-ink-strong">{{ teacher.name }}</span>
            }
            @for (role of teacher.roles; track role) {
              <span uiBadge size="sm" [tone]="role === 'HOMEROOM' ? 'info' : 'neutral'">{{ t(role === 'HOMEROOM' ? 'participants.HOMEROOM' : 'participants.TEACHER') }}</span>
            }
          </li>
        } @empty {
          <li class="text-sm text-ink-muted">
            {{ query() ? t('participants.noTeacherMatch') : t('participants.noTeacher') }}
          </li>
        }
      </ul>
    </section>

    @if (data().students.length) {
      <section aria-labelledby="participants-students">
        <h3 id="participants-students" class="mb-2 text-sm font-semibold text-ink-strong">
          {{ t('participants.students') }} <span class="font-normal text-ink-muted">· {{ data().students.length }}</span>
        </h3>
        <ul class="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (student of students(); track student.id) {
            <li class="flex items-center gap-3 border-t border-line py-2">
              <app-person-photo size="sm" [url]="photoUrls()[student.id]" [name]="student.name" [initials]="student.initials" />
              <span class="text-sm text-ink">{{ student.name }}</span>
            </li>
          } @empty {
            <li class="col-span-full text-sm text-ink-muted">{{ t('participants.noStudentMatch') }}</li>
          }
        </ul>
      </section>
    } @else if (!data().teachers.length) {
      <lib-empty-state [title]="t('participants.empty')" [description]="t('participants.emptyText')" icon="users" />
    }
  `,
})
export class CourseParticipantsList {
  protected readonly t = inject(I18n).area(COURSE_TEXTS);
  readonly data = input.required<CourseParticipants>();
  /** Teachers' names open their profile for whoever may read it (PPL-003-S02: families reach it from the course). */
  protected readonly auth = inject(Auth);
  protected readonly query = signal('');
  /** Official photos the caller may see (PPL-001 BR .7); a classmate or parent gets none, so initials show. */
  protected readonly photoUrls = studentPhotoUrls(() => this.data().students.map((s) => s.id));

  protected readonly teachers = computed(() =>
    this.data().teachers.filter((t) => fold(t.name).includes(fold(this.query().trim()))),
  );
  protected readonly students = computed(() =>
    this.data().students.filter((s) => fold(s.name).includes(fold(this.query().trim()))),
  );
}
