import {
  AppDatePipe,
  Alert,
  Badge,
  Button,
  EmptyState,
  Icon,
  MessageBubble,
  PageHeader,
  Spinner,
  Composer,
  ThreadScrollPane,
  Toast,
  UiInput,
  UiSelect,
} from '#/ui';
import {
  InboxConversationDetail,
  InboxConversationSummary,
  InboxCategoryOption,
  InboxEvent,
  InboxFilterKey,
  InboxHandler,
  InboxMessage,
} from '@/shared';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { actionError, actionErrorText, isRefusal } from './action-error';
import { injectAssignmentMentions } from './assignment-mention-source';
import { CommunicationApi } from './communication-api';
import { lastLoaded } from './last-loaded';
import { INBOX_TEXTS, InboxT } from './i18n/inbox.texts';

const API = '/api/v1/communication/inbox';
const REFRESH_MS = 15_000;

/** COM-004 FR .9: the list filters. The first three show open conversations; *Resueltas* the rest. */
const FILTERS: InboxFilterKey[] = ['ALL', 'UNASSIGNED', 'MINE', 'RESOLVED'];

/** A message or an assignment change, in the order they happened. */
type TimelineItem =
  | { kind: 'message'; at: string; message: InboxMessage }
  | { kind: 'event'; at: string; event: InboxEvent };

/** COM-004 FR .10, .12: how staff read an assignment or status change in the conversation. */
export function eventText(e: InboxEvent, t: InboxT, parentId?: string): string {
  const actor = e.actor?.name;
  const assignee = e.assignee?.name;
  switch (e.type) {
    case 'RESOLVED':
      return actor ? t('event.resolved', { actor }) : t('event.resolvedUnknown');
    case 'REOPENED':
      if (e.actor && e.actor.id === parentId) return t('event.reopenedByParent', { actor: e.actor.name });
      return actor ? t('event.reopened', { actor }) : t('event.reopenedUnknown');
    case 'UNASSIGNED':
      return assignee ? t('event.unassigned', { assignee }) : t('event.unassignedUnknown');
    case 'CATEGORY_CHANGED': {
      const category = e.category?.name ?? '—';
      return actor ? t('event.categoryChanged', { actor, category }) : t('event.categoryChangedUnknown', { category });
    }
    default:
      if (!actor) return assignee ? t('event.autoAssigned', { assignee }) : t('event.autoAssignedUnknown');
      if (e.actor?.id === e.assignee?.id) return t('event.took', { actor });
      return assignee ? t('event.assigned', { actor, assignee }) : t('event.assignedUnknown', { actor });
  }
}

/**
 * COM-004 *Bandeja de la escuela* (FR .9–.11): the questions parents send to "Personal de la
 * escuela" in the schools the caller handles. A handler takes one or an admin assigns it; any handler
 * answers, and parents never see who did (BR .14). The assignee or an admin resolves it; any handler,
 * or the parent writing again, reopens it (FR .12, BR .9).
 */
