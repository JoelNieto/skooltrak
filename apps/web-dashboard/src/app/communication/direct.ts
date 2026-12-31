import {
  Alert,
  Avatar,
  AvatarStack,
  Badge,
  BadgeTone,
  Button,
  EmptyState,
  Icon,
  MessageBubble,
  PageHeader,
  Skeleton,
  Spinner,
  Composer,
  ThreadScrollPane,
  UiInputGroup,
  UiTab,
  UiTabList,
  UiTabs,
  normalizeSearch,
  PersonRow,
  Sheet,
  Formats,
} from '#/ui';
import {
  DirectConversationDetail,
  DirectConversationSummary,
  ParentInboxStatusKey,
  dayLabel,
  shortWhen,
  timeText,
} from '@/shared';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import Auth from '../auth/auth';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { actionError, isRefusal } from './action-error';
import { lastLoaded } from './last-loaded';
import { injectAssignmentMentions } from './assignment-mention-source';
import { CommunicationApi } from './communication-api';
import { mediaQuery } from '../core/media-query';
import { DirectDetails, readDetailsOpen, writeDetailsOpen } from './direct-details';
import { counterpartFace, senderFace, studentChip, studentFace, threadRuns } from './direct-faces';
import { DirectNewMessageDialog, NewMessageDrafts } from './direct-new-message-dialog';
import { DirectPreferencesDialog } from './direct-preferences-dialog';
import { DirectReportDialog } from './direct-report-dialog';
import { DIRECT_TEXTS } from './i18n/direct.texts';
import { onLanguageChange } from './on-language-change';

const API = '/api/v1/communication';
const REFRESH_MS = 15_000;

export const DIRECT_FILTERS = ['all', 'unread', 'toAnswer'] as const;
export type DirectFilter = (typeof DIRECT_FILTERS)[number];

/** FR .6: Sin leer holds the conversations with unread messages; Por responder those whose last message came from the other side. */
function inDirectFilter(c: DirectConversationSummary, f: DirectFilter): boolean {
  if (f === 'unread') return c.unread > 0;
  if (f === 'toAnswer') return c.lastFromCounterpart;
  return true;
}

function directFilterCounts(rows: DirectConversationSummary[]): Record<DirectFilter, number> {
  return { all: rows.length, unread: rows.filter((c) => inDirectFilter(c, 'unread')).length, toAnswer: rows.filter((c) => inDirectFilter(c, 'toAnswer')).length };
}

/** FR .6: the search looks in the person's name, the student's, the subject and the inbox category, ignoring case and accents. */
function matchesDirectSearch(c: DirectConversationSummary, term: string): boolean {
  const needle = normalizeSearch(term);
  if (!needle) return true;
  return [c.counterpart.name, c.student?.name, c.subject, c.category].some((text) => !!text && normalizeSearch(text).includes(needle));
}

/**
 * COM-003 direct messages (FR .12–.14): staff ↔ parent, one to one. Staff start conversations with
 * parents; since COM-004-S01 parents also start them with their children's teachers. Students never
 * reach this page (route needs COMMUNICATION_DIRECT, API refuses them).
 */
