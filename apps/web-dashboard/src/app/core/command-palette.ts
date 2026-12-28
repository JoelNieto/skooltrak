import { Icon, UiIconName } from '#/ui';
import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, debounce, distinctUntilChanged, map, Observable, of, startWith, switchMap, timer } from 'rxjs';
import Auth from '../auth/auth';
import { KEY_PATTERN } from '../assignments/assignment-key';
import { I18n } from './i18n/i18n';
import { NavPages } from './nav-pages';
import { PaginatedResponse } from './pagination-meta';

/** The kinds of record the palette searches, besides pages. */
export type SearchKind = 'students' | 'courses' | 'assignments' | 'groups';
type Kind = 'pages' | SearchKind;

const ORDER: Kind[] = ['pages', 'students', 'courses', 'assignments', 'groups'];
/** `assignments` is the icon of the sidebar's *Asignaciones* (see `nav-pages.ts`). */
const ICONS: Record<SearchKind, UiIconName> = {
  students: 'users',
  courses: 'book-open',
  assignments: 'bookmark',
  groups: 'users',
};

/** `GET /api/v1/students` answers admins and teachers only (STAFF_ROLES); office staff get a 403. */
const STUDENT_LIST_ROLES = ['ORG_ADMIN', 'ADMIN', 'SYSADMIN', 'TEACHER'];
/** Roles that get the palette; students and parents do not. */
const PALETTE_ROLES = [...STUDENT_LIST_ROLES, 'STAFF'];

export const MIN_QUERY_LENGTH = 2;
export const DEBOUNCE_MS = 200;
const RESULTS_PER_KIND = 5;

/** Case- and accent-insensitive, so "matematicas" finds "Matemáticas". */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/** The query is a prefix of one of the words of `text` ("asig" finds "Asignaciones", "ana" does not find "Canales"). */
const startsAWord = (query: string, text: string) =>
  ` ${normalize(text)
    .split(/[^\p{L}\p{N}°]+/u)
    .join(' ')}`.includes(` ${query}`);

type PersonName = { firstName?: string | null; fatherName?: string | null };
type StudentItem = { id: string; name?: string | null; classGroup?: { name: string } | null } & PersonName;
type CourseItem = {
  id: string;
  name: string;
  studyPlan?: { name: string; shortName?: string | null } | null;
  teacher?: PersonName | null;
};
/** One row of `GET /api/v1/assignments/mentionable`. */
type AssignmentItem = { id: string; key: string; title: string; courseName?: string | null };
type GroupItem = { id: string; name: string; studyPlan?: { name: string } | null };

export type PaletteOption = {
  id: string;
  label: string;
  context?: string;
  icon: UiIconName;
  link: string[];
};

type SearchState = { status: 'idle' | 'loading' | 'ok' | 'error'; options: PaletteOption[] };
const IDLE: SearchState = { status: 'idle', options: [] };
const LOADING: SearchState = { status: 'loading', options: [] };

type PaletteGroup = { kind: Kind; title: string; options: PaletteOption[]; error: boolean };

/** When the query is a whole key (`mat7-12`), the assignment with that key comes first; the rest keep their order. */
function exactKeyFirst<T extends { key: string }>(items: T[], term: string): T[] {
  if (!KEY_PATTERN.test(term)) return items;
  const key = term.toUpperCase();
  return [...items.filter((i) => i.key.toUpperCase() === key), ...items.filter((i) => i.key.toUpperCase() !== key)];
}

const personName = (p?: PersonName | null) => [p?.firstName, p?.fatherName].filter(Boolean).join(' ');

/** Opens and closes the palette, and knows which kinds of result the signed-in user may ask for. */
@Injectable({ providedIn: 'root' })
export class CommandPalette {
  readonly #auth = inject(Auth);

  readonly isOpen = signal(false);
  /** Where focus was when the palette opened, to put it back on close. */
  #returnFocus: HTMLElement | null = null;

  /** "⌘K" on Apple platforms, "Ctrl K" elsewhere. */
  readonly shortcutLabel = isApplePlatform() ? '⌘K' : 'Ctrl K';

