import { RecipientChild, RecipientChoice, RecipientSheet, RecipientState, SheetRecipient } from '@/ui';
import { DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { HttpClient } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { Session } from '../core/session';

/** Inicio's remembered child: *Escribir* starts on it (FR-MOB-003.3). */
const HOME_KEY = 'skooltrak.home.selection';

/** A child's recipients, loaded once while the sheet stays open. */
interface Loaded {
  state: RecipientState;
  recipients: SheetRecipient[];
}

const SCHOOL_PREFIX = 'school:';

/**
 * MOB-005-S03, FR-MOB-005.10 to .16: *Escribir*, in Mensajes and on a course's teacher card. Wraps the
 * presentational `ui-recipient-sheet`: it loads the guardian's children and, per child, the teachers
 * who accept parent messages and the schools whose inbox has a handler (COM-004 FR .1, .7), keeps
 * them (opening it again shows them at once and refreshes them; a refresh that fails leaves them), and on *Escribir a …* closes
 * and opens the composer full screen (`/messages/new`, `NewMessage`). The sheet starts on
 * `forChild` (the teacher card's child), else on Inicio's remembered child, the default child or the
 * first; `toTeacher` pre-chooses that teacher. The teacher and school lists are not part of the offline
 * cache (`offline.interceptor.ts` leaves them out): offline, the sheet shows only what it already
 * loaded since the app started, and the button waits for a signal (FR-MOB-005.16). Their photos are
 * signed URLs; one that no longer loads falls back to initials (COM-006 FR .4).
 */
@Component({
  selector: 'mob-new-message-sheet',
  imports: [RecipientSheet],
  template: `
    <ui-recipient-sheet
      [children]="items()"
      [(child)]="child"
      [recipients]="current().recipients"
      [recipient]="toTeacher() ?? null"
      [state]="state()"
      [offline]="connectivity.offline()"
      [(open)]="open"
      (confirm)="confirm($event)"
      (retry)="retry()"
    />
  `,
})
export class NewMessageSheet {
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #session = inject(Session);
  readonly #destroyRef = inject(DestroyRef);
  protected readonly connectivity = inject(Connectivity);

  /** Whether the sheet is open; two-way bindable. */
  readonly open = model(false);
  /** The child to start on (the teacher card's), if still linked. */
  readonly forChild = input<string | undefined>();
  /** The teacher (their user id) to have chosen on opening. */
  readonly toTeacher = input<string | undefined>();

  /** Nothing is requested until the sheet is first opened; every later opening reloads it. */
  readonly #used = signal(false);

  protected readonly children = rxResource({
    params: () => (this.#used() ? true : undefined),
    stream: () => this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
  });

  /**
   * The children, once loaded (`value()` throws while the resource is in error). A failed reload keeps
   * the last answer, so the sheet still opens from what was loaded (FR-MOB-005.16).
   */
  readonly #loaded = linkedSignal<ParentChildrenResponse | undefined, ParentChildrenResponse | undefined>({
    source: () => (this.children.hasValue() ? this.children.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected readonly items = computed<RecipientChild[]>(() =>
    (this.#loaded()?.children ?? []).map((c, colorIndex) => ({
      id: c.studentId,
      name: c.name,
      group: c.classGroup?.name ?? null,
      school: { id: c.school.id, name: c.school.name },
      colorIndex,
    })),
  );

  /** FR-MOB-005.11: the preset child, else Inicio's, else the default, else the first; starts over each time it opens. */
  protected readonly child = linkedSignal<{ open: boolean; list: RecipientChild[] }, string>({
    source: () => ({ open: this.open(), list: this.items() }),
    computation: ({ list }, previous) => {
      if (!list.length) return '';
      // Keep a choice made while the sheet stays open (the list only changes on reload).
      if (previous?.value && list.some((c) => c.id === previous.value) && previous.source.open) return previous.value;
      const linked = (id: string | null | undefined) => (id && list.some((c) => c.id === id) ? id : null);
      return (
        linked(this.forChild()) ?? linked(this.#remembered()) ?? linked(this.#loaded()?.defaultStudentId) ?? list[0].id
      );
    },
  });

  /** Kept per child across openings: the sheet opens from it, then refreshes each child once per opening. */
  readonly #lists = signal<Record<string, Loaded>>({});

  /** The children whose lists were requested during this opening. */
  readonly #refreshed = new Set<string>();

  protected readonly current = computed<Loaded>(() => this.#lists()[this.child()] ?? { state: 'loading', recipients: [] });

  protected readonly state = computed<RecipientState>(() => {
    if (!this.#loaded()) return this.children.error() ? 'error' : 'loading';
    return this.current().state;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => (this.#used() ? this.children.reload() : this.#used.set(true)));
    });
    effect(() => {
      const id = this.child();
      if (!this.open()) {
        this.#refreshed.clear();
        return;
      }
      if (!id || this.#refreshed.has(id)) return;
      this.#refreshed.add(id);
      untracked(() => this.#load(id));
    });
  }

  #load(studentId: string): void {
    // What was loaded stays on screen while it refreshes, and when the refresh fails (offline).
    const kept = this.#lists()[studentId];
    if (kept?.state !== 'ready') this.#set(studentId, { state: 'loading', recipients: [] });
    const params = { studentId };
    forkJoin({
      teachers: this.#http.get<DirectTeacher[]>('/api/v1/communication/direct/teachers', { params }),
      // The school isn't offered when it can't be reached; the teachers still are.
      schools: this.#http
        .get<DirectInboxSchool[]>('/api/v1/communication/direct/schools', { params })
        .pipe(catchError(() => of([] as DirectInboxSchool[]))),
    })
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe({
        next: ({ teachers, schools }) =>
          this.#set(studentId, {
            state: 'ready',
            recipients: [
              ...teachers.map<SheetRecipient>((t) => ({
                id: t.userId,
                kind: 'teacher',
                name: t.name,
                courses: t.courses,
                homeroomOf: t.homeroomOf,
                officeHours: t.officeHours,
                imageUrl: t.imageUrl ?? null,
                color: t.color ?? null,
              })),
              // COM-004 FR .7, BR .4: offered only once the school has a handler (the API says so).
              ...schools.map<SheetRecipient>((s) => ({
                id: SCHOOL_PREFIX + s.id,
                kind: 'school',
                name: s.name,
                logoUrl: s.logoUrl ?? null,
                primaryColor: s.primaryColor ?? null,
              })),
            ],
          }),
        error: () => {
          if (kept?.state !== 'ready') this.#set(studentId, { state: 'error', recipients: [] });
        },
      });
  }

  #set(studentId: string, loaded: Loaded): void {
    this.#lists.update((lists) => ({ ...lists, [studentId]: loaded }));
  }

  protected retry(): void {
    if (this.children.error()) {
      this.children.reload();
      return;
    }
    const id = this.child();
    if (id) this.#load(id);
  }

  /** FR-MOB-005.15: the composer opens full screen on the recipient; the sheet has closed. */
  protected confirm({ childId, recipient }: RecipientChoice): void {
    void this.#router.navigate(['/messages/new'], {
      queryParams:
        recipient.kind === 'school'
          ? { forChild: childId, toSchool: recipient.id.slice(SCHOOL_PREFIX.length) }
          : { forChild: childId, toTeacher: recipient.id },
    });
  }

  #remembered(): string | null {
    const userId = this.#session.user()?.id;
    if (!userId) return null;
    try {
      return localStorage.getItem(`${HOME_KEY}.${userId}`);
    } catch {
      return null;
    }
  }
}