@Component({
  selector: 'app-direct',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Alert,
    Avatar,
    AvatarStack,
    PageHeader,
    RouterLink,
    Badge,
    Button,
    Icon,
    PersonRow,
    Skeleton,
    Spinner,
    UiTabs,
    UiTabList,
    UiTab,
    EmptyState,
    MessageBubble,
    Composer,
    ThreadScrollPane,
    UiInputGroup,
    FormsModule,
    Sheet,
    DirectDetails,
    DirectReportDialog,
    DirectNewMessageDialog,
    DirectPreferencesDialog,
  ],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('directMessages') }]"
      [title]="t('directMessages')"
      [subtitle]="isStaff() ? t('list.staffSubtitle') : t('list.parentSubtitle')"
      [actionLabel]="canStart() ? t('newMessage') : undefined"
      actionIcon="plus"
      (action)="newMessageOpen.set(true)"
    />

    <div class="relative flex flex-col lg:flex-row gap-4 lg:h-[calc(100vh-12rem)]">
      <!-- COM-006 FR .5: from 1024 px the list and the conversation sit side by side; below it they alternate on the same routes. -->
      <aside
        class="lg:w-80 shrink-0 border border-line rounded-lg flex-col bg-surface-1 min-h-0"
        [class]="showConversation() ? 'hidden lg:flex' : 'flex'"
        [attr.aria-label]="t('list.conversations')"
      >
        @if (isTeacher()) {
          <!-- COM-006 FR .9: the preferences open in a dialog; the profile form keeps the same fields (Q5). -->
          <div class="p-2 border-b border-line flex justify-end">
            <button uiButton variant="ghost" size="sm" type="button" data-testid="preferences-button" (click)="preferencesOpen.set(true)">
              <ui-icon name="settings" /> {{ t('preferences') }}
            </button>
          </div>
        }
        @if (rows(); as all) {
          @if (all.length) {
            <!-- COM-006 FR .6: search by person, student or subject, and the Todas · Sin leer · Por responder filter. -->
            <div class="grid gap-2.5 border-b border-line p-3.5">
              <label uiInputGroup class="h-10 w-full rounded-lg px-3">
                <ui-icon name="search" class="text-base text-ink-subtle" />
                <input
                  type="search"
                  data-testid="direct-search"
                  [attr.aria-label]="searchLabel()"
                  [placeholder]="searchLabel()"
                  [ngModel]="search()"
                  (ngModelChange)="search.set($event)"
                />
              </label>
              <div uiTabs>
                <div uiTabList variant="pill" fill [selectedTab]="filter()" (selectedTabChange)="setFilter($event)" [attr.aria-label]="t('list.filterLabel')">
                  @for (f of filters; track f) {
                    <button uiTab [value]="f">
                      <span class="truncate">{{ filterLabel(f) }} · {{ counts()[f] }}</span>
                    </button>
                  }
                </div>
              </div>
            </div>
          }
          <ul class="flex-1 overflow-y-auto p-2 grid grid-cols-1 content-start gap-1">
            @for (c of visible(); track c.id) {
              <li>
                <a
                  uiPersonRow
                  [routerLink]="['/communication/direct', c.id]"
                  [selected]="c.id === id()"
                  [name]="c.counterpart.name"
                  [subtitle]="c.subject ? c.subject + (c.category ? ' · ' + c.category : '') : null"
                  [detail]="rowDetail(c)"
                  [preview]="c.lastMessagePreview"
                  [time]="rowTime(c.lastMessageAt)"
                  [unread]="c.unread"
                  [awaiting]="c.lastFromCounterpart"
                >
                  <!-- COM-006 FR .1–.3: the counterpart's avatar (the crest for a parent's inbox row), the student on its corner. -->
                  <ui-avatar-stack>
                    @let face = rowFace(c);
                    <ui-avatar [name]="face.name" [src]="face.src" [color]="face.color" [shape]="face.shape" [size]="40" />
                    @if (c.student; as s) {
                      @let sf = studentFaceOf(s);
                      <ui-avatar corner [name]="sf.name" [src]="sf.src" [color]="sf.color" [size]="20" />
                    }
                  </ui-avatar-stack>
                  @if (c.kind === 'SCHOOL_INBOX') {
                    <ui-icon slot="accessory" name="school" />
                  }
                  @if (c.inboxStatus) {
                    <span slot="status" uiBadge size="sm" [tone]="statusTone[c.inboxStatus]">{{ statusText(c.inboxStatus) }}</span>
                  }
                </a>
              </li>
            } @empty {
              <li class="text-center text-sm text-ink-muted py-6" data-testid="direct-list-empty">{{ emptyText() }}</li>
            }
          </ul>
        } @else if (list.error()) {
          <div class="p-2">
            <lib-empty-state
              [title]="t('list.loadError')"
              [description]="t('checkConnection')"
              icon="circle-alert"
              color="warning"
              [actionLabel]="t('retry')"
              (action)="list.reload()"
            />
          </div>
        } @else {
          <ul class="flex-1 p-2 grid content-start gap-1" [attr.aria-label]="t('list.loading')" aria-busy="true" data-testid="direct-list-skeleton">
            @for (n of [1, 2, 3, 4, 5]; track n) {
              <li class="flex items-start gap-2 px-3 py-2">
                <span uiSkeleton class="block size-10 shrink-0 rounded-full"></span>
                <span class="flex flex-1 flex-col gap-2">
                  <span uiSkeleton class="block h-4 w-2/3 rounded"></span>
                  <span uiSkeleton class="block h-3 w-1/2 rounded"></span>
                  <span uiSkeleton class="block h-3 w-5/6 rounded"></span>
                </span>
              </li>
            }
          </ul>
        }
      </aside>

      <section
        class="flex-1 border border-line rounded-lg flex-col bg-surface-1 min-w-0 min-h-96"
        [class]="showConversation() ? 'flex' : 'hidden lg:flex'"
      >
        @if (id()) {
          <!-- Below 1024 px the conversation replaces the list: a way back. -->
          <div class="p-2 border-b border-line lg:hidden">
            <a uiButton variant="ghost" size="sm" routerLink="/communication/direct" data-testid="back-to-list">
              <ui-icon name="arrow-left" /> {{ t('list.conversations') }}
            </a>
          </div>
        }
        @if (id()) {
          @if (conversation.isLoading() && !current()) {
            <div class="flex justify-center py-12"><span uiSpinner></span></div>
          } @else if (conversation.error() && !current()) {
            <div class="p-4">
              <lib-empty-state
                [title]="refused() ? t('thread.unavailable') : t('thread.loadError')"
                [description]="refused() ? undefined : loadErrorLine()"
                icon="circle-alert"
                color="warning"
                [actionLabel]="t('retry')"
                (action)="conversation.reload()"
              />
            </div>
          } @else if (current(); as c) {
            <header class="border-b border-line px-4.5 py-3.5">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="flex items-start gap-3 min-w-0">
                  @let hf = rowFace(c);
                  <ui-avatar [name]="hf.name" [src]="hf.src" [color]="hf.color" [shape]="hf.shape" [size]="44" />
                  <div class="min-w-0">
                  <h2 class="text-lg font-medium text-ink-strong">
                    {{ c.counterpart.name }}{{ c.kind === 'SCHOOL_INBOX' && c.school ? ' · ' + c.school.name : '' }}
                  </h2>
                  @if (c.subject) {
                    <p class="text-sm text-ink-strong">{{ c.subject }}{{ c.category ? ' · ' + c.category : '' }}</p>
                  }
                  <!-- COM-004 FR .8: never who; only how it's going. -->
                  @if (c.inboxStatus) {
                    <span uiBadge size="sm" data-testid="inbox-status" [tone]="statusTone[c.inboxStatus]">
                      {{ statusText(c.inboxStatus) }}
                    </span>
                  }
                  @if (c.student; as s) {
                    <!-- COM-006 FR .2: the child the conversation is about, with their group. -->
                    <p class="inline-flex items-center gap-1.5 text-[13px] text-ink-muted" data-testid="student-chip">
                      @let sf = studentFaceOf(s);
                      <ui-avatar [name]="sf.name" [src]="sf.src" [color]="sf.color" [size]="20" />
                      {{ chip(s) }}
                    </p>
                  }
                  </div>
                </div>
                <!-- COM-006 FR .7: Detalles opens the side panel (a sheet below 1024 px). -->
                <div class="flex items-center gap-2">
                  @if (c.reported) {
                    <span uiBadge tone="warning" size="sm" data-testid="reported-badge"><ui-icon name="flag" /> {{ t('reported') }}</span>
                  }
                  <button
                    uiButton
                    variant="ghost"
                    type="button"
                    class="h-10 min-h-10 border border-line-strong px-4"
                    [class.bg-action-subtle]="detailsExpanded()"
                    data-testid="details-toggle"
                    aria-controls="direct-details"
                    [attr.aria-expanded]="detailsExpanded()"
                    (click)="toggleDetails()"
                  >
                    <ui-icon name="panel-right" /> {{ t('thread.details') }}
                  </button>
                </div>
              </div>
            </header>
            <lib-thread-scroll-pane chat [itemCount]="c.messages.length" [lastIsMine]="lastIsMine()" [resetKey]="c.id">
              @for (item of runs(); track item.message.id) {
                @let m = item.message;
                @if (item.dayLabel; as day) {
                  <p class="mx-auto rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink-muted" data-testid="day-separator">{{ day }}</p>
                }
                <!-- COM-006 FR .1: the other side's avatar and name once per run; the caller's own messages have none. -->
                <div class="flex items-start gap-2" [class.mt-2]="item.firstOfRun" [class]="m.mine ? '' : 'max-w-[78%]'">
                  @if (!m.mine) {
                    @if (item.firstOfRun && m.sender; as sender) {
                      @let sf = senderFaceOf(sender, c.school);
                      <ui-avatar [name]="sf.name" [src]="sf.src" [color]="sf.color" [shape]="sf.shape" [size]="32" />
                    } @else {
                      <span class="size-8 shrink-0" aria-hidden="true"></span>
                    }
                  }
                  <lib-message-bubble
                    chat
                    class="min-w-0 flex-1"
                    [body]="m.body"
                    [mentions]="m.mentions"
                    [senderName]="item.firstOfRun ? (m.sender?.name ?? '') : ''"
                    [sentAt]="m.mine || item.lastOfRun ? timeOf(m.createdAt) : ''"
                    [read]="m.mine && m.readByCounterpart"
                    [mine]="m.mine"
                  />
                </div>
              } @empty {
                <p class="text-sm text-ink-muted text-center py-6">
                  {{ c.side === 'STAFF' ? t('thread.writeFirst') : t('thread.noMessages') }}
                </p>
              }
            </lib-thread-scroll-pane>
            @if (c.open) {
              @if (c.officeHours) {
                <p class="px-3 pt-2 text-xs text-ink-muted flex items-center gap-1" data-testid="office-hours">
                  <ui-icon name="clock" /> {{ t('thread.officeHoursLine', { hours: c.officeHours }) }}
                </p>
              }
              <lib-composer
              size="reply"
              class="block"
              [label]="ui('ui.composer.placeholder')"
              [maxLength]="5000"
              [mentions]="mentions()"
              [busy]="sending()"
              [error]="sendError()"
              [(value)]="replyDraft"
              (submitted)="send($event.body)"
            />
            } @else {
              <!-- COM-004 FR .4, BR .11: closed when the teacher no longer teaches the child. -->
              <div class="p-3 border-t border-line">
                <div uiAlert tone="warning" data-testid="direct-closed">
                  @if (c.kind === 'SCHOOL_INBOX') {
                    {{ t('thread.closedInbox', { school: c.school?.name ?? '' }) }}
                  } @else if (c.side === 'PARENT') {
                    {{ t('thread.closedParent', { name: c.counterpart.name, student: c.student?.name ?? '' }) }}
                  } @else {
                    {{ t('thread.closedStaff', { student: c.student?.name ?? '' }) }}
                  }
                </div>
              </div>
            }
          }
        } @else {
          <div class="p-4">
            <lib-empty-state
              [title]="t('thread.choose')"
              [description]="isStaff() ? t('thread.chooseStaff') : t('thread.chooseParent')"
              icon="message-circle"
              [actionLabel]="canStart() ? t('newMessage') : undefined"
              (action)="newMessageOpen.set(true)"
            />
          </div>
        }
      </section>

      @if (current(); as c) {
        <!--
          COM-006 FR .7: from 1024 px Detalles is a 300 px panel to the right of the thread. From 1280 px it
          sits beside the thread; between 1024 and 1279 px (the thread would be squeezed under ~360 px) it
          overlays the thread's right edge instead. Below 1024 px it is a sheet (below).
        -->
        @if (wide() && panelOpen()) {
          <div
            id="direct-details"
            role="region"
            [attr.aria-label]="t('thread.detailsLabel')"
            data-testid="details-panel"
            class="absolute inset-y-0 right-0 z-10 flex w-75 flex-col overflow-y-auto rounded-lg border border-line bg-surface-1 shadow-lg xl:static xl:z-auto xl:shrink-0 xl:shadow-none"
          >
            <div class="flex items-center justify-between gap-2 border-b border-line py-1 ps-4 pe-2">
              <h2 class="type-label text-ink-strong">{{ t('thread.details') }}</h2>
              <button uiButton variant="ghost" size="sm" type="button" iconOnly [attr.aria-label]="t('thread.closeDetails')" (click)="toggleDetails()">
                <ui-icon name="x" />
              </button>
            </div>
            <app-direct-details [conversation]="c" (report)="reportOpen.set(true)" />
          </div>
        }
      }
    </div>

    @if (current(); as c) {
      <!-- Below 1024 px: the same content in a sheet (BR .4); its content exists only while it is open, so ids and tests find one copy. -->
      @if (!wide()) {
        <ui-sheet [title]="t('thread.details')" size="expandable" [open]="sheetOpen()" (closed)="sheetOpen.set(false)">
          @if (sheetOpen()) {
            <div id="direct-details" data-testid="details-sheet">
              <app-direct-details [conversation]="c" (report)="reportOpen.set(true)" />
            </div>
          }
        </ui-sheet>
      }
      <app-direct-report [conversationId]="c.id" [(open)]="reportOpen" (reported)="onReported()" (closed)="onReportClosed()" />
    }
    @if (canStart()) {
      <!-- COM-006 FR .10, .11: the new message is a dialog; the page behind keeps its list and conversation. -->
      <app-direct-new-message [role]="isParent() ? 'parent' : 'staff'" [drafts]="drafts" [(open)]="newMessageOpen" (sent)="onSent($event)" />
    }
    @if (isTeacher()) {
      <app-direct-preferences [(open)]="preferencesOpen" />
    }
  `,
})
export default class Direct {
  protected readonly formats = inject(Formats);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(DIRECT_TEXTS);
  protected readonly ui = this.#i18n.t;
  protected readonly filterLabel = (f: DirectFilter) => this.t(`filter.${f}`);
  protected readonly statusText = (s: ParentInboxStatusKey) => this.t(`status.${s}`);
  #api = inject(CommunicationApi);
  #auth = inject(Auth);
  #router = inject(Router);

  /** Route param on /communication/direct/:id. */
  readonly id = input<string>();

  readonly isStaff = computed(() => !this.#auth.isParent() && !this.#auth.isStudent());
  /** COM-004 FR .8. */
  readonly statusTone: Record<ParentInboxStatusKey, BadgeTone> = { RECEIVED: 'neutral', IN_PROGRESS: 'info', RESOLVED: 'success' };
  readonly isParent = computed(() => this.#auth.isParent());
  /** COM-004: staff start conversations with parents, and parents with their children's teachers. */
  readonly canStart = computed(() => this.isStaff() || this.isParent());
  // ── COM-004-S07: the preferences link to the teacher's own form (PPL-003-S04) ──
  readonly isTeacher = computed(() => this.#auth.isTeacher());
  readonly sending = signal(false);
  /** The reply box: cleared only after the server saved; a failure keeps the draft and shows here. */
  readonly replyDraft = signal('');
  readonly #sendFailure = signal<ShownError | null>(null);
  readonly sendError = computed(() => {
    const failure = this.#sendFailure();
    return failure ? shownError(failure, this.#i18n) : null;
  });
  // ── COM-006-S04: Detalles, Reportar and Preferencias (FR .7–.9, .11) ──
  readonly reportOpen = signal(false);
  readonly preferencesOpen = signal(false);
  /** From 1024 px Detalles is a panel; below it, a sheet. */
  protected readonly wide = mediaQuery('(min-width: 1024px)');
  /** From 1280 px the panel starts open when the user never chose (FR .7). */
  readonly #xl = mediaQuery('(min-width: 1280px)');
  /** What the user chose this visit; `null` until they do. */
  readonly #panelChoice = signal<boolean | null>(null);
  readonly #userId = computed(() => {
    const u = this.#auth.user() as { id?: string; userId?: string } | null;
    return u?.id ?? u?.userId ?? null;
  });
  /** The panel: this visit's choice, else the one stored for this user, else open from 1280 px. */
  readonly panelOpen = computed(() => this.#panelChoice() ?? readDetailsOpen(this.#userId()) ?? this.#xl());
  /** The sheet below 1024 px opens fresh each time; it is not remembered. */
  readonly sheetOpen = signal(false);
  #justReported = false;
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly detailsExpanded = computed(() => (this.wide() ? this.panelOpen() : this.sheetOpen()));

  /**
   * The conversations. No `defaultValue`: without one the first load and a failed load are told apart
   * from an empty inbox (COM-006 §7). Polling reloads keep the rows on screen.
   */
  readonly list = httpResource<DirectConversationSummary[]>(() => `${API}/direct`);
  /** The last rows loaded, kept while a reload runs or fails; `null` until the first load. */
  readonly rows = linkedSignal<DirectConversationSummary[] | undefined, DirectConversationSummary[] | null>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (loaded, previous) => loaded ?? previous?.value ?? null,
  });

  // ── COM-006-S03: search and filter the list (FR .6) ──
  readonly search = signal('');
  readonly filter = signal<DirectFilter>('all');
  protected readonly filters = DIRECT_FILTERS;
  /** The page shows one conversation at a time below 1024 px. */
  protected readonly showConversation = computed(() => !!this.id());
  protected readonly searchLabel = computed(() => this.t(this.isStaff() ? 'list.searchStaff' : 'list.searchParent'));
  /** Counts over the whole list; the search doesn't change them (as in the channels list). */
  readonly counts = computed(() => directFilterCounts(this.rows() ?? []));
  readonly visible = computed(() => {
    const term = this.search().trim();
    return (this.rows() ?? []).filter((c) => inDirectFilter(c, this.filter()) && matchesDirectSearch(c, term));
  });
  readonly emptyText = computed(() => {
    const term = this.search().trim();
    if (term) return this.t('list.noMatch', { term });
    if (!(this.rows() ?? []).length) return this.t('empty.all');
    return this.t(`empty.${this.filter()}`);
  });

  setFilter(value: string | undefined) {
    if (value && (DIRECT_FILTERS as readonly string[]).includes(value)) this.filter.set(value as DirectFilter);
  }

  readonly conversation = httpResource<DirectConversationDetail>(() => {
    const id = this.id();
    return id ? `${API}/direct/${id}` : undefined;
  });

  /** The open conversation, kept when a poll fails; everything reads this, as `value()` then throws. */
  protected readonly current = lastLoaded(() => this.id() ?? '', this.conversation);
  /** Refused or not there: said without telling which. Anything else is a load that failed. */
  protected readonly refused = computed(() => isRefusal(this.conversation.error()));
  protected readonly loadErrorLine = loadErrorText(
    () => this.conversation.error(),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );

  /** COM-006 FR .1: the thread's messages with the first of each run of the other side's. */
  readonly runs = computed(() => threadRuns(this.current()?.messages ?? [], this.formats.language()));
  protected readonly rowFace = counterpartFace;
  protected readonly studentFaceOf = studentFace;
  protected readonly senderFaceOf = senderFace;
  protected readonly chip = (s: NonNullable<DirectConversationSummary['student']>) => studentChip(s, this.t);
  protected readonly timeOf = (iso: string) => timeText(iso, this.formats.language());

  /** FR .2: "Sobre Carlos Gonzalez · 6.° A" under the name: the child, then their group. */
  protected rowDetail(c: DirectConversationSummary): string | null {
    return c.student ? this.chip(c.student) : null;
  }

  /** The row's time as short as the design has it: "9:42 a. m.", "Ayer", "lun", "28 nov", "28 nov 2025". */
  protected rowTime(iso: string): string {
    return shortWhen(iso, new Date(), { yesterday: true }, this.formats.language());
  }

  readonly lastIsMine = computed(() => {
    const messages = this.current()?.messages ?? [];
    return !!messages[messages.length - 1]?.mine;
  });

  // ── COM-006-S05: Nuevo mensaje (FR .10, .11) ──
  readonly newMessageOpen = signal(false);
  /** Q1: what was typed per recipient, kept until the page is left (the dialog reads and writes it). */
  readonly drafts: NewMessageDrafts = new Map();
  /** The conversation's own `#` suggestions in the reply box. */
  protected readonly mentions = injectAssignmentMentions(() => {
    const c = this.current();
    return { studentId: c?.student?.id, schoolId: c?.school?.id };
  });

  constructor() {
    // The API writes names and labels in the reader's language: ask again, keeping what is on screen.
    onLanguageChange(this.list);
    onLanguageChange(this.conversation);
    // Opening a conversation marks it read on the server; refresh the list and the sidebar badge.
    effect(() => {
      if (this.conversation.hasValue()) {
        this.list.reload();
        this.#api.refreshUnread();
      }
    });
    const timer = setInterval(() => {
      this.list.reload();
      if (this.id()) this.conversation.reload();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** FR .10: the conversation was started or reopened with its first message: reload the list and open it. */
  onSent(conversationId: string) {
    this.list.reload();
    this.#router.navigate(['/communication/direct', conversationId]);
  }

  toggleDetails() {
    if (!this.wide()) {
      this.sheetOpen.update((v) => !v);
      return;
    }
    const next = !this.panelOpen();
    this.#panelChoice.set(next);
    writeDetailsOpen(this.#userId(), next);
  }

  /** FR .8: the report is saved: the header shows *Reportada* and the report button goes. */
  onReported() {
    this.#justReported = true;
    this.conversation.reload();
  }

  /**
   * FR .11: focus returns to the control that opened the dialog. After a report that control (the report
   * button) is gone, so focus goes to the Detalles button, or to the Detalles sheet's own close button.
   */
  onReportClosed() {
    if (!this.#justReported) return;
    this.#justReported = false;
    const host = this.#host.nativeElement;
    const target = this.wide()
      ? host.querySelector<HTMLElement>('[data-testid=details-toggle]')
      : host.querySelector<HTMLElement>('[data-testid=details-sheet]')?.closest('dialog')?.querySelector<HTMLElement>('[data-sheet-close]');
    target?.focus();
  }

  async send(body: string) {
    const id = this.id();
    if (!id) return;
    this.sending.set(true);
    this.#sendFailure.set(null);
    const language = this.#i18n.language();
    try {
      await this.#api.sendDirect(id, body);
      this.replyDraft.set('');
      this.conversation.reload();
      this.list.reload();
    } catch (e) {
      this.#sendFailure.set(actionError(e, language));
    } finally {
      this.sending.set(false);
    }
  }
}
