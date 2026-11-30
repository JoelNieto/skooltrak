import { Badge, BadgeTone, Icon, UiInputGroup } from '#/ui';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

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
    image?: string | null;
  } | null;
}

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  CANDIDATE: { label: 'Candidato', tone: 'info' },
  RETIRED: { label: 'Retirado', tone: 'warning' },
};

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** The group's students: a searchable list of cards linking to each profile. */
@Component({
  selector: 'app-group-students',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Badge, Icon, RouterLink, UiInputGroup],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <h2 class="font-display text-xl font-medium text-ink-strong">Estudiantes</h2>
          <p class="text-sm text-ink-muted">
            {{ rows().length }} {{ rows().length === 1 ? 'estudiante' : 'estudiantes' }}
            @if (search()) {
              · {{ filtered().length }} {{ filtered().length === 1 ? 'coincide' : 'coinciden' }}
            }
          </p>
        </div>
        <label uiInputGroup class="w-full sm:w-80">
          <ui-icon name="search" />
          <input
            class="pl-0"
            type="search"
            placeholder="Buscar por nombre o cédula"
            aria-label="Buscar estudiantes"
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
                @if (student.image) {
                  <img [src]="student.image" alt="" class="size-10 shrink-0 rounded-full object-cover" />
                } @else {
                  <span
                    aria-hidden="true"
                    class="grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white"
                    [style.background]="student.color"
                    >{{ student.initials }}</span
                  >
                }
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span class="truncate text-sm font-semibold text-ink-strong">{{ student.name }}</span>
                  <span class="truncate font-mono text-xs text-ink-muted">{{ student.documentId || '—' }}</span>
                </span>
                @if (student.status; as status) {
                  <span uiBadge size="sm" [tone]="status.tone">{{ status.label }}</span>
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
            {{ search() ? 'Ningún estudiante coincide con la búsqueda.' : 'Este grupo aún no tiene estudiantes.' }}
          </p>
        </div>
      }
    </div>
  `,
})
export default class GroupStudents {
  readonly students = input.required<GroupStudent[]>();
  readonly search = signal('');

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
        image: s.user?.image || null,
        status: s.enrollmentStatus ? (STATUS[s.enrollmentStatus] ?? null) : null,
        key: normalize(`${name} ${s.documentId}`),
      };
    }),
  );

  protected readonly filtered = computed(() => {
    const q = normalize(this.search().trim());
    return q ? this.rows().filter((r) => r.key.includes(q)) : this.rows();
  });
}
