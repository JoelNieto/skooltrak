import { Alert } from '#/ui/alert';
import { Chip } from '#/ui/chip';
import { UiField, UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { OptionGroup } from '#/ui/option-row';
import { RecipientChild, RecipientChoice, RecipientPhase, RecipientSheet, RecipientState, SheetRecipient } from '@/ui';
import { DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { Connectivity } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { Session } from '../core/session';
import { canSendFirst, existingTeacherConversation, sendFirstMessage } from './first-message';
import { MentionField } from './mention-field';
import { draftKey, NewMessageDrafts } from './new-message-drafts';
import { sendErrorText } from './send-error';

/** Inicio's remembered child: *Escribir* starts on it (FR-MOB-003.3). */
const HOME_KEY = 'skooltrak.home.selection';

/** A child's recipients, loaded once while the sheet stays open. */
interface Loaded {
  state: RecipientState;
  recipients: SheetRecipient[];
  /** The schools' categories, by recipient id (a school's message asks for one). */
  categories: Record<string, { id: string; name: string }[]>;
}

/** Who the message in the write step goes to, about which child. */
interface Target {
  childId: string;
  recipient: SheetRecipient;
}

const SCHOOL_PREFIX = 'school:';

/**
 * MOB-005-S03, FR-MOB-005.10 to .16, and COM-006-S06, FR-COM-006.13: *Escribir*, in Mensajes and on a
 * course's teacher card. Wraps the presentational `ui-recipient-sheet`: it loads the guardian's
 * children and, per child, the teachers who accept parent messages and the schools whose inbox has a
 * handler (COM-004 FR .1, .7), keeps them (opening it again shows them at once and refreshes them; a
 * refresh that fails leaves them). The sheet starts on `forChild` (the teacher card's child), else on
 * Inicio's remembered child, the default child or the first; `toTeacher` pre-chooses that teacher. The
 * teacher and school lists are not part of the offline cache (`offline.interceptor.ts` leaves them out):
 * offline, the sheet shows only what it already loaded since the app started, and the button waits for
 * a signal (FR-MOB-005.16). Their photos are signed URLs; one that no longer loads falls back to
 * initials (COM-006 FR .4).
 *
 * On *Escribir a …* (COM-006 FR .13, BR .7; the full-screen `/messages/new` is gone):
 * - a teacher the guardian already talks to about that child (`GET direct`, COM-004 BR .1-.3): the
 *   sheet closes and that conversation opens, unless a note about an assignment (`about`) was asked for;
 * - otherwise the list folds to *Para · nombre · Cambiar* and the message is written here: *Atiende*
 *   when set, the school's category and subject, the box (with `#` mentions of the child), who sees it,
 *   and *Enviar* (same calls and validation as before, `first-message.ts`). Success closes the sheet and
 *   opens the conversation; a failure keeps the sheet and the draft, with the reason above the button.
 * - what was typed is kept per recipient and child in `NewMessageDrafts` when the sheet closes or on
 *   *Cambiar*, restored when the same recipient is chosen again, and dropped when it is sent (Q1).
 * - `about` (MOB-003-S08's *Escribir* on an assignment) goes straight to the write step for `toTeacher`
 *   once their list is loaded, with the note started.
 */
@Component({
  selector: 'mob-new-message-sheet',
  imports: [Alert, Chip, Icon, MentionField, OptionGroup, RecipientSheet, UiField, UiInput],
  template: `
    <ui-recipient-sheet
      [children]="items()"
      [(child)]="child"
      [recipients]="current().recipients"
      [recipient]="toTeacher() ?? null"
      [state]="state()"
      [offline]="connectivity.offline()"
      [phase]="phase()"
      [error]="failed()"
      [sendDisabled]="!canSend()"
      [sending]="sending()"
      [(open)]="open"
      (confirm)="confirm($event)"
      (retry)="retry()"
      (closed)="onClosed()"
      (changeRecipient)="change()"
      (send)="send()"
    >
      <div uiRecipientMessage class="flex flex-col gap-3 px-4 pb-4" data-testid="new-message">
        @if (target(); as t) {
          @if (t.recipient.kind === 'teacher' && t.recipient.officeHours) {
            <p class="m-0 text-sm text-ink-muted" data-testid="office-hours">Atiende {{ t.recipient.officeHours }}</p>
          }
          @if (t.recipient.kind === 'school') {
            <!-- COM-004 FR .7, .16: the category is required. -->
            <div uiOptionGroup aria-label="Categoría" class="flex flex-wrap gap-2">
              @for (k of categories(); track k.id) {
                <button
                  uiChip
                  radio
                  class="min-h-11"
                  type="button"
                  [pressed]="categoryId() === k.id"
                  (click)="categoryId.set(k.id)"
                >
                  {{ k.name }}
                </button>
              }
            </div>
            <ui-field label="Asunto">
              <input
                uiInput
                name="subject"
                maxlength="120"
                placeholder="Por ejemplo: Certificado de notas"
                [value]="subject()"
                (input)="subject.set($any($event.target).value)"
              />
            </ui-field>
          }
          <ui-field label="Mensaje">
            <textarea
              #bodyBox
              uiInput
              name="body"
              rows="4"
              maxlength="5000"
              placeholder="Escribe tu mensaje…"
              [mobMention]="{ studentId: t.childId }"
              [value]="body()"
              (input)="body.set($any($event.target).value)"
            ></textarea>
          </ui-field>
          <p class="m-0 text-sm text-ink-muted" data-testid="who-sees">
            {{
              t.recipient.kind === 'school'
                ? 'Te responde el personal de la escuela.'
                : 'Solo lo ven tú y ' + t.recipient.name + '.'
            }}
          </p>
        } @else if (gone()) {
          <!-- The teacher no longer accepts parent messages, or the school lost its handler (BR-MOB-005.1). -->
          <div uiAlert tone="warning" data-testid="recipient-gone">
            <ui-icon name="info" />
            <span>Este docente no recibe mensajes nuevos de acudientes.</span>
          </div>
        }
      </div>
    </ui-recipient-sheet>
  `,
})
export class NewMessageSheet {
  readonly #http = inject(HttpClient);
  readonly #router = inject(Router);
  readonly #session = inject(Session);
  readonly #destroyRef = inject(DestroyRef);
  readonly #injector = inject(Injector);
  readonly #drafts = inject(NewMessageDrafts);
  readonly #haptics = inject(Haptics);
  protected readonly connectivity = inject(Connectivity);

  /** Whether the sheet is open; two-way bindable. */
  readonly open = model(false);
  /** The child to start on (the teacher card's), if still linked. */
  readonly forChild = input<string | undefined>();
  /** The teacher (their user id) to have chosen on opening. */
  readonly toTeacher = input<string | undefined>();
  /** What the message is about (an assignment's title, MOB-003-S08): `toTeacher` goes straight to the write step with it. */
  readonly about = input<string | undefined>();

  /** `choose` the recipient, or `write` the message to them (COM-006 FR .13). */
  protected readonly phase = signal<RecipientPhase>('choose');
  /** Who the message in the write step is for. */
  protected readonly target = signal<Target | null>(null);
  /** The pre-chosen teacher no longer accepts messages: the write step says so. */
  protected readonly gone = signal(false);
  protected readonly body = signal('');
  protected readonly subject = signal('');
  protected readonly categoryId = signal('');
  protected readonly sending = signal(false);
  protected readonly failed = signal<string | null>(null);
  protected readonly bodyBox = viewChild<ElementRef<HTMLTextAreaElement>>('bodyBox');

  /** The draft key of the recipient being written to; null when nothing is being written. */
  #key: string | null = null;
  /** What the box started with (the note about an assignment): not a draft by itself. */
  #prefill = '';
  /** `about` was applied during this opening. */
  #aboutDone = false;
  /** The existing-conversation check is running. */
  #checking = false;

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

  protected readonly current = computed<Loaded>(
    () => this.#lists()[this.child()] ?? { state: 'loading', recipients: [], categories: {} },
  );

  protected readonly categories = computed(() => {
    const t = this.target();
    return t?.recipient.kind === 'school' ? (this.current().categories[t.recipient.id] ?? []) : [];
  });

  protected readonly canSend = computed(() => {
    const t = this.target();
    if (!t) return false;
    return canSendFirst(t.recipient.kind, {
      body: this.body(),
      subject: this.subject(),
      categoryId: this.categoryId(),
    });
  });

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
    // MOB-003-S08: a note about an assignment goes straight to writing to that teacher, once their list is in.
    effect(() => {
      if (!this.open() || this.#aboutDone || !this.about()?.trim() || !this.toTeacher()) return;
      if (this.state() !== 'ready') return;
      const childId = this.child();
      const recipients = this.current().recipients;
      untracked(() => {
        this.#aboutDone = true;
        const teacher = recipients.find((r) => r.kind === 'teacher' && r.id === this.toTeacher());
        if (teacher) this.#enter({ childId, recipient: teacher });
        else {
          this.gone.set(true);
          this.phase.set('write');
        }
      });
    });
  }

  #load(studentId: string): void {
    // What was loaded stays on screen while it refreshes, and when the refresh fails (offline).
    const kept = this.#lists()[studentId];
    if (kept?.state !== 'ready') this.#set(studentId, { state: 'loading', recipients: [], categories: {} });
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
            categories: Object.fromEntries(schools.map((s) => [SCHOOL_PREFIX + s.id, s.categories])),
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
          if (kept?.state !== 'ready') this.#set(studentId, { state: 'error', recipients: [], categories: {} });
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

  /** `about` applies to the teacher it was asked for, only. */
  #aboutNote(recipient: SheetRecipient): string {
    const about = this.about()?.trim();
    return about && recipient.kind === 'teacher' && recipient.id === this.toTeacher()
      ? `Sobre la tarea «${about}»: `
      : '';
  }

  /**
   * FR-COM-006.13: a teacher with a conversation about that child opens it (the sheet closes); anyone
   * else is written to here.
   */
  protected async confirm({ childId, recipient }: RecipientChoice): Promise<void> {
    if (this.#checking) return;
    if (recipient.kind === 'teacher' && !this.#aboutNote(recipient)) {
      this.#checking = true;
      try {
        const existing = await existingTeacherConversation(this.#http, recipient.id, childId);
        if (existing) {
          this.open.set(false);
          void this.#router.navigate(['/messages/direct', existing]);
          return;
        }
      } finally {
        this.#checking = false;
      }
    }
    this.#enter({ childId, recipient });
  }

  /** Switches to the write step on this recipient, restoring what was typed for them (Q1) or the note. */
  #enter(target: Target): void {
    const { childId, recipient } = target;
    const key = draftKey(
      recipient.kind,
      recipient.id.slice(recipient.kind === 'school' ? SCHOOL_PREFIX.length : 0),
      childId,
    );
    const draft = this.#drafts.get(key);
    const categories = this.#lists()[childId]?.categories[recipient.id] ?? [];
    this.#prefill = this.#aboutNote(recipient);
    this.body.set(draft?.body ?? this.#prefill);
    this.subject.set(draft?.subject ?? '');
    this.categoryId.set(categories.some((k) => k.id === draft?.categoryId) ? (draft?.categoryId ?? '') : '');
    this.failed.set(null);
    this.gone.set(false);
    this.#key = key;
    this.target.set(target);
    this.phase.set('write');
    // FR-COM-006.13: the cursor is in the message box (the school asks for its category and subject first).
    afterNextRender(() => this.bodyBox()?.nativeElement.focus(), { injector: this.#injector });
  }

  /** Keeps what is typed under the recipient's key; nothing typed (or only the note) forgets it. */
  #stash(): void {
    if (!this.#key) return;
    const body = this.body().trim() === this.#prefill.trim() ? '' : this.body();
    this.#drafts.set(this.#key, { body, subject: this.subject(), categoryId: this.categoryId() });
  }

  /** *Cambiar*: back to the list, the text kept for this recipient. */
  protected change(): void {
    this.#stash();
    this.#key = null;
    this.target.set(null);
    this.gone.set(false);
    this.failed.set(null);
    this.phase.set('choose');
  }

  /** The sheet shut, however: keeps the draft and starts over for the next opening. */
  protected onClosed(): void {
    this.#stash();
    this.#key = null;
    this.target.set(null);
    this.gone.set(false);
    this.failed.set(null);
    this.sending.set(false);
    this.phase.set('choose');
    this.#aboutDone = false;
  }

  /** BR-COM-006.7: the same calls and validation as the old composer; a failure keeps the sheet and the draft. */
  protected async send(): Promise<void> {
    const t = this.target();
    const key = this.#key;
    if (!t || !key || !this.canSend() || this.sending() || this.connectivity.offline()) return;
    this.sending.set(true);
    this.failed.set(null);
    try {
      const id = await sendFirstMessage(
        this.#http,
        t.recipient.kind === 'teacher' ? { kind: 'teacher', teacherUserId: t.recipient.id } : { kind: 'school' },
        t.childId,
        { body: this.body(), subject: this.subject(), categoryId: this.categoryId() },
      );
      this.#haptics.success();
      this.#drafts.delete(key);
      this.#key = null;
      this.open.set(false);
      void this.#router.navigate(['/messages/direct', id]);
    } catch (error) {
      this.failed.set(sendErrorText(error));
      this.#haptics.error();
    } finally {
      this.sending.set(false);
    }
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