@Component({
  selector: 'app-inbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppDatePipe,
    Alert,
    PageHeader,
    RouterLink,
    Badge,
    Button,
    Icon,
    Spinner,
    EmptyState,
    MessageBubble,
    Composer,
    ThreadScrollPane,
    UiInput,
    UiSelect,
    FormsModule,
  ],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('title') }]"
      [title]="t('title')"
      [subtitle]="t('subtitle')"
    />

    <div class="flex flex-col md:flex-row gap-4 md:h-[calc(100vh-12rem)]">
      <aside
        class="md:w-96 shrink-0 border border-line rounded-lg flex flex-col bg-surface-1 min-h-0"
        [attr.aria-label]="t('list.label')"
      >
        <div class="p-2 grid gap-2 border-b border-line">
          <div class="flex flex-wrap gap-1" role="group" [attr.aria-label]="t('list.filterLabel')">
            @for (f of filters; track f) {
              <button
                uiButton
                size="sm"
                type="button"
                [variant]="filter() === f ? 'primary' : 'ghost'"
                [attr.aria-pressed]="filter() === f"
                (click)="filter.set(f)"
              >
                {{ filterLabel(f) }}
              </button>
            }
          </div>
          <input
            uiInput
            type="search"
            [attr.aria-label]="t('list.searchLabel')"
            [placeholder]="t('list.searchPlaceholder')"
            [ngModel]="query()"
            (ngModelChange)="query.set($event)"
          />
          @if (schoolList().length > 1) {
            <select uiSelect [attr.aria-label]="t('list.school')" [ngModel]="schoolId()" (ngModelChange)="schoolId.set($event)">
              <option value="">{{ t('list.allSchools') }}</option>
              @for (s of schoolList(); track s.id) {
                <option [value]="s.id">{{ s.name }}</option>
              }
            </select>
          }
          <!-- COM-004 FR .9: categories belong to a school, so the filter needs one. -->
          @if (filterSchoolId()) {
            <select uiSelect [attr.aria-label]="t('list.category')" [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)">
              <option value="">{{ t('list.allCategories') }}</option>
              @for (k of filterCategoryList(); track k.id) {
                <option [value]="k.id">{{ k.active ? k.name : t('list.inactive', { name: k.name }) }}</option>
              }
            </select>
          }
        </div>
        @if (list.isLoading() && !rows()) {
          <div class="flex justify-center py-8"><span uiSpinner></span></div>
        } @else if (list.error() && !rows()) {
          <div class="p-2">
            <lib-empty-state
              [title]="t('list.loadError')"
              [description]="listErrorLine()"
              icon="circle-alert"
              color="warning"
              [actionLabel]="t('retry')"
              (action)="list.reload()"
            />
          </div>
        } @else {
          <ul class="flex-1 overflow-y-auto p-2 grid content-start gap-1">
            @for (c of rows(); track c.id) {
              <li>
                <a
                  [routerLink]="['/communication/inbox', c.id]"
                  class="flex items-start gap-2 rounded-lg px-3 py-2 transition-colors hover:bg-surface-2"
                  [class.bg-action-subtle]="c.id === id()"
                  [attr.aria-current]="c.id === id() ? 'page' : null"
                >
                  <span class="min-w-0 flex-1">
                    <span class="block font-medium text-ink-strong truncate">{{ c.subject }}</span>
                    @if (c.category) {
                      <span class="block text-xs text-ink-muted truncate">{{ c.category.name }}</span>
                    }
                    <span class="block text-xs text-ink-muted truncate">
                      {{ c.parent.name }}
                      @if (c.student) {
                        · {{ c.student.name }}
                      }
                    </span>
                    <span class="block text-xs text-ink-muted truncate">{{ c.lastMessagePreview }}</span>
                    <span class="flex items-center gap-1 text-xs text-ink-muted mt-1">
                      @if (c.status === 'RESOLVED') {
                        <span uiBadge tone="success" size="sm">{{ t('thread.resolved') }}</span>
                      }
                      @if (c.assignee) {
                        <ui-icon name="user" /> {{ c.assignee.name }}
                      } @else {
                        <span uiBadge tone="warning" size="sm">{{ t('thread.unassigned') }}</span>
                      }
                    </span>
                  </span>
                  <span class="flex flex-col items-end gap-1 shrink-0">
                    <span class="text-[11px] text-ink-muted">{{ c.lastMessageAt | appDate: 'dateTime' }}</span>
                    @if (c.unread > 0) {
                      <span uiBadge tone="new" size="sm" [attr.aria-label]="t('list.unread', { count: c.unread })">{{
                        c.unread
                      }}</span>
                    }
                    @if (c.awaitingAnswer) {
                      <span uiBadge tone="warning" size="sm">{{ t('list.toAnswer') }}</span>
                    }
                  </span>
                </a>
              </li>
            } @empty {
              <li class="text-center text-sm text-ink-muted py-6">{{ t('list.none') }}</li>
            }
          </ul>
        }
      </aside>

      <section class="flex-1 border border-line rounded-lg flex flex-col bg-surface-1 min-w-0 min-h-96">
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
            <header class="p-3 border-b border-line grid gap-2">
              <div>
                <h2 class="font-semibold text-ink-strong">{{ c.subject }}</h2>
                <p class="text-sm text-ink-muted">
                  {{ c.parent.name }}
                  @if (c.student) {
                    · {{ t('thread.about', { name: c.student.name }) }}
                  }
                  · {{ c.school.name }}
                </p>
              </div>
              <!-- COM-004 FR .12: the category, and moving it while open. -->
              <div class="flex flex-wrap items-center gap-2" data-testid="inbox-category">
                <span class="text-sm text-ink-muted flex items-center gap-1">
                  <ui-icon name="tag" /> {{ c.category?.name ?? t('thread.noCategory') }}
                </span>
                @if (c.canChangeCategory && moveOptions().length) {
                  <select
                    uiSelect
                    [attr.aria-label]="t('thread.changeCategory')"
                    [ngModel]="''"
                    (ngModelChange)="changeCategory($event)"
                    [disabled]="assigning()"
                  >
                    <option value="" disabled>{{ t('thread.changeCategoryOption') }}</option>
                    @for (k of moveOptions(); track k.id) {
                      <option [value]="k.id">{{ k.name }}</option>
                    }
                  </select>
                }
              </div>
              <!-- COM-004 FR .10: who follows it up. -->
              <div class="flex flex-wrap items-center gap-2" data-testid="inbox-assignment">
                @if (c.assignee) {
                  <span class="text-sm text-ink-strong">{{ t('thread.assignedTo', { name: c.assignee.name }) }}</span>
                } @else {
                  <span uiBadge tone="warning" size="sm">{{ t('thread.unassigned') }}</span>
                }
                @if (c.canTake) {
                  <button uiButton variant="primary" size="sm" type="button" [disabled]="assigning()" (click)="take()">
                    <ui-icon name="user-plus" /> {{ t('thread.take') }}
                  </button>
                }
                @if (c.canReassign && reassignOptions().length) {
                  <form class="flex items-center gap-1" (submit)="reassign($event)" [attr.aria-label]="t('thread.reassignForm')">
                    <select
                      uiSelect
                      name="assignee"
                      [attr.aria-label]="t('thread.reassignTo')"
                      [ngModel]="reassignTo()"
                      (ngModelChange)="reassignTo.set($event)"
                    >
                      <option value="" disabled>{{ t('thread.reassignOption') }}</option>
                      @for (h of reassignOptions(); track h.userId) {
                        <option [value]="h.userId">{{ h.name }}</option>
                      }
                    </select>
                    <button
                      uiButton
                      variant="secondary"
                      size="sm"
                      type="submit"
                      [disabled]="!reassignTo() || assigning()"
                    >
                      {{ t('thread.reassign') }}
                    </button>
                  </form>
                }
                <!-- COM-004 FR .12 -->
                @if (c.canResolve) {
                  <button
                    uiButton
                    variant="secondary"
                    size="sm"
                    type="button"
                    [disabled]="assigning()"
                    (click)="resolve()"
                  >
                    <ui-icon name="circle-check" /> {{ t('thread.resolve') }}
                  </button>
                }
              </div>
              @if (c.status === 'RESOLVED') {
                <div
                  uiAlert
                  tone="success"
                  class="flex flex-wrap items-center justify-between gap-2"
                  data-testid="inbox-resolved"
                >
                  <span>
                    {{ c.resolvedBy ? t('thread.resolvedBy', { name: c.resolvedBy.name }) : t('thread.resolved') }}
                    @if (c.resolvedAt) {
                      · {{ c.resolvedAt | appDate: 'dateTime' }}
                    }
                  </span>
                  @if (c.canReopen) {
                    <button
                      uiButton
                      variant="ghost"
                      size="sm"
                      type="button"
                      [disabled]="assigning()"
                      (click)="reopen()"
                    >
                      <ui-icon name="undo-2" /> {{ t('thread.reopen') }}
                    </button>
                  }
                </div>
              }
            </header>
            <lib-thread-scroll-pane [itemCount]="timeline().length" [lastIsMine]="lastIsStaff()" [resetKey]="c.id">
              @for (item of timeline(); track $index) {
                @if (item.kind === 'message') {
                  <lib-message-bubble
                    [body]="item.message.body"
                    [mentions]="item.message.mentions"
                    [senderName]="item.message.sender?.name ?? ''"
                    [sentAt]="item.message.createdAt | appDate: 'dateTime'"
                    [mine]="!item.message.fromParent"
                  />
                } @else {
                  <p class="text-center text-xs text-ink-muted py-1" data-testid="inbox-event">
                    {{ lineOf(item.event, c.parent.id) }} · {{ item.event.createdAt | appDate: 'dateTime' }}
                  </p>
                }
              }
            </lib-thread-scroll-pane>
            <p class="px-3 pt-2 text-xs text-ink-muted flex items-center gap-1">
              <ui-icon name="eye-off" /> {{ t('thread.replyNote') }}
            </p>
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
          }
        } @else {
          <div class="p-4">
            <lib-empty-state
              [title]="t('thread.choose')"
              [description]="t('thread.chooseHint')"
              icon="inbox"
            />
          </div>
        }
      </section>
    </div>
  `,
})
export default class Inbox {
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(INBOX_TEXTS);
  protected readonly ui = this.#i18n.t;
  protected readonly filterLabel = (f: InboxFilterKey) => this.t(`filter.${f}`);
  #api = inject(CommunicationApi);
  #toast = inject(Toast);

  /** Route param on /communication/inbox/:id. */
  readonly id = input<string>();

  readonly filters = FILTERS;
  protected readonly lineOf = (e: InboxEvent, parentId: string) => eventText(e, this.t, parentId);
  readonly filter = signal<InboxFilterKey>('ALL');
  readonly query = signal('');
  readonly schoolId = signal('');
  readonly categoryId = signal('');
  readonly sending = signal(false);
  /** The reply box: cleared only after the server saved; a failure keeps the draft and shows here. */
  readonly replyDraft = signal('');
  readonly #sendFailure = signal<ShownError | null>(null);
  readonly sendError = computed(() => {
    const failure = this.#sendFailure();
    return failure ? shownError(failure, this.#i18n) : null;
  });
  readonly assigning = signal(false);
  readonly reassignTo = signal('');
  protected readonly listParams = computed(() => ({
    q: this.query().trim(),
    schoolId: this.schoolId(),
    filter: this.filter(),
    categoryId: this.filterSchoolId() ? this.categoryId() : '',
  }));

  readonly schools = httpResource<{ id: string; name: string }[]>(() => `${API}/schools`, { defaultValue: [] });
  /** No `defaultValue`: a failed or unfinished load is told apart from an empty inbox. */
  readonly list = httpResource<InboxConversationSummary[]>(() => ({ url: API, params: this.listParams() }));
  readonly conversation = httpResource<InboxConversationDetail>(() => {
    const id = this.id();
    return id ? `${API}/${id}` : undefined;
  });
  /** `value()` throws once a load has failed, so everything reads through `hasValue()` or `lastLoaded`. */
  protected readonly schoolList = computed(() => (this.schools.hasValue() ? this.schools.value() : []));
  /** The filtered list, kept when a poll fails; never another filter's rows. */
  protected readonly rows = lastLoaded(() => JSON.stringify(this.listParams()), this.list);
  protected readonly filterCategoryList = computed(() => (this.filterCategories.hasValue() ? this.filterCategories.value() : []));
  protected readonly current = lastLoaded(() => this.id() ?? '', this.conversation);
  /** Refused or not there: said without telling which. Anything else is a load that failed. */
  protected readonly refused = computed(() => isRefusal(this.conversation.error()));
  protected readonly loadErrorLine = loadErrorText(
    () => this.conversation.error(),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );
  protected readonly listErrorLine = loadErrorText(
    () => this.list.error(),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );
  /** COM-004 FR .9: the chosen school, or the only one the caller handles. */
  readonly filterSchoolId = computed(() => {
    const schools = this.schoolList();
    return this.schoolId() || (schools.length === 1 ? schools[0].id : '');
  });
  readonly filterCategories = httpResource<InboxCategoryOption[]>(
    () => {
      const schoolId = this.filterSchoolId();
      return schoolId ? { url: `${API}/categories`, params: { schoolId } } : undefined;
    },
    { defaultValue: [] },
  );
  /** FR .12: the conversation's school's other active categories. */
  readonly conversationCategories = httpResource<InboxCategoryOption[]>(
    () => {
      const c = this.current();
      return c?.canChangeCategory ? { url: `${API}/categories`, params: { schoolId: c.school.id } } : undefined;
    },
    { defaultValue: [] },
  );
  readonly moveOptions = computed(() => {
    const current = this.current()?.category?.id;
    return (this.conversationCategories.hasValue() ? this.conversationCategories.value() : []).filter((k) => k.active && k.id !== current);
  });

  /** FR .10: the school's handlers, to reassign to. */
  readonly assignees = httpResource<InboxHandler[]>(
    () => {
      const c = this.current();
      return c?.canReassign ? { url: `${API}/handlers`, params: { schoolId: c.school.id } } : undefined;
    },
    { defaultValue: [] },
  );
  readonly reassignOptions = computed(() => {
    const current = this.current()?.assignee?.id;
    return (this.assignees.hasValue() ? this.assignees.value() : []).filter((h) => h.userId !== current);
  });

  readonly timeline = computed<TimelineItem[]>(() => {
    const c = this.current();
    if (!c) return [];
    const items: TimelineItem[] = [
      ...c.messages.map((message) => ({ kind: 'message' as const, at: message.createdAt, message })),
      ...c.history.map((event) => ({ kind: 'event' as const, at: event.createdAt, event })),
    ];
    return items.sort((a, b) => a.at.localeCompare(b.at));
  });

  /** ACA-003 FR .8, BR .11: `#` suggestions, ranked by the conversation's school and child. */
  protected readonly mentions = injectAssignmentMentions(() => {
    const c = this.current();
    return { schoolId: c?.school.id, studentId: c?.student?.id };
  });

  readonly lastIsStaff = computed(() => {
    const messages = this.current()?.messages ?? [];
    return !!messages.length && !messages[messages.length - 1].fromParent;
  });

  constructor() {
    effect(() => {
      // Opening one marks it read for me and may change the sidebar badge (FR .13).
      if (this.conversation.hasValue()) {
        this.list.reload();
        this.#api.refreshUnread();
      }
    });
    effect(() => {
      if (this.id()) this.reassignTo.set('');
    });
    const timer = setInterval(() => {
      this.list.reload();
      if (this.id()) this.conversation.reload();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** FR .10: the caller takes the conversation. */
  take() {
    return this.#assign(undefined, 'toast.taken');
  }

  /** FR .10: the assignee or an admin hands it to another handler. */
  reassign(event: Event) {
    event.preventDefault();
    const to = this.reassignTo();
    if (!to) return;
    return this.#assign(to, 'toast.reassigned');
  }

  /** FR .12: any handler moves the open conversation to another category. */
  changeCategory(categoryId: string) {
    if (!categoryId) return;
    return this.#change((id) => this.#api.changeInboxCategory(id, categoryId), 'toast.categoryChanged');
  }

  /** FR .12: the assignee or an admin marks it resolved. */
  resolve() {
    return this.#change((id) => this.#api.resolveInbox(id), 'toast.resolved');
  }

  /** FR .12: any handler reopens it. */
  reopen() {
    return this.#change((id) => this.#api.reopenInbox(id), 'toast.reopened');
  }

  #assign(assigneeUserId: string | undefined, success: Parameters<InboxT>[0]) {
    return this.#change((id) => this.#api.assignInbox(id, assigneeUserId), success);
  }

  async #change(action: (id: string) => Promise<unknown>, success: Parameters<InboxT>[0]) {
    const id = this.id();
    if (!id) return;
    this.assigning.set(true);
    try {
      await action(id);
      this.#toast.showSuccess(this.t(success));
      this.reassignTo.set('');
    } catch (e) {
      // 409: someone else took it first; the reload below shows who.
      this.#toast.showError(actionErrorText(e, this.#i18n));
    } finally {
      this.assigning.set(false);
      this.conversation.reload();
      this.list.reload();
    }
  }

  async send(body: string) {
    const id = this.id();
    if (!id) return;
    this.sending.set(true);
    this.#sendFailure.set(null);
    const language = this.#i18n.language();
    try {
      await this.#api.sendInbox(id, body);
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