  /** Admins, teachers and office staff; students and parents get no palette and no shortcut. */
  readonly available = computed(() => PALETTE_ROLES.includes(this.#auth.role() ?? ''));

  /** BR-DSG-001.5: a kind is requested only when the user holds its permission (and the role the endpoint takes). */
  readonly kinds = computed((): SearchKind[] => {
    if (!this.available()) return [];
    const kinds: SearchKind[] = [];
    if (STUDENT_LIST_ROLES.includes(this.#auth.role() ?? '') && this.#auth.hasPermission('VIEW_STUDENTS')) {
      kinds.push('students');
    }
    if (this.#auth.hasPermission('VIEW_COURSES')) kinds.push('courses');
    // ACA-003 FR .5: office staff lack VIEW_ASSIGNMENTS, so they get no group and no request.
    if (this.#auth.hasPermission('VIEW_ASSIGNMENTS')) kinds.push('assignments');
    if (this.#auth.hasPermission('VIEW_CLASS_GROUPS')) kinds.push('groups');
    return kinds;
  });

  show(): void {
    if (!this.available() || this.isOpen()) return;
    const active = document.activeElement;
    this.#returnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
    this.isOpen.set(true);
  }

  close(): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
  }

  /** Called once the dialog has closed (focus cannot move out of a modal dialog before that). */
  restoreFocus(): void {
    const target = this.#returnFocus;
    this.#returnFocus = null;
    target?.focus();
  }

  toggle(): void {
    if (this.isOpen()) this.close();
    else this.show();
  }

  /** The dashboard shell's `document:keydown`: ⌘K / Ctrl K toggles; ignored while an IME composes. */
  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() !== 'k') return;
    if (!this.available()) return;
    event.preventDefault();
    this.toggle();
  }
}

function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /Mac|iPhone|iPad|iPod/i.test(nav.userAgentData?.platform ?? nav.platform ?? nav.userAgent ?? '');
}

/**
 * DSG-001-S09: the ⌘K palette. A modal dialog with an ARIA combobox: the input keeps focus and points at the
 * active option with `aria-activedescendant`; results are one listbox with a group per kind.
 */
@Component({
  selector: 'app-command-palette',
  imports: [Icon],
  styles: `
    dialog {
      animation: palette-in 120ms ease-out;
    }
    @media (prefers-reduced-motion: reduce) {
      dialog {
        animation: none;
      }
    }
    @keyframes palette-in {
      from {
        opacity: 0;
      }
    }
  `,
  template: `
    <dialog
      #dialog
      data-testid="command-palette"
      [attr.aria-label]="t('palette.dialog')"
      class="m-auto mt-[12vh] w-[min(40rem,calc(100vw-2rem))] overflow-hidden rounded-box border border-line bg-surface-1 p-0 text-ink shadow-[var(--ui-shadow-float)] backdrop:bg-black/40"
      (close)="onNativeClose()"
      (cancel)="$event.preventDefault(); palette.close()"
    >
      <div class="flex max-h-[70vh] flex-col">
        <div class="flex items-center gap-3 border-b border-line px-4">
          <ui-icon name="search" class="text-xl text-ink-subtle" />
          <input
            #input
            type="text"
            role="combobox"
            [attr.aria-label]="t('palette.input')"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="command-palette-results"
            [attr.aria-activedescendant]="active()?.id ?? null"
            autocomplete="off"
            spellcheck="false"
            [placeholder]="t('palette.placeholder')"
            class="h-12 w-full bg-transparent text-base text-ink-strong outline-none placeholder:text-ink-subtle"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
            (keydown)="onInputKeydown($event)"
          />
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto p-2">
          <div id="command-palette-results" role="listbox" [attr.aria-label]="t('palette.results')">
            @for (group of groups(); track group.kind) {
              <div role="group" [attr.aria-labelledby]="'command-palette-g-' + group.kind" class="pb-2 last:pb-0">
                <div
                  role="presentation"
                  [id]="'command-palette-g-' + group.kind"
                  class="px-2 py-1.5 text-xs font-semibold text-ink-subtle"
                >
                  {{ group.title }}
                </div>
                @for (option of group.options; track option.id) {
                  <div
                    role="option"
                    [id]="option.id"
                    [attr.aria-selected]="option.id === active()?.id"
                    tabindex="-1"
                    (click)="choose(option)"
                    (keydown.enter)="choose(option)"
                    (mousemove)="activeId.set(option.id)"
                    class="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2"
                    [class]="option.id === active()?.id ? 'bg-action-subtle text-ink-strong' : 'text-ink'"
                  >
                    <ui-icon [name]="option.icon" class="text-lg text-ink-subtle" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-medium">{{ option.label }}</span>
                      @if (option.context) {
                        <span class="block truncate text-xs text-ink-muted">{{ option.context }}</span>
                      }
                    </span>
                  </div>
                }
                @if (group.error) {
                  <div
                    role="option"
                    aria-disabled="true"
                    aria-selected="false"
                    class="px-2 py-2 text-sm text-ink-muted"
                  >
                    {{ t('palette.searchFailed', { group: group.title }) }}
                  </div>
                }
              </div>
            }
          </div>
          @if (noResults()) {
            <p data-testid="command-palette-empty" class="px-2 py-6 text-center text-sm text-ink-muted">
              {{ t('palette.noResults', { query: query().trim() }) }}
            </p>
          } @else if (searching()) {
            <p class="px-2 py-2 text-xs text-ink-subtle">{{ t('palette.searching') }}</p>
          }
        </div>
        <div aria-live="polite" class="sr-only">{{ announcement() }}</div>
      </div>
    </dialog>
  `,
})
export class CommandPaletteDialog {
  protected readonly palette = inject(CommandPalette);
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #pages = inject(NavPages);
  readonly #injector = inject(Injector);
  protected readonly t = inject(I18n).t;

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');

  readonly query = signal('');
  protected readonly activeId = signal<string | null>(null);

  /**
   * The trimmed query once typing has paused: at once while it is too short to search, 200 ms after the last
   * keystroke otherwise. Every endpoint stream restarts from it, so an earlier keystroke's request is cancelled.
   */
  readonly #term$ = toObservable(this.query).pipe(
    map((q) => q.trim()),
    distinctUntilChanged(),
    debounce((q) => (q.length < MIN_QUERY_LENGTH ? of(0) : timer(DEBOUNCE_MS))),
  );
  readonly #settled = toSignal(this.#term$, { initialValue: '' });

  readonly #students = this.#search<StudentItem>('students', this.#page<StudentItem>('students'), (s) => ({
    id: s.id,
    label: s.name || personName(s),
    context: s.classGroup?.name,
    icon: ICONS.students,
    link: ['/students', s.id],
  }));
  readonly #courses = this.#search<CourseItem>('courses', this.#page<CourseItem>('courses'), (c) => ({
    id: c.id,
    label: c.name,
    context: [c.studyPlan?.shortName || c.studyPlan?.name, personName(c.teacher)].filter(Boolean).join(' · '),
    icon: ICONS.courses,
    link: ['/courses', c.id],
  }));
  /** ACA-003 FR .5: `mentionable` answers a plain array, already limited to what the caller may see. */
  readonly #assignments = this.#search<AssignmentItem>(
    'assignments',
    (term) =>
      this.#http
        .get<AssignmentItem[]>('/api/v1/assignments/mentionable', { params: { search: term } })
        .pipe(map((items) => exactKeyFirst(items ?? [], term))),
    (a) => ({
      id: a.id,
      label: a.title,
      context: [a.key, a.courseName].filter(Boolean).join(' · '),
      icon: ICONS.assignments,
      link: ['/assignments', a.key],
    }),
  );
  readonly #groups = this.#search<GroupItem>('groups', this.#page<GroupItem>('class-groups'), (g) => ({
    id: g.id,
    label: g.name,
    context: g.studyPlan?.name,
    icon: ICONS.groups,
    link: ['/groups', g.id],
  }));

  /** Pages filter as you type; with an empty field they are all the user's pages. */
  protected readonly pageOptions = computed((): PaletteOption[] => {
    const q = normalize(this.query());
    return this.#pages
      .pages()
      .filter((p) => !q || startsAWord(q, p.label) || startsAWord(q, p.context ?? ''))
      .map((p, i) => ({
        id: `command-palette-page-${i}`,
        label: p.label,
        context: p.context,
        icon: p.icon,
        link: p.link,
      }));
  });

  protected readonly groups = computed((): PaletteGroup[] => {
    const states: Record<SearchKind, SearchState> = {
      students: this.#students(),
      courses: this.#courses(),
      assignments: this.#assignments(),
      groups: this.#groups(),
    };
    const groups: PaletteGroup[] = [];
    for (const kind of ORDER) {
      const options = kind === 'pages' ? this.pageOptions() : states[kind].options;
      const error = kind !== 'pages' && states[kind].status === 'error';
      if (options.length || error) groups.push({ kind, title: this.t(`palette.${kind}`), options, error });
    }
    return groups;
  });

  protected readonly options = computed(() => this.groups().flatMap((g) => g.options));
  protected readonly active = computed(() => {
    const options = this.options();
    return options.find((o) => o.id === this.activeId()) ?? options[0] ?? null;
  });

  /** A search is still waiting for the pause or for its answers. */
  protected readonly searching = computed(() => {
    const term = this.query().trim();
    if (term.length < MIN_QUERY_LENGTH) return false;
    return (
      term !== this.#settled() ||
      [this.#students(), this.#courses(), this.#assignments(), this.#groups()].some((s) => s.status === 'loading')
    );
  });

  protected readonly noResults = computed(
    () => !!this.query().trim() && !this.searching() && this.groups().length === 0,
  );

  protected readonly announcement = computed(() => {
    if (this.noResults()) return this.t('palette.noResults', { query: this.query().trim() });
    if (this.searching()) return '';
    const n = this.options().length;
    return n === 1 ? this.t('palette.oneResult') : this.t('palette.manyResults', { count: n });
  });

  constructor() {
    effect(() => {
      const open = this.palette.isOpen();
      untracked(() => (open ? this.#present() : this.#dismiss()));
    });
    // A new query starts from the first result again.
    effect(() => {
      this.query();
      untracked(() => this.activeId.set(null));
    });
  }

  #dialogEl(): HTMLDialogElement {
    return this.dialog().nativeElement;
  }

  /** A paginated list endpoint (`{ data }`), asked for the first `RESULTS_PER_KIND` matches. */
  #page<T>(path: string) {
    return (term: string): Observable<T[]> =>
      this.#http
        .get<PaginatedResponse<T>>(`/api/v1/${path}`, { params: { search: term, pageSize: RESULTS_PER_KIND } })
        .pipe(map((res) => res.data ?? []));
  }

  /** One request per allowed endpoint; a failing one yields an `error` state without touching the others. */
  #search<T>(
    kind: SearchKind,
    request: (term: string) => Observable<T[]>,
    toOption: (item: T) => Omit<PaletteOption, 'id'> & { id: string },
  ) {
    return toSignal(
      this.#term$.pipe(
        switchMap((term): Observable<SearchState> => {
          if (term.length < MIN_QUERY_LENGTH || !this.palette.kinds().includes(kind)) return of(IDLE);
          return request(term).pipe(
            map(
              (items): SearchState => ({
                status: 'ok',
                options: items.slice(0, RESULTS_PER_KIND).map((item) => {
                  const option = toOption(item);
                  return { ...option, id: `command-palette-${kind}-${option.id}` };
                }),
              }),
            ),
            catchError(() => of<SearchState>({ status: 'error', options: [] })),
            startWith(LOADING),
          );
        }),
      ),
      { initialValue: IDLE, injector: this.#injector },
    );
  }

  #present(): void {
    this.query.set('');
    const dialog = this.#dialogEl();
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    afterNextRender(() => this.input().nativeElement.focus(), { injector: this.#injector });
  }

  #dismiss(): void {
    const dialog = this.#dialogEl();
    if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    this.palette.restoreFocus();
  }

  /** The dialog closed itself (its form, the browser): keep the service in step. */
  protected onNativeClose(): void {
    if (this.palette.isOpen()) this.palette.close();
  }

  protected onInputKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.#move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.#move(-1);
        break;
      case 'Enter': {
        event.preventDefault();
        const option = this.active();
        if (option) this.choose(option);
        break;
      }
      case 'Escape':
        event.preventDefault();
        this.palette.close();
        break;
    }
  }

  #move(delta: 1 | -1): void {
    const options = this.options();
    if (!options.length) return;
    const i = options.findIndex((o) => o.id === this.active()?.id);
    this.activeId.set(options[(i + delta + options.length) % options.length].id);
  }

  protected choose(option: PaletteOption): void {
    this.palette.close();
    void this.#router.navigate(option.link);
  }
}
